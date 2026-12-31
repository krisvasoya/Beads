import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { DatePicker } from '@/components/ui/DatePicker';
import { formatCurrency, paiseToRupees, rupeesToPaise } from '@/domain/currency';
import { formatLocalDate } from '@/domain/dateUtils';
import { recordPaymentSchema, RecordPaymentFormValues } from '@/domain/validation';
import { useRecordPayment } from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { InvoiceDetailRecord } from '@/types/billing';

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface RecordPaymentModalProps {
  invoice: InvoiceDetailRecord | null;
  onClose: () => void;
  onSuccess?: (updatedInvoice: InvoiceDetailRecord) => void;
}

export function RecordPaymentModal({ invoice, onClose, onSuccess }: RecordPaymentModalProps) {
  const { t } = useLanguage();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const recordPaymentMutation = useRecordPayment(activeUserId);
  const [paymentUuid] = useState<string>(() => makeUuid());
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RecordPaymentFormValues>({
    resolver: zodResolver(recordPaymentSchema),
    defaultValues: {
      amount_rupees: invoice ? paiseToRupees(invoice.remainingAmount) : 0,
      payment_date: formatLocalDate(new Date()),
      notes: '',
    },
  });

  const watchedPaymentDate = useWatch({ control, name: 'payment_date' }) || formatLocalDate(new Date());

  if (!invoice) return null;

  const onSubmit = async (values: RecordPaymentFormValues) => {
    setSubmitError(null);
    if (invoice.remainingAmount <= 0) {
      setSubmitError(t.payments.alreadyPaid);
      return;
    }

    const amountPaise = rupeesToPaise(values.amount_rupees);
    if (amountPaise <= 0) {
      setSubmitError('Payment amount must be greater than zero.');
      return;
    }
    if (amountPaise > invoice.remainingAmount) {
      setSubmitError(t.payments.exceedsRemaining);
      return;
    }

    try {
      const updated = await recordPaymentMutation.mutateAsync({
        id: paymentUuid,
        invoiceId: invoice.id,
        amount: amountPaise,
        paymentDate: values.payment_date.trim(),
        notes: values.notes?.trim() ? values.notes.trim() : null,
      });
      onSuccess?.(updated);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to record payment.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-payment-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--shayona-border)] px-5 py-4">
          <div>
            <h2 id="record-payment-title" className="text-base font-bold">
              {t.payments.modalTitle}
            </h2>
            <p className="text-xs text-[var(--shayona-text-secondary)]">
              #{invoice.invoiceNumber} · {invoice.partyName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-subtle)]"
            aria-label={t.common.cancel}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="p-5 space-y-4">
          <div className="rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--shayona-baki)]">
              {t.payments.remainingDue}
            </span>
            <span className="text-base font-extrabold text-[var(--shayona-baki)] tabular-nums">
              {formatCurrency(invoice.remainingAmount)}
            </span>
          </div>

          {submitError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-3 py-2 text-xs text-[var(--shayona-baki)]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="payment-amount-input"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)]"
              >
                {t.payments.amountLabel}
              </label>
              <button
                type="button"
                onClick={() =>
                  setValue('amount_rupees', paiseToRupees(invoice.remainingAmount), {
                    shouldValidate: true,
                  })
                }
                className="text-[11px] font-semibold text-[var(--shayona-accent)] hover:underline"
              >
                {t.payments.payFullBakiBtn}
              </button>
            </div>
            <input
              id="payment-amount-input"
              type="number"
              step="0.01"
              min="0.01"
              {...register('amount_rupees', { valueAsNumber: true })}
              className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
            />
            {errors.amount_rupees && (
              <p className="mt-1 text-xs text-[var(--shayona-baki)]">
                {errors.amount_rupees.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="payment-date-input"
              className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
            >
              {t.payments.dateLabel}
            </label>
            <DatePicker
              id="payment-date-input"
              ariaLabel={t.payments.dateLabel}
              value={watchedPaymentDate}
              allowClear={false}
              onChange={(val) => setValue('payment_date', val, { shouldValidate: true })}
            />
            {errors.payment_date && (
              <p className="mt-1 text-xs text-[var(--shayona-baki)]">
                {errors.payment_date.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="payment-notes-input"
              className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
            >
              {t.payments.notesLabel}
            </label>
            <input
              id="payment-notes-input"
              type="text"
              placeholder={t.payments.notesPlaceholder}
              {...register('notes')}
              className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--shayona-border)] px-4 py-2 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || recordPaymentMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-jama)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {recordPaymentMutation.isPending ? t.payments.submitting : t.payments.submitBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

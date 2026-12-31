import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Edit3,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatCurrency } from '@/domain/currency';
import { formatMonthKey, formatMonthLabel } from '@/domain/dateUtils';
import { extract10DigitPhone, formatPhoneDisplay, normalizePhoneE164 } from '@/domain/phone';
import { buyerFormSchema, BuyerFormValues } from '@/domain/validation';
import {
  useBuyerDetail,
  useBuyers,
  useCreateBuyer,
  useDeleteBuyer,
  useUpdateBuyer,
} from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { BuyerSummary } from '@/types/billing';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

export function BuyersPage() {
  const { t } = useLanguage();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const selectedBuyerId = useWorkspaceStore((s) => s.selectedBuyerId);
  const openBuyerDetail = useWorkspaceStore((s) => s.openBuyerDetail);
  const closeBuyerDetail = useWorkspaceStore((s) => s.closeBuyerDetail);
  const startBillingForParty = useWorkspaceStore((s) => s.startBillingForParty);
  const openInvoiceDetail = useWorkspaceStore((s) => s.openInvoiceDetail);

  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingBuyer, setEditingBuyer] = useState<BuyerSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BuyerSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: buyers = [], isLoading, isError, error, refetch } = useBuyers(
    activeUserId,
    searchQuery,
  );
  const { data: buyerDetail, isLoading: loadingDetail } = useBuyerDetail(
    activeUserId,
    selectedBuyerId,
  );

  const createBuyerMutation = useCreateBuyer(activeUserId);
  const updateBuyerMutation = useUpdateBuyer(activeUserId);
  const deleteBuyerMutation = useDeleteBuyer(activeUserId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BuyerFormValues>({
    resolver: zodResolver(buyerFormSchema),
    defaultValues: { name: '', phone: '', address: '' },
  });

  const openAddModal = () => {
    setActionError(null);
    setEditingBuyer(null);
    reset({ name: '', phone: '', address: '' });
    setModalMode('add');
  };

  const openEditModal = (buyer: BuyerSummary) => {
    setActionError(null);
    setEditingBuyer(buyer);
    reset({
      name: buyer.name,
      phone: buyer.phone ? extract10DigitPhone(buyer.phone) : '',
      address: buyer.address ?? '',
    });
    setModalMode('edit');
  };

  const onSubmitBuyer = async (values: BuyerFormValues) => {
    setActionError(null);
    const payload = {
      name: values.name.trim(),
      phone: values.phone?.trim() ? normalizePhoneE164(values.phone.trim()) : null,
      address: values.address?.trim() ? values.address.trim() : null,
    };

    try {
      if (modalMode === 'edit' && editingBuyer) {
        await updateBuyerMutation.mutateAsync({ buyerId: editingBuyer.id, input: payload });
      } else {
        await createBuyerMutation.mutateAsync(payload);
      }
      setModalMode(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save buyer.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await deleteBuyerMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      if (selectedBuyerId === deleteTarget.id) {
        closeBuyerDetail();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete buyer.');
      setDeleteTarget(null);
    }
  };

  const filteredInvoices = useMemo(() => {
    if (!buyerDetail) return [];
    return buyerDetail.invoices.filter(
      (inv) =>
        (!fromDate || inv.invoiceDate >= fromDate) && (!toDate || inv.invoiceDate <= toDate),
    );
  }, [buyerDetail, fromDate, toDate]);

  const filteredPayments = useMemo(() => {
    if (!buyerDetail) return [];
    return buyerDetail.payments.filter(
      (pay) =>
        (!fromDate || pay.paymentDate >= fromDate) && (!toDate || pay.paymentDate <= toDate),
    );
  }, [buyerDetail, fromDate, toDate]);

  const monthlyBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { monthKey: string; bills: number; billed: number; jama: number; baki: number }
    >();
    for (const inv of filteredInvoices) {
      const key = formatMonthKey(inv.invoiceDate);
      const curr = map.get(key) ?? { monthKey: key, bills: 0, billed: 0, jama: 0, baki: 0 };
      curr.bills += 1;
      curr.billed += inv.totalAmount;
      curr.jama += inv.paidAmount;
      curr.baki += inv.remainingAmount;
      map.set(key, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [filteredInvoices]);

  function renderBuyerModal() {
    if (!modalMode) return null;
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="buyer-modal-title"
      >
        <div className="w-full max-w-md rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] shadow-xl">
          <div className="flex items-center justify-between border-b border-[var(--shayona-border)] px-5 py-4">
            <h2 id="buyer-modal-title" className="text-base font-bold">
              {modalMode === 'edit' ? t.buyers.editBuyerTitle : t.buyers.addBuyerTitle}
            </h2>
            <button
              type="button"
              onClick={() => setModalMode(null)}
              className="rounded-lg p-1 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit(onSubmitBuyer)} className="p-5 space-y-4">
            <div>
              <label
                htmlFor="buyer-name-input"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.buyers.nameLabel}
              </label>
              <input
                id="buyer-name-input"
                type="text"
                {...register('name')}
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
              />
              {errors.name && (
                <p className="mt-1 text-xs text-[var(--shayona-baki)]">{errors.name.message}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="buyer-phone-input"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.buyers.phoneLabel}
              </label>
              <input
                id="buyer-phone-input"
                type="text"
                maxLength={10}
                {...register('phone')}
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
              />
              {errors.phone && (
                <p className="mt-1 text-xs text-[var(--shayona-baki)]">{errors.phone.message}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="buyer-address-input"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.buyers.addressLabel}
              </label>
              <textarea
                id="buyer-address-input"
                rows={2}
                {...register('address')}
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg border border-[var(--shayona-border)] px-4 py-2 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {modalMode === 'edit' ? t.buyers.updateBuyerBtn : t.buyers.saveBuyerBtn}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Detail View
  if (selectedBuyerId) {
    return (
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              closeBuyerDetail();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--shayona-surface-subtle)]"
          >
            <ArrowLeft className="h-4 w-4" />
            {t.buyers.backToList}
          </button>

          {buyerDetail && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => startBillingForParty('BUYER', buyerDetail.buyer.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                <ReceiptText className="h-3.5 w-3.5" />
                {t.buyers.billForBuyer}
              </button>
              <button
                type="button"
                onClick={() => openEditModal(buyerDetail.buyer)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-3 py-2 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                {t.common.edit}
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(buyerDetail.buyer)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-3 py-2 text-xs font-semibold text-[var(--shayona-baki)] hover:opacity-90"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t.common.delete}
              </button>
            </div>
          )}
        </div>

        {actionError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-4 py-3 text-sm text-[var(--shayona-baki)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {loadingDetail || !buyerDetail ? (
          <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-8 text-center text-sm text-[var(--shayona-text-secondary)]">
            {t.common.loading}
          </div>
        ) : (
          <>
            <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold">{buyerDetail.buyer.name}</h1>
                  <div className="mt-1 flex flex-wrap gap-4 text-sm text-[var(--shayona-text-secondary)]">
                    <span>
                      {buyerDetail.buyer.phone
                        ? formatPhoneDisplay(buyerDetail.buyer.phone)
                        : 'No mobile'}
                    </span>
                    {buyerDetail.buyer.address && <span>{buyerDetail.buyer.address}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="date"
                    aria-label={t.buyers.fromDate}
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5"
                  />
                  <input
                    type="date"
                    aria-label={t.buyers.toDate}
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5"
                  />
                  {(fromDate || toDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFromDate('');
                        setToDate('');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--shayona-border)] px-2.5 py-1.5 hover:bg-[var(--shayona-surface-subtle)]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {t.buyers.clearDates}
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-3">
                  <div className="text-xs text-[var(--shayona-text-secondary)]">
                    {t.buyers.totalBills}
                  </div>
                  <div className="mt-1 text-lg font-bold">{buyerDetail.buyer.totalBills}</div>
                </div>
                <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-3">
                  <div className="text-xs text-[var(--shayona-text-secondary)]">
                    {t.buyers.totalBilled}
                  </div>
                  <div className="mt-1 text-lg font-bold tabular-nums">
                    {formatCurrency(buyerDetail.buyer.totalAmount)}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] p-3">
                  <div className="text-xs text-[var(--shayona-jama)]">{t.buyers.totalJama}</div>
                  <div className="mt-1 text-lg font-bold text-[var(--shayona-jama)] tabular-nums">
                    {formatCurrency(buyerDetail.buyer.totalJama)}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-3">
                  <div className="text-xs text-[var(--shayona-baki)]">{t.buyers.totalBaki}</div>
                  <div className="mt-1 text-lg font-bold text-[var(--shayona-baki)] tabular-nums">
                    {formatCurrency(buyerDetail.buyer.totalBaki)}
                  </div>
                </div>
              </div>
            </section>

            {/* Monthly Summary */}
            {monthlyBreakdown.length > 0 && (
              <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
                <h2 className="text-sm font-bold mb-3">{t.buyers.monthlySummary}</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--shayona-border)] uppercase text-[var(--shayona-text-secondary)]">
                        <th className="py-2 pr-4">{t.common.month}</th>
                        <th className="py-2 pr-4 text-right">{t.common.count}</th>
                        <th className="py-2 pr-4 text-right">{t.buyers.totalBilled}</th>
                        <th className="py-2 pr-4 text-right">{t.buyers.totalJama}</th>
                        <th className="py-2 text-right">{t.buyers.totalBaki}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--shayona-border)]">
                      {monthlyBreakdown.map((m) => (
                        <tr key={m.monthKey}>
                          <td className="py-2 pr-4 font-semibold">{formatMonthLabel(m.monthKey)}</td>
                          <td className="py-2 pr-4 text-right tabular-nums">{m.bills}</td>
                          <td className="py-2 pr-4 text-right font-semibold tabular-nums">
                            {formatCurrency(m.billed)}
                          </td>
                          <td className="py-2 pr-4 text-right text-[var(--shayona-jama)] tabular-nums">
                            {formatCurrency(m.jama)}
                          </td>
                          <td className="py-2 text-right font-semibold text-[var(--shayona-baki)] tabular-nums">
                            {formatCurrency(m.baki)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Invoice History */}
            <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
              <h2 className="text-sm font-bold mb-3">
                {t.buyers.invoiceHistory} ({filteredInvoices.length})
              </h2>
              {filteredInvoices.length === 0 ? (
                <p className="text-sm text-[var(--shayona-text-secondary)]">
                  {t.buyers.noInvoices}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--shayona-border)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                        <th className="py-2 pr-4">{t.invoices.invoiceNumber}</th>
                        <th className="py-2 pr-4">{t.invoices.date}</th>
                        <th className="py-2 pr-4 text-right">{t.invoices.total}</th>
                        <th className="py-2 pr-4 text-right">{t.invoices.jama}</th>
                        <th className="py-2 text-right">{t.invoices.baki}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--shayona-border)]">
                      {filteredInvoices.map((inv) => (
                        <tr
                          key={inv.id}
                          onClick={() => openInvoiceDetail(inv.id)}
                          className="cursor-pointer hover:bg-[var(--shayona-surface-subtle)]"
                        >
                          <td className="py-2.5 pr-4 font-semibold text-[var(--shayona-accent)] hover:underline">
                            #{inv.invoiceNumber}
                          </td>
                          <td className="py-2.5 pr-4 text-[var(--shayona-text-secondary)]">
                            {inv.invoiceDate}
                          </td>
                          <td className="py-2.5 pr-4 text-right font-semibold tabular-nums">
                            {formatCurrency(inv.totalAmount)}
                          </td>
                          <td className="py-2.5 pr-4 text-right text-[var(--shayona-jama)] tabular-nums">
                            {formatCurrency(inv.paidAmount)}
                          </td>
                          <td
                            className={`py-2.5 text-right font-semibold tabular-nums ${
                              inv.remainingAmount > 0
                                ? 'text-[var(--shayona-baki)]'
                                : 'text-[var(--shayona-jama)]'
                            }`}
                          >
                            {formatCurrency(inv.remainingAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Payment History */}
            <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
              <h2 className="text-sm font-bold mb-3">
                {t.buyers.paymentHistory} ({filteredPayments.length})
              </h2>
              {filteredPayments.length === 0 ? (
                <p className="text-sm text-[var(--shayona-text-secondary)]">
                  {t.buyers.noPayments}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--shayona-border)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                        <th className="py-2 pr-4">{t.invoices.date}</th>
                        <th className="py-2 pr-4">{t.invoices.invoiceNumber}</th>
                        <th className="py-2 pr-4">{t.receipt.printNotes}</th>
                        <th className="py-2 text-right">{t.invoices.jama}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--shayona-border)]">
                      {filteredPayments.map((pay) => (
                        <tr key={pay.id}>
                          <td className="py-2.5 pr-4">{pay.paymentDate}</td>
                          <td className="py-2.5 pr-4 font-semibold">#{pay.invoiceNumber}</td>
                          <td className="py-2.5 pr-4 text-[var(--shayona-text-secondary)]">
                            {pay.notes ?? '—'}
                          </td>
                          <td className="py-2.5 text-right font-bold text-[var(--shayona-jama)] tabular-nums">
                            +{formatCurrency(pay.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {renderBuyerModal()}
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title={t.buyers.deleteConfirmTitle}
          message={t.buyers.deleteConfirmBody.replace('{name}', deleteTarget?.name ?? '')}
          confirmLabel={t.common.delete}
          cancelLabel={t.common.cancel}
          destructive
          loading={deleteBuyerMutation.isPending}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDelete()}
        />
      </div>
    );
  }

  // Directory List View
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-5 py-4">
        <div>
          <h1 className="text-lg font-bold">{t.buyers.title}</h1>
          <p className="text-xs text-[var(--shayona-text-secondary)]">{t.buyers.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" />
          {t.buyers.addBuyerBtn}
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-4 py-3 text-sm text-[var(--shayona-baki)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[var(--shayona-text-muted)]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t.buyers.searchPlaceholder}
          className="w-full rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
        />
      </div>

      {isError ? (
        <div className="rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-5 text-sm text-[var(--shayona-baki)] flex items-center justify-between">
          <span>{error instanceof Error ? error.message : 'Failed to load buyers.'}</span>
          <button type="button" onClick={() => void refetch()} className="font-semibold underline">
            {t.common.retry}
          </button>
        </div>
      ) : isLoading ? (
        <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-10 text-center text-sm text-[var(--shayona-text-secondary)]">
          {t.common.loading}
        </div>
      ) : buyers.length === 0 ? (
        <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-12 text-center">
          <Building2 className="mx-auto h-10 w-10 text-[var(--shayona-text-muted)]" />
          <h2 className="mt-3 text-base font-bold">{t.buyers.emptyTitle}</h2>
          <p className="mt-1 text-xs text-[var(--shayona-text-secondary)]">
            {t.buyers.emptySubtitle}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)]">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                <th className="px-4 py-3">Buyer</th>
                <th className="px-4 py-3">{t.buyers.totalBills}</th>
                <th className="px-4 py-3 text-right">{t.buyers.totalBilled}</th>
                <th className="px-4 py-3 text-right">{t.buyers.totalJama}</th>
                <th className="px-4 py-3 text-right">{t.buyers.totalBaki}</th>
                <th className="px-4 py-3 text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--shayona-border)]">
              {buyers.map((buyer) => (
                <tr key={buyer.id} className="hover:bg-[var(--shayona-surface-subtle)]">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => openBuyerDetail(buyer.id)}
                      className="text-left hover:underline"
                    >
                      <div className="font-semibold text-[var(--shayona-accent)]">
                        {buyer.name}
                      </div>
                      <div className="text-xs text-[var(--shayona-text-secondary)]">
                        {buyer.phone ? formatPhoneDisplay(buyer.phone) : '—'}
                      </div>
                    </button>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{buyer.totalBills}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatCurrency(buyer.totalAmount)}
                  </td>
                  <td className="px-4 py-3 text-right text-[var(--shayona-jama)] tabular-nums">
                    {formatCurrency(buyer.totalJama)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-bold tabular-nums ${
                      buyer.totalBaki > 0
                        ? 'text-[var(--shayona-baki)]'
                        : 'text-[var(--shayona-jama)]'
                    }`}
                  >
                    {formatCurrency(buyer.totalBaki)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(buyer)}
                        aria-label={`Edit ${buyer.name}`}
                        className="rounded-lg border border-[var(--shayona-border)] p-1.5 hover:bg-[var(--shayona-surface)]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(buyer)}
                        aria-label={`Delete ${buyer.name}`}
                        className="rounded-lg border border-[var(--shayona-baki-border)] p-1.5 text-[var(--shayona-baki)] hover:bg-[var(--shayona-baki-bg)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {renderBuyerModal()}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.buyers.deleteConfirmTitle}
        message={t.buyers.deleteConfirmBody.replace('{name}', deleteTarget?.name ?? '')}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        destructive
        loading={deleteBuyerMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowLeft,
  Edit3,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatCurrency } from '@/domain/currency';
import { formatMonthKey, formatMonthLabel } from '@/domain/dateUtils';
import { extract10DigitPhone, formatPhoneDisplay, normalizePhoneE164 } from '@/domain/phone';
import { customerFormSchema, CustomerFormValues } from '@/domain/validation';
import {
  useCreateCustomer,
  useCustomerDetail,
  useCustomers,
  useDeleteCustomer,
  useUpdateCustomer,
} from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { CustomerSummary } from '@/types/billing';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

export function CustomersPage() {
  const { t } = useLanguage();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const selectedCustomerId = useWorkspaceStore((s) => s.selectedCustomerId);
  const openCustomerDetail = useWorkspaceStore((s) => s.openCustomerDetail);
  const closeCustomerDetail = useWorkspaceStore((s) => s.closeCustomerDetail);
  const startBillingForCustomer = useWorkspaceStore((s) => s.startBillingForCustomer);
  const openInvoiceDetail = useWorkspaceStore((s) => s.openInvoiceDetail);

  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<CustomerSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomerSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: customers = [], isLoading, isError, error, refetch } = useCustomers(
    activeUserId,
    searchQuery,
  );
  const { data: customerDetail, isLoading: loadingDetail } = useCustomerDetail(
    activeUserId,
    selectedCustomerId,
  );

  const createCustomerMutation = useCreateCustomer(activeUserId);
  const updateCustomerMutation = useUpdateCustomer(activeUserId);
  const deleteCustomerMutation = useDeleteCustomer(activeUserId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: { name: '', phone: '', address: '' },
  });

  const openAddModal = () => {
    setActionError(null);
    setEditingCustomer(null);
    reset({ name: '', phone: '', address: '' });
    setModalMode('add');
  };

  const openEditModal = (customer: CustomerSummary) => {
    setActionError(null);
    setEditingCustomer(customer);
    reset({
      name: customer.name,
      phone: customer.phone ? extract10DigitPhone(customer.phone) : '',
      address: customer.address ?? '',
    });
    setModalMode('edit');
  };

  const onSubmitCustomer = async (values: CustomerFormValues) => {
    setActionError(null);
    const payload = {
      name: values.name.trim(),
      phone: values.phone?.trim() ? normalizePhoneE164(values.phone.trim()) : null,
      address: values.address?.trim() ? values.address.trim() : null,
    };

    try {
      if (modalMode === 'edit' && editingCustomer) {
        await updateCustomerMutation.mutateAsync({
          customerId: editingCustomer.id,
          input: payload,
        });
      } else {
        await createCustomerMutation.mutateAsync(payload);
      }
      setModalMode(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save customer.');
    }
  };

  const filteredInvoices = useMemo(() => {
    if (!customerDetail) return [];
    return customerDetail.invoices.filter(
      (inv) =>
        (!fromDate || inv.invoiceDate >= fromDate) && (!toDate || inv.invoiceDate <= toDate),
    );
  }, [customerDetail, fromDate, toDate]);

  const filteredPayments = useMemo(() => {
    if (!customerDetail) return [];
    return customerDetail.payments.filter(
      (pay) =>
        (!fromDate || pay.paymentDate >= fromDate) && (!toDate || pay.paymentDate <= toDate),
    );
  }, [customerDetail, fromDate, toDate]);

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

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await deleteCustomerMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      if (selectedCustomerId === deleteTarget.id) {
        closeCustomerDetail();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete customer.');
      setDeleteTarget(null);
    }
  };

  // Detail View
  if (selectedCustomerId) {
    return (
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              closeCustomerDetail();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--shayona-surface-subtle)]"
          >
            <ArrowLeft className="h-4 w-4" />
            {t.customers.backToList}
          </button>

          {customerDetail && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => startBillingForCustomer(customerDetail.customer.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                <ReceiptText className="h-3.5 w-3.5" />
                {t.customers.billForCustomer}
              </button>
              <button
                type="button"
                onClick={() => openEditModal(customerDetail.customer)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-3 py-2 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                {t.common.edit}
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(customerDetail.customer)}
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

        {loadingDetail || !customerDetail ? (
          <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-8 text-center text-sm text-[var(--shayona-text-secondary)]">
            {t.common.loading}
          </div>
        ) : (
          <>
            <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold">{customerDetail.customer.name}</h1>
                  <div className="mt-1 flex flex-wrap gap-4 text-sm text-[var(--shayona-text-secondary)]">
                    <span>
                      {customerDetail.customer.phone
                        ? formatPhoneDisplay(customerDetail.customer.phone)
                        : 'No mobile'}
                    </span>
                    {customerDetail.customer.address && <span>{customerDetail.customer.address}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="date"
                    aria-label={t.customers.fromDate}
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5"
                  />
                  <input
                    type="date"
                    aria-label={t.customers.toDate}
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
                      {t.customers.clearDates}
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-3">
                  <div className="text-xs text-[var(--shayona-text-secondary)]">
                    {t.customers.totalBills}
                  </div>
                  <div className="mt-1 text-lg font-bold">{customerDetail.customer.totalBills}</div>
                </div>
                <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-3">
                  <div className="text-xs text-[var(--shayona-text-secondary)]">
                    {t.customers.totalBilled}
                  </div>
                  <div className="mt-1 text-lg font-bold tabular-nums">
                    {formatCurrency(customerDetail.customer.totalAmount)}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] p-3">
                  <div className="text-xs text-[var(--shayona-jama)]">{t.customers.totalJama}</div>
                  <div className="mt-1 text-lg font-bold text-[var(--shayona-jama)] tabular-nums">
                    {formatCurrency(customerDetail.customer.totalJama)}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-3">
                  <div className="text-xs text-[var(--shayona-baki)]">{t.customers.totalBaki}</div>
                  <div className="mt-1 text-lg font-bold text-[var(--shayona-baki)] tabular-nums">
                    {formatCurrency(customerDetail.customer.totalBaki)}
                  </div>
                </div>
              </div>
            </section>

            {/* Monthly Summary */}
            {monthlyBreakdown.length > 0 && (
              <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
                <h2 className="text-sm font-bold mb-3">{t.customers.monthlySummary}</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--shayona-border)] uppercase text-[var(--shayona-text-secondary)]">
                        <th className="py-2 pr-4">{t.common.month}</th>
                        <th className="py-2 pr-4 text-right">{t.common.count}</th>
                        <th className="py-2 pr-4 text-right">{t.customers.totalBilled}</th>
                        <th className="py-2 pr-4 text-right">{t.customers.totalJama}</th>
                        <th className="py-2 text-right">{t.customers.totalBaki}</th>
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
                {t.customers.invoiceHistory} ({filteredInvoices.length})
              </h2>
              {filteredInvoices.length === 0 ? (
                <p className="text-sm text-[var(--shayona-text-secondary)]">
                  {t.customers.noInvoices}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--shayona-border)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                        <th className="py-2 pr-4">Bill #</th>
                        <th className="py-2 pr-4">Date</th>
                        <th className="py-2 pr-4 text-right">Total</th>
                        <th className="py-2 pr-4 text-right">Paid (Jama)</th>
                        <th className="py-2 text-right">Balance (Baki)</th>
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
                            {inv.invoiceNumber}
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
                {t.customers.paymentHistory} ({filteredPayments.length})
              </h2>
              {filteredPayments.length === 0 ? (
                <p className="text-sm text-[var(--shayona-text-secondary)]">
                  {t.customers.noPayments}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--shayona-border)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                        <th className="py-2 pr-4">Date</th>
                        <th className="py-2 pr-4">Invoice #</th>
                        <th className="py-2 pr-4">Notes</th>
                        <th className="py-2 text-right">Amount</th>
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

        {/* Modals inside detail view */}
        {renderCustomerModal()}
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title={t.customers.deleteConfirmTitle}
          message={t.customers.deleteConfirmBody.replace('{name}', deleteTarget?.name ?? '')}
          confirmLabel={t.common.delete}
          cancelLabel={t.common.cancel}
          destructive
          loading={deleteCustomerMutation.isPending}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    );
  }

  function renderCustomerModal() {
    if (!modalMode) return null;
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-modal-title"
      >
        <div className="w-full max-w-md rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-6 shadow-xl">
          <div className="flex items-center justify-between mb-4">
            <h2 id="customer-modal-title" className="text-base font-bold">
              {modalMode === 'edit' ? t.customers.editCustomerTitle : t.customers.addCustomerTitle}
            </h2>
            <button
              type="button"
              onClick={() => setModalMode(null)}
              className="rounded p-1 hover:bg-[var(--shayona-surface-subtle)]"
              aria-label={t.common.cancel}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit(onSubmitCustomer)} className="space-y-4">
            <div>
              <label
                htmlFor="cust-name-input"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.customers.nameLabel}
              </label>
              <input
                id="cust-name-input"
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
                htmlFor="cust-phone-input"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.customers.phoneLabel}
              </label>
              <input
                id="cust-phone-input"
                type="text"
                maxLength={10}
                {...register('phone')}
                placeholder="9876543210"
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
              />
              {errors.phone && (
                <p className="mt-1 text-xs text-[var(--shayona-baki)]">{errors.phone.message}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="cust-address-input"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.customers.addressLabel}
              </label>
              <textarea
                id="cust-address-input"
                rows={2}
                {...register('address')}
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
              />
              {errors.address && (
                <p className="mt-1 text-xs text-[var(--shayona-baki)]">{errors.address.message}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg border border-[var(--shayona-border)] px-4 py-2 text-sm font-medium hover:bg-[var(--shayona-surface-subtle)]"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {modalMode === 'edit' ? t.customers.updateCustomerBtn : t.customers.saveCustomerBtn}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-5 py-3.5">
        <div>
          <h1 className="text-lg font-bold">{t.customers.title}</h1>
          <p className="text-xs text-[var(--shayona-text-secondary)]">{t.customers.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" />
          {t.customers.addCustomerBtn}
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

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--shayona-text-muted)]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t.customers.searchPlaceholder}
          className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
        />
      </div>

      {/* Directory Table */}
      {isLoading ? (
        <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-10 text-center text-sm text-[var(--shayona-text-secondary)]">
          {t.common.loading}
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-6 text-center text-sm text-[var(--shayona-baki)]">
          <p>{error instanceof Error ? error.message : 'Failed to load customers.'}</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-3 rounded-lg border border-[var(--shayona-baki-border)] px-3 py-1.5 text-xs font-semibold"
          >
            {t.common.retry}
          </button>
        </div>
      ) : customers.length === 0 ? (
        <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-12 text-center">
          <Users className="mx-auto h-10 w-10 text-[var(--shayona-text-muted)]" />
          <h2 className="mt-3 text-base font-bold">{t.customers.emptyTitle}</h2>
          <p className="mt-1 text-sm text-[var(--shayona-text-secondary)]">
            {t.customers.emptySubtitle}
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-4 rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white"
          >
            {t.customers.addCustomerBtn}
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)]">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3 text-right">Bills</th>
                <th className="px-4 py-3 text-right">Total Billed</th>
                <th className="px-4 py-3 text-right">Balance (Baki)</th>
                <th className="px-4 py-3 text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--shayona-border)]">
              {customers.map((cust) => (
                <tr
                  key={cust.id}
                  className="hover:bg-[var(--shayona-surface-subtle)]/60 transition-colors"
                >
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => openCustomerDetail(cust.id)}
                      className="font-semibold text-[var(--shayona-accent)] hover:underline text-left"
                    >
                      {cust.name}
                    </button>
                    {cust.address && (
                      <div className="text-xs text-[var(--shayona-text-secondary)]">
                        {cust.address}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[var(--shayona-text-secondary)]">
                    {cust.phone ? formatPhoneDisplay(cust.phone) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{cust.totalBills}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatCurrency(cust.totalAmount)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-bold tabular-nums ${
                      cust.totalBaki > 0
                        ? 'text-[var(--shayona-baki)]'
                        : 'text-[var(--shayona-jama)]'
                    }`}
                  >
                    {formatCurrency(cust.totalBaki)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(cust)}
                        aria-label={`Edit ${cust.name}`}
                        className="rounded p-1.5 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-subtle)]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(cust)}
                        aria-label={`Delete ${cust.name}`}
                        className="rounded p-1.5 text-[var(--shayona-baki)] hover:bg-[var(--shayona-baki-bg)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {renderCustomerModal()}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.customers.deleteConfirmTitle}
        message={t.customers.deleteConfirmBody.replace('{name}', deleteTarget?.name ?? '')}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        destructive
        loading={deleteCustomerMutation.isPending}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

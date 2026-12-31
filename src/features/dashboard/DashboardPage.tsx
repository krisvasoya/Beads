import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  CreditCard,
  Database,
  HardDrive,
  Plus,
  ReceiptText,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { formatCurrency } from '@/domain/currency';
import { DateFilter, formatLocalDate, getDateRange } from '@/domain/dateUtils';
import { useBackupStatus, useCreateBackup, useDashboardSummary } from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';

export function DashboardPage() {
  const { t } = useLanguage();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const setActiveRoute = useWorkspaceStore((s) => s.setActiveRoute);
  const openInvoiceDetail = useWorkspaceStore((s) => s.openInvoiceDetail);

  const [dateFilter, setDateFilter] = useState<DateFilter>('THIS_MONTH');
  const [customFrom, setCustomFrom] = useState(() => formatLocalDate(new Date()));
  const [customTo, setCustomTo] = useState(() => formatLocalDate(new Date()));

  const range = useMemo(
    () => getDateRange(dateFilter, { from: customFrom, to: customTo }),
    [dateFilter, customFrom, customTo],
  );

  const { data: summary, isLoading, isError, error, refetch } = useDashboardSummary(
    activeUserId,
    range.startDate,
    range.endDate,
  );
  const { data: backupStatus } = useBackupStatus();
  const createBackupMutation = useCreateBackup();
  const [quickBackupSuccess, setQuickBackupSuccess] = useState<string | null>(null);

  const filterButtons: { id: DateFilter; label: string }[] = [
    { id: 'TODAY', label: t.dashboard.filterToday },
    { id: 'THIS_WEEK', label: t.dashboard.filterWeek },
    { id: 'THIS_MONTH', label: t.dashboard.filterMonth },
    { id: 'THIS_YEAR', label: t.dashboard.filterYear },
    { id: 'CUSTOM', label: t.dashboard.filterCustom },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-5 py-4">
        <div>
          <h1 className="text-lg font-bold">{t.dashboard.title}</h1>
          <p className="text-xs text-[var(--shayona-text-secondary)]">
            {t.dashboard.subtitle} · <span className="font-semibold">{range.startDate}</span> →{' '}
            <span className="font-semibold">{range.endDate}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveRoute('expenses')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] px-3.5 py-2 text-xs font-semibold hover:opacity-90"
          >
            <Wallet className="h-3.5 w-3.5" />
            {t.dashboard.quickAddExpense}
          </button>
          <button
            type="button"
            onClick={() => setActiveRoute('invoices')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
          >
            {t.dashboard.quickViewBaki}
          </button>
          <button
            type="button"
            onClick={() => setActiveRoute('billing')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.dashboard.quickNewBill}
          </button>
        </div>
      </div>

      {/* Date Range Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-4 py-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--shayona-text-secondary)]">
          <Calendar className="h-3.5 w-3.5" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setDateFilter(btn.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                dateFilter === btn.id
                  ? 'bg-[var(--shayona-accent)] text-white'
                  : 'border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {dateFilter === 'CUSTOM' && (
          <div className="flex flex-wrap items-center gap-2 ml-auto text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-[var(--shayona-text-secondary)]">{t.dashboard.fromDate}</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1 text-xs"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-[var(--shayona-text-secondary)]">{t.dashboard.toDate}</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1 text-xs"
              />
            </label>
          </div>
        )}
      </div>

      {isError ? (
        <div className="rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-5 text-sm text-[var(--shayona-baki)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            <span>{error instanceof Error ? error.message : 'Failed to load dashboard.'}</span>
          </div>
          <button type="button" onClick={() => void refetch()} className="font-semibold underline">
            {t.common.retry}
          </button>
        </div>
      ) : isLoading || !summary ? (
        <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-10 text-center text-sm text-[var(--shayona-text-secondary)]">
          {t.common.loading}
        </div>
      ) : (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-text-secondary)]">
                <span>{t.dashboard.totalBilled}</span>
                <ReceiptText className="h-4 w-4 text-[var(--shayona-accent)]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold tabular-nums">
                {formatCurrency(summary.totalBilledPaise)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-text-secondary)]">
                {summary.totalInvoicesCount} {t.dashboard.totalInvoicesCount}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-jama)]">
                <span>{t.dashboard.totalJama}</span>
                <ArrowDownRight className="h-4 w-4" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[var(--shayona-jama)] tabular-nums">
                {formatCurrency(summary.totalJamaPaise)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-jama)]">
                {summary.paidTransactionsCount} {t.dashboard.paidCount}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-baki)]">
                <span>{t.dashboard.totalBaki}</span>
                <ArrowUpRight className="h-4 w-4" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[var(--shayona-baki)] tabular-nums">
                {formatCurrency(summary.totalBakiPaise)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-baki)]">
                {summary.pendingInvoicesCount} {t.dashboard.pendingCount}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-expense-bg)] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-expense)]">
                <span>{t.dashboard.totalExpenses}</span>
                <CreditCard className="h-4 w-4" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[var(--shayona-expense)] tabular-nums">
                {formatCurrency(summary.totalExpensesPaise)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-text-secondary)]">
                {range.startDate} – {range.endDate}
              </div>
            </div>
          </div>

          {/* Two-Column Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Recent Invoices */}
            <section className="lg:col-span-7 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold">{t.dashboard.recentInvoices}</h2>
                <button
                  type="button"
                  onClick={() => setActiveRoute('invoices')}
                  className="text-xs font-semibold text-[var(--shayona-accent)] hover:underline"
                >
                  {t.common.viewAll}
                </button>
              </div>

              {summary.recentInvoices.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--shayona-text-secondary)]">
                  {t.dashboard.noRecentInvoices}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--shayona-border)] uppercase text-[var(--shayona-text-secondary)]">
                        <th className="py-2 pr-3">{t.invoices.invoiceNumber}</th>
                        <th className="py-2 pr-3">{t.invoices.party}</th>
                        <th className="py-2 pr-3">{t.invoices.date}</th>
                        <th className="py-2 pr-3 text-right">{t.invoices.total}</th>
                        <th className="py-2 text-right">{t.invoices.baki}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--shayona-border)]">
                      {summary.recentInvoices.map((inv) => (
                        <tr
                          key={inv.id}
                          onClick={() => openInvoiceDetail(inv.id)}
                          className="cursor-pointer hover:bg-[var(--shayona-surface-subtle)]"
                        >
                          <td className="py-2.5 pr-3 font-bold">#{inv.invoiceNumber}</td>
                          <td className="py-2.5 pr-3">
                            <span className="font-medium">{inv.partyName}</span>
                            <span className="ml-1.5 rounded bg-[var(--shayona-surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--shayona-text-secondary)]">
                              {inv.partyType === 'BUYER'
                                ? t.common.buyerBadge
                                : t.common.customerBadge}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-[var(--shayona-text-secondary)]">
                            {inv.invoiceDate}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">
                            {formatCurrency(inv.totalAmount)}
                          </td>
                          <td
                            className={`py-2.5 text-right font-bold tabular-nums ${
                              inv.remainingAmount > 0
                                ? 'text-[var(--shayona-baki)]'
                                : 'text-[var(--shayona-jama)]'
                            }`}
                          >
                            {inv.remainingAmount > 0
                              ? formatCurrency(inv.remainingAmount)
                              : t.common.statusPaid}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Recent Payments */}
            <section className="lg:col-span-5 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold">{t.dashboard.recentPayments}</h2>
              </div>

              {summary.recentPayments.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--shayona-text-secondary)]">
                  {t.dashboard.noRecentPayments}
                </p>
              ) : (
                <div className="divide-y divide-[var(--shayona-border)]">
                  {summary.recentPayments.map((pay) => (
                    <button
                      key={pay.id}
                      type="button"
                      onClick={() => openInvoiceDetail(pay.invoiceId)}
                      className="flex w-full items-center justify-between py-2.5 text-left hover:bg-[var(--shayona-surface-subtle)] rounded px-1"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold">{pay.partyName}</div>
                        <div className="text-[11px] text-[var(--shayona-text-secondary)]">
                          #{pay.invoiceNumber} · {pay.paymentDate}
                          {pay.notes ? ` · ${pay.notes}` : ''}
                        </div>
                      </div>
                      <span className="ml-2 shrink-0 text-xs font-extrabold text-[var(--shayona-jama)] tabular-nums">
                        +{formatCurrency(pay.amount)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Local Storage & Backup Protection Status Card */}
          <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[var(--shayona-accent)]" />
                <h2 className="text-sm font-bold">{t.dashboard.storageTitle}</h2>
                {backupStatus && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      backupStatus.integrityOk
                        ? 'bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)]'
                        : 'bg-[var(--shayona-baki-bg)] text-[var(--shayona-baki)]'
                    }`}
                  >
                    <ShieldCheck className="h-3 w-3" />
                    {backupStatus.integrityOk ? t.dashboard.dbHealthy : t.dashboard.dbIssue}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={createBackupMutation.isPending}
                  onClick={() => {
                    setQuickBackupSuccess(null);
                    void createBackupMutation.mutateAsync(null).then((rec) => {
                      setQuickBackupSuccess(rec.backupPath);
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-jama)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  {createBackupMutation.isPending
                    ? t.dashboard.backingUp
                    : t.dashboard.backupNowBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveRoute('backups')}
                  className="rounded-lg border border-[var(--shayona-border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
                >
                  {t.dashboard.manageBackupsBtn}
                </button>
              </div>
            </div>

            {backupStatus?.backupReminderDue && !quickBackupSuccess && (
              <div className="flex items-center gap-2 rounded-lg border border-[var(--shayona-expense)] bg-[var(--shayona-expense-bg)] px-3 py-2 text-xs text-[var(--shayona-expense)] font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  <strong>{t.dashboard.reminderTitle}:</strong> {t.dashboard.reminderBody}
                </span>
              </div>
            )}

            {quickBackupSuccess && (
              <div className="flex items-center gap-2 rounded-lg border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] px-3 py-2 text-xs text-[var(--shayona-jama)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="truncate font-mono">{quickBackupSuccess}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[var(--shayona-text-secondary)]">
              <div className="truncate">
                <span className="font-semibold text-[var(--shayona-text)]">
                  {t.dashboard.dbLocationLabel}:{' '}
                </span>
                <code className="font-mono">{backupStatus?.dbPath ?? 'shayona.db'}</code>
              </div>
              <div>
                <span className="font-semibold text-[var(--shayona-text)]">
                  {t.dashboard.lastBackupLabel}:{' '}
                </span>
                <span>
                  {backupStatus?.lastSuccessfulBackup
                    ? new Date(backupStatus.lastSuccessfulBackup.createdAt).toLocaleString()
                    : t.dashboard.noBackupYet}
                </span>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

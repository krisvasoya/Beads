import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  FileText,
  HardDrive,
  Plus,
  ReceiptText,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DateRangePicker } from '@/components/ui/DatePicker';
import { DashboardSkeleton } from '@/components/ui/Skeleton';
import { formatCurrency } from '@/domain/currency';
import { DateFilter, formatLocalDate, getDateRange } from '@/domain/dateUtils';
import {
  useBackupStatus,
  useBuyers,
  useCreateBackup,
  useCustomers,
  useDashboardSummary,
  useExpenses,
  useInvoices,
} from '@/features/billing/hooks';
import { SalesAnalyticsCharts } from '@/features/dashboard/SalesAnalyticsCharts';
import { useLanguage } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';

function formatHeroClock(now: Date): { dateStr: string; timeStr: string } {
  const dateStr = now.toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return { dateStr, timeStr };
}

export function DashboardPage() {
  const { t } = useLanguage();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const setActiveRoute = useWorkspaceStore((s) => s.setActiveRoute);
  const openInvoiceDetail = useWorkspaceStore((s) => s.openInvoiceDetail);

  const [dateFilter, setDateFilter] = useState<DateFilter>('THIS_MONTH');
  const [customFrom, setCustomFrom] = useState(() => formatLocalDate(new Date()));
  const [customTo, setCustomTo] = useState(() => formatLocalDate(new Date()));
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const range = useMemo(
    () => getDateRange(dateFilter, { from: customFrom, to: customTo }),
    [dateFilter, customFrom, customTo],
  );

  const {
    data: summary,
    isLoading,
    isError,
    error,
    refetch,
  } = useDashboardSummary(activeUserId, range.startDate, range.endDate);
  const { data: periodInvoices = [] } = useInvoices(activeUserId, {
    startDate: range.startDate,
    endDate: range.endDate,
  });
  const { data: periodExpenses = [] } = useExpenses(
    activeUserId,
    range.startDate,
    range.endDate,
  );
  const { data: customers = [] } = useCustomers(activeUserId);
  const { data: buyers = [] } = useBuyers(activeUserId);
  const { data: backupStatus } = useBackupStatus();
  const createBackupMutation = useCreateBackup();
  const [quickBackupSuccess, setQuickBackupSuccess] = useState<string | null>(null);

  const heroClock = useMemo(() => formatHeroClock(now), [now]);

  const filterButtons: { id: DateFilter; label: string }[] = [
    { id: 'TODAY', label: t.dashboard.filterToday },
    { id: 'THIS_WEEK', label: t.dashboard.filterWeek },
    { id: 'THIS_MONTH', label: t.dashboard.filterMonth },
    { id: 'THIS_YEAR', label: t.dashboard.filterYear },
    { id: 'CUSTOM', label: t.dashboard.filterCustom },
  ];

  const handleQuickBackup = () => {
    setQuickBackupSuccess(null);
    void createBackupMutation.mutateAsync(null).then((rec) => {
      setQuickBackupSuccess(rec.backupPath);
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Hero Banner */}
      <Card elevated padding="lg" className="relative overflow-hidden">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[var(--shayona-text)]">
              SHAYONA ENTERPRISE
            </h1>
            <div
              className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--shayona-accent)]"
              data-testid="dashboard-live-clock"
            >
              <span>{heroClock.dateStr}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{heroClock.timeStr}</span>
            </div>
            <p className="max-w-2xl text-xs sm:text-sm text-[var(--shayona-text-secondary)]">
              {t.dashboard.heroSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              size="md"
              icon={<Download className="h-4 w-4" />}
              disabled={createBackupMutation.isPending}
              onClick={handleQuickBackup}
            >
              {createBackupMutation.isPending
                ? t.dashboard.backingUp
                : t.dashboard.exportBackupBtn}
            </Button>
            <Button
              variant="secondary"
              size="md"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => setActiveRoute('expenses')}
            >
              {t.dashboard.quickAddExpense}
            </Button>
            <Button
              variant="primary"
              size="md"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => setActiveRoute('billing')}
            >
              {t.dashboard.quickNewBill}
            </Button>
          </div>
        </div>
      </Card>

      {/* Date Range Filters */}
      <Card padding="sm" className="flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--shayona-text-secondary)]">
          <Calendar className="h-4 w-4 text-[var(--shayona-accent)]" />
          <span>
            {range.startDate} → {range.endDate}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setDateFilter(btn.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                dateFilter === btn.id
                  ? 'bg-[var(--shayona-accent)] text-white shadow-xs'
                  : 'border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {dateFilter === 'CUSTOM' && (
          <div className="ml-auto">
            <DateRangePicker
              startDate={customFrom}
              endDate={customTo}
              startLabel={t.dashboard.fromDate}
              endLabel={t.dashboard.toDate}
              allowClear={false}
              onChange={(s, e) => {
                setCustomFrom(s);
                setCustomTo(e);
              }}
            />
          </div>
        )}
      </Card>

      {isError ? (
        <Card className="border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] text-sm text-[var(--shayona-baki)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            <span>{error instanceof Error ? error.message : 'Failed to load dashboard.'}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t.common.retry}
          </Button>
        </Card>
      ) : isLoading || !summary ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* Business Overview KPI Section */}
          <section className="space-y-3" aria-label={t.dashboard.title}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--shayona-text)]">{t.dashboard.title}</h2>
              <span className="text-xs text-[var(--shayona-text-muted)]">
                {t.dashboard.subtitle}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Card interactive padding="md" onClick={() => setActiveRoute('invoices')}>
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-text-secondary)]">
                <span>{t.dashboard.totalBilled}</span>
                <ReceiptText className="h-4 w-4 text-[var(--shayona-accent)]" />
              </div>
              <div className="mt-2.5 text-xl font-extrabold tracking-tight tabular-nums">
                {formatCurrency(summary.totalBilledPaise)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-text-muted)]">
                {summary.totalInvoicesCount} {t.dashboard.totalInvoicesCount}
              </div>
            </Card>

            <Card
              interactive
              padding="md"
              className="border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)]"
              onClick={() => setActiveRoute('invoices')}
            >
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-jama)]">
                <span>{t.dashboard.totalJama}</span>
                <ArrowDownRight className="h-4 w-4" />
              </div>
              <div className="mt-2.5 text-xl font-extrabold tracking-tight text-[var(--shayona-jama)] tabular-nums">
                {formatCurrency(summary.totalJamaPaise)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-jama)]">
                {summary.paidTransactionsCount} {t.dashboard.paidCount}
              </div>
            </Card>

            <Card
              interactive
              padding="md"
              className="border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)]"
              onClick={() => setActiveRoute('invoices')}
            >
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-baki)]">
                <span>{t.dashboard.totalBaki}</span>
                <ArrowUpRight className="h-4 w-4" />
              </div>
              <div className="mt-2.5 text-xl font-extrabold tracking-tight text-[var(--shayona-baki)] tabular-nums">
                {formatCurrency(summary.totalBakiPaise)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-baki)]">
                {summary.pendingInvoicesCount} {t.dashboard.pendingCount}
              </div>
            </Card>

            <Card
              interactive
              padding="md"
              className="bg-[var(--shayona-expense-bg)]"
              onClick={() => setActiveRoute('expenses')}
            >
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-expense)]">
                <span>{t.dashboard.totalExpenses}</span>
                <CreditCard className="h-4 w-4" />
              </div>
              <div className="mt-2.5 text-xl font-extrabold tracking-tight text-[var(--shayona-expense)] tabular-nums">
                {formatCurrency(summary.totalExpensesPaise)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-text-secondary)]">
                {periodExpenses.length} {t.nav.expenses}
              </div>
            </Card>

            <Card interactive padding="md" onClick={() => setActiveRoute('invoices')}>
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-text-secondary)]">
                <span>{t.dashboard.totalInvoicesCount}</span>
                <FileText className="h-4 w-4 text-[var(--shayona-purple)]" />
              </div>
              <div className="mt-2.5 text-xl font-extrabold tracking-tight tabular-nums">
                {summary.totalInvoicesCount}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-text-muted)]">
                {summary.paidTransactionsCount} {t.common.statusPaid} · {summary.pendingInvoicesCount}{' '}
                {t.common.statusBaki}
              </div>
            </Card>

            <Card interactive padding="md" onClick={() => setActiveRoute('customers')}>
              <div className="flex items-center justify-between text-xs font-medium text-[var(--shayona-text-secondary)]">
                <span>{t.dashboard.activeAccounts}</span>
                <Users className="h-4 w-4 text-[var(--shayona-yellow)]" />
              </div>
              <div className="mt-2.5 text-xl font-extrabold tracking-tight tabular-nums">
                {customers.length + buyers.length}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shayona-text-muted)]">
                {customers.length} {t.nav.customers} · {buyers.length} {t.nav.buyers}
              </div>
            </Card>
            </div>
          </section>

          {/* Analytics Charts */}
          <SalesAnalyticsCharts
            invoices={periodInvoices}
            expenses={periodExpenses}
            totalBilledPaise={summary.totalBilledPaise}
            totalJamaPaise={summary.totalJamaPaise}
          />

          {/* Recent Activity Grid */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Recent Invoices */}
            <Card className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--shayona-text)]">
                  {t.dashboard.recentInvoices}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveRoute('invoices')}
                  className="text-xs font-semibold text-[var(--shayona-accent)] hover:underline cursor-pointer"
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
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--shayona-border)] uppercase text-[var(--shayona-text-muted)]">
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
                          className="cursor-pointer hover:bg-[var(--shayona-surface-subtle)] transition-colors"
                        >
                          <td className="py-2.5 pr-3 font-bold">#{inv.invoiceNumber}</td>
                          <td className="py-2.5 pr-3">
                            <span className="font-medium">{inv.partyName}</span>
                            <span className="ml-1.5 rounded bg-[var(--shayona-surface-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--shayona-text-secondary)]">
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
            </Card>

            {/* Recent Payments & Expenses Stack */}
            <div className="lg:col-span-5 space-y-5">
              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[var(--shayona-text)]">
                    {t.dashboard.recentPayments}
                  </h2>
                </div>

                {summary.recentPayments.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--shayona-text-secondary)]">
                    {t.dashboard.noRecentPayments}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--shayona-border)]">
                    {summary.recentPayments.slice(0, 4).map((pay) => (
                      <button
                        key={pay.id}
                        type="button"
                        onClick={() => openInvoiceDetail(pay.invoiceId)}
                        className="flex w-full items-center justify-between rounded-lg px-2 py-2.5 text-left hover:bg-[var(--shayona-surface-subtle)] transition-colors cursor-pointer"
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
              </Card>

              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[var(--shayona-text)]">
                    {t.dashboard.recentExpenses}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveRoute('expenses')}
                    className="text-xs font-semibold text-[var(--shayona-accent)] hover:underline cursor-pointer"
                  >
                    {t.common.viewAll}
                  </button>
                </div>

                {periodExpenses.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--shayona-text-secondary)]">
                    {t.dashboard.noRecentExpenses}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--shayona-border)]">
                    {periodExpenses.slice(0, 4).map((exp) => (
                      <div
                        key={exp.id}
                        className="flex items-center justify-between px-2 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{t.nav.expenses}</div>
                          <div className="text-[11px] text-[var(--shayona-text-secondary)]">
                            {exp.expenseDate}
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 font-bold text-[var(--shayona-expense)] tabular-nums">
                          -{formatCurrency(exp.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>

          {/* Local Storage & Backup Protection Status Card */}
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[var(--shayona-accent)]" />
                <h2 className="text-sm font-bold">{t.dashboard.storageTitle}</h2>
                {backupStatus && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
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
                <Button
                  variant="success"
                  size="sm"
                  icon={<HardDrive className="h-3.5 w-3.5" />}
                  disabled={createBackupMutation.isPending}
                  onClick={handleQuickBackup}
                >
                  {createBackupMutation.isPending
                    ? t.dashboard.backingUp
                    : t.dashboard.backupNowBtn}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveRoute('backups')}
                >
                  {t.dashboard.manageBackupsBtn}
                </Button>
              </div>
            </div>

            {backupStatus?.backupReminderDue && !quickBackupSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--shayona-expense)] bg-[var(--shayona-expense-bg)] px-3 py-2 text-xs font-medium text-[var(--shayona-expense)]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  <strong>{t.dashboard.reminderTitle}:</strong> {t.dashboard.reminderBody}
                </span>
              </div>
            )}

            {quickBackupSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] px-3 py-2 text-xs text-[var(--shayona-jama)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="truncate font-mono">{quickBackupSuccess}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 text-xs text-[var(--shayona-text-secondary)] md:grid-cols-2">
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
          </Card>
        </>
      )}
    </div>
  );
}

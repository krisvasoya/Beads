import { useMemo, useState } from 'react';
import { BarChart3, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { formatCurrency } from '@/domain/currency';
import { useLanguage } from '@/localization';
import { ExpenseRecord, InvoiceSummary } from '@/types/billing';

interface SalesAnalyticsChartsProps {
  invoices: InvoiceSummary[];
  expenses: ExpenseRecord[];
  totalBilledPaise: number;
  totalJamaPaise: number;
}

interface DayBucket {
  date: string;
  label: string;
  billedPaise: number;
  jamaPaise: number;
}

interface MonthBucket {
  monthKey: string;
  label: string;
  billedPaise: number;
  expensePaise: number;
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatShortMonth(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

export function SalesAnalyticsCharts({
  invoices,
  expenses,
  totalBilledPaise,
  totalJamaPaise,
}: SalesAnalyticsChartsProps) {
  const { t } = useLanguage();
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null);
  const [hoveredMonthIndex, setHoveredMonthIndex] = useState<number | null>(null);

  const dailyBuckets = useMemo<DayBucket[]>(() => {
    const map = new Map<string, { billed: number; jama: number }>();
    for (const inv of invoices) {
      const prev = map.get(inv.invoiceDate) ?? { billed: 0, jama: 0 };
      prev.billed += inv.totalAmount;
      prev.jama += inv.paidAmount;
      map.set(inv.invoiceDate, prev);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([date, sums]) => ({
        date,
        label: formatShortDate(date),
        billedPaise: sums.billed,
        jamaPaise: sums.jama,
      }));
  }, [invoices]);

  const monthlyBuckets = useMemo<MonthBucket[]>(() => {
    const map = new Map<string, { billed: number; expense: number }>();
    for (const inv of invoices) {
      const key = inv.invoiceDate.slice(0, 7);
      const prev = map.get(key) ?? { billed: 0, expense: 0 };
      prev.billed += inv.totalAmount;
      map.set(key, prev);
    }
    for (const exp of expenses) {
      const key = exp.expenseDate.slice(0, 7);
      const prev = map.get(key) ?? { billed: 0, expense: 0 };
      prev.expense += exp.amount;
      map.set(key, prev);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([monthKey, sums]) => ({
        monthKey,
        label: formatShortMonth(monthKey),
        billedPaise: sums.billed,
        expensePaise: sums.expense,
      }));
  }, [invoices, expenses]);

  const collectionRatePct = useMemo(() => {
    if (totalBilledPaise <= 0) return 0;
    return Math.min(100, Math.round((totalJamaPaise / totalBilledPaise) * 100));
  }, [totalBilledPaise, totalJamaPaise]);

  const hasChartData = dailyBuckets.length > 0 || monthlyBuckets.length > 0;
  const maxDailyPaise = Math.max(
    1,
    ...dailyBuckets.map((d) => Math.max(d.billedPaise, d.jamaPaise)),
  );
  const maxMonthlyPaise = Math.max(
    1,
    ...monthlyBuckets.map((m) => Math.max(m.billedPaise, m.expensePaise)),
  );

  const activeDay = hoveredDayIndex !== null ? dailyBuckets[hoveredDayIndex] ?? null : null;
  const activeMonth =
    hoveredMonthIndex !== null ? monthlyBuckets[hoveredMonthIndex] ?? null : null;

  return (
    <section aria-label={t.dashboard.analyticsTitle} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-[var(--shayona-accent)]" />
          <h2 className="text-sm font-bold text-[var(--shayona-text)]">
            {t.dashboard.analyticsTitle}
          </h2>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="text-[var(--shayona-text-secondary)]">
            {t.dashboard.collectionRate}:
          </span>
          <div className="flex items-center gap-2">
            <div className="h-2 w-24 overflow-hidden rounded-full bg-[var(--shayona-surface-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--shayona-jama)] transition-[width] duration-300"
                style={{ width: `${collectionRatePct}%` }}
              />
            </div>
            <span className="font-bold tabular-nums text-[var(--shayona-jama)]">
              {collectionRatePct}%
            </span>
          </div>
        </div>
      </div>

      {!hasChartData ? (
        <Card padding="lg" className="text-center">
          <BarChart3 className="mx-auto h-8 w-8 text-[var(--shayona-text-muted)]" />
          <p className="mt-2 text-xs text-[var(--shayona-text-secondary)]">
            {t.dashboard.noAnalyticsData}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Daily Sales vs Collections */}
          <Card className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--shayona-text-secondary)]">
                {t.dashboard.dailyTrendTitle}
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-[var(--shayona-text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--shayona-accent)]" />
                  {t.dashboard.totalBilled}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--shayona-jama)]" />
                  {t.invoices.jama}
                </span>
              </div>
            </div>

            {dailyBuckets.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--shayona-text-muted)]">
                {t.dashboard.noRecentInvoices}
              </div>
            ) : (
              <>
                <div className="min-h-6 text-xs">
                  {activeDay ? (
                    <div className="inline-flex flex-wrap items-center gap-3 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] px-2.5 py-1">
                      <span className="font-bold text-[var(--shayona-text)]">
                        {activeDay.date}
                      </span>
                      <span className="text-[var(--shayona-accent)] font-semibold tabular-nums">
                        {t.invoices.total}: {formatCurrency(activeDay.billedPaise)}
                      </span>
                      <span className="text-[var(--shayona-jama)] font-semibold tabular-nums">
                        {t.invoices.jama}: {formatCurrency(activeDay.jamaPaise)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--shayona-text-muted)]">
                      Hover bars to inspect daily totals
                    </span>
                  )}
                </div>

                <svg
                  viewBox="0 0 560 190"
                  className="h-48 w-full select-none"
                  role="img"
                  aria-label={t.dashboard.dailyTrendTitle}
                >
                  {[0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = 152 - ratio * 124;
                    return (
                      <line
                        key={ratio}
                        x1={16}
                        x2={548}
                        y1={y}
                        y2={y}
                        stroke="var(--shayona-border)"
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                    );
                  })}

                  {dailyBuckets.map((day, idx) => {
                    const slotWidth = 520 / dailyBuckets.length;
                    const groupX = 20 + idx * slotWidth + slotWidth / 2;
                    const barW = Math.min(18, Math.max(8, slotWidth * 0.28));
                    const billedH = Math.max(4, Math.round((day.billedPaise / maxDailyPaise) * 124));
                    const jamaH = Math.max(
                      day.jamaPaise > 0 ? 4 : 0,
                      Math.round((day.jamaPaise / maxDailyPaise) * 124),
                    );
                    const isHovered = hoveredDayIndex === idx;

                    return (
                      <g
                        key={day.date}
                        onMouseEnter={() => setHoveredDayIndex(idx)}
                        onMouseLeave={() => setHoveredDayIndex(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={groupX - slotWidth / 2}
                          y={16}
                          width={slotWidth}
                          height={156}
                          rx={6}
                          fill={isHovered ? 'var(--shayona-surface-subtle)' : 'transparent'}
                        />
                        <rect
                          x={groupX - barW - 2}
                          y={152 - billedH}
                          width={barW}
                          height={billedH}
                          rx={4}
                          fill="var(--shayona-accent)"
                          className="shayona-chart-bar"
                        />
                        <rect
                          x={groupX + 2}
                          y={152 - jamaH}
                          width={barW}
                          height={jamaH}
                          rx={4}
                          fill="var(--shayona-jama)"
                          className="shayona-chart-bar"
                        />
                        <text
                          x={groupX}
                          y={174}
                          textAnchor="middle"
                          fontSize="10"
                          fill="var(--shayona-text-muted)"
                        >
                          {day.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </>
            )}
          </Card>

          {/* Monthly Sales vs Expenses */}
          <Card className="lg:col-span-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--shayona-text-secondary)]">
                {t.dashboard.monthlyFlowTitle}
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-[var(--shayona-text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--shayona-accent)]" />
                  {t.dashboard.totalBilled}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--shayona-expense)]" />
                  {t.nav.expenses}
                </span>
              </div>
            </div>

            <div className="min-h-6 text-xs">
              {activeMonth ? (
                <div className="inline-flex flex-wrap items-center gap-3 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] px-2.5 py-1">
                  <span className="font-bold text-[var(--shayona-text)]">
                    {activeMonth.label}
                  </span>
                  <span className="text-[var(--shayona-accent)] font-semibold tabular-nums">
                    {formatCurrency(activeMonth.billedPaise)}
                  </span>
                  <span className="text-[var(--shayona-expense)] font-semibold tabular-nums">
                    {formatCurrency(activeMonth.expensePaise)}
                  </span>
                </div>
              ) : (
                <span className="text-[11px] text-[var(--shayona-text-muted)]">
                  Sales billed vs shop expenses by month
                </span>
              )}
            </div>

            <svg
              viewBox="0 0 380 190"
              className="h-48 w-full select-none"
              role="img"
              aria-label={t.dashboard.monthlyFlowTitle}
            >
              {[0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 152 - ratio * 124;
                return (
                  <line
                    key={ratio}
                    x1={12}
                    x2={368}
                    y1={y}
                    y2={y}
                    stroke="var(--shayona-border)"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                );
              })}

              {monthlyBuckets.map((month, idx) => {
                const slotWidth = 348 / monthlyBuckets.length;
                const groupX = 16 + idx * slotWidth + slotWidth / 2;
                const barW = Math.min(20, Math.max(10, slotWidth * 0.28));
                const billedH = Math.max(
                  month.billedPaise > 0 ? 4 : 0,
                  Math.round((month.billedPaise / maxMonthlyPaise) * 124),
                );
                const expH = Math.max(
                  month.expensePaise > 0 ? 4 : 0,
                  Math.round((month.expensePaise / maxMonthlyPaise) * 124),
                );
                const isHovered = hoveredMonthIndex === idx;

                return (
                  <g
                    key={month.monthKey}
                    onMouseEnter={() => setHoveredMonthIndex(idx)}
                    onMouseLeave={() => setHoveredMonthIndex(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={groupX - slotWidth / 2}
                      y={16}
                      width={slotWidth}
                      height={156}
                      rx={6}
                      fill={isHovered ? 'var(--shayona-surface-subtle)' : 'transparent'}
                    />
                    <rect
                      x={groupX - barW - 2}
                      y={152 - billedH}
                      width={barW}
                      height={billedH}
                      rx={4}
                      fill="var(--shayona-accent)"
                      className="shayona-chart-bar"
                    />
                    <rect
                      x={groupX + 2}
                      y={152 - expH}
                      width={barW}
                      height={expH}
                      rx={4}
                      fill="var(--shayona-expense)"
                      className="shayona-chart-bar"
                    />
                    <text
                      x={groupX}
                      y={174}
                      textAnchor="middle"
                      fontSize="10"
                      fill="var(--shayona-text-muted)"
                    >
                      {month.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </Card>
        </div>
      )}
    </section>
  );
}

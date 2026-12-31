/**
 * Local calendar date utilities (avoids UTC midnight drift on Windows IST/local time).
 */

export type DateFilter = 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'THIS_YEAR' | 'CUSTOM';

export interface DateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDateRange(
  filter: DateFilter,
  customRange?: { from: string; to: string },
  referenceDate: Date = new Date(),
): DateRange {
  const now = referenceDate;

  switch (filter) {
    case 'TODAY': {
      const todayStr = formatLocalDate(now);
      return { startDate: todayStr, endDate: todayStr };
    }
    case 'THIS_WEEK': {
      const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(now);
      monday.setDate(now.getDate() + diffToMonday);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return {
        startDate: formatLocalDate(monday),
        endDate: formatLocalDate(sunday),
      };
    }
    case 'THIS_MONTH': {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return {
        startDate: formatLocalDate(firstDay),
        endDate: formatLocalDate(lastDay),
      };
    }
    case 'THIS_YEAR': {
      const firstDay = new Date(now.getFullYear(), 0, 1);
      const lastDay = new Date(now.getFullYear(), 11, 31);
      return {
        startDate: formatLocalDate(firstDay),
        endDate: formatLocalDate(lastDay),
      };
    }
    case 'CUSTOM': {
      const fallback = formatLocalDate(now);
      let from = (customRange?.from ?? '').trim() || fallback;
      let to = (customRange?.to ?? '').trim() || from;
      if (from > to) {
        const tmp = from;
        from = to;
        to = tmp;
      }
      return { startDate: from, endDate: to };
    }
  }
}

export function formatMonthKey(dateStr: string): string {
  // Expects YYYY-MM-DD -> returns YYYY-MM
  const trimmed = dateStr.trim();
  return trimmed.length >= 7 ? trimmed.slice(0, 7) : trimmed;
}

export function formatMonthLabel(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (Number.isNaN(year) || Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return monthKey;
  }
  return new Date(year, monthIdx, 1).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });
}

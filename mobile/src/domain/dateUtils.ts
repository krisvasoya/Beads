export type DateFilterPreset = 'ALL' | 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'THIS_YEAR';

export interface DateRange {
  startDate?: string;
  endDate?: string;
}

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDateRangeForPreset(
  preset: DateFilterPreset,
  referenceDate: Date = new Date(),
): DateRange {
  if (preset === 'ALL') {
    return {};
  }

  switch (preset) {
    case 'TODAY': {
      const today = formatLocalDate(referenceDate);
      return { startDate: today, endDate: today };
    }
    case 'THIS_WEEK': {
      const day = referenceDate.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(referenceDate);
      monday.setDate(referenceDate.getDate() + diffToMonday);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return { startDate: formatLocalDate(monday), endDate: formatLocalDate(sunday) };
    }
    case 'THIS_MONTH': {
      const start = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
      const end = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0);
      return { startDate: formatLocalDate(start), endDate: formatLocalDate(end) };
    }
    case 'THIS_YEAR': {
      const start = new Date(referenceDate.getFullYear(), 0, 1);
      const end = new Date(referenceDate.getFullYear(), 11, 31);
      return { startDate: formatLocalDate(start), endDate: formatLocalDate(end) };
    }
  }
}

export function formatDisplayDate(isoDate: string): string {
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return trimmed;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

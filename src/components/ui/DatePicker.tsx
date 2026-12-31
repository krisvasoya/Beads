import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatLocalDate } from '@/domain/dateUtils';
import { formatInvoiceDate } from '@/domain/invoicePrint';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parseLocalYmd(ymd: string): Date | null {
  const parts = ymd.trim().split('-');
  if (parts.length !== 3) return null;
  const y = parseInt(parts[0] ?? '', 10);
  const m = parseInt(parts[1] ?? '', 10) - 1;
  const d = parseInt(parts[2] ?? '', 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const dt = new Date(y, m, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d) return null;
  return dt;
}

interface CalendarCell {
  ymd: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildCalendarGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const startOffset = firstDay.getDay(); // 0=Sun..6=Sat
  const gridStart = new Date(year, monthIndex, 1 - startOffset);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    cells.push({
      ymd: formatLocalDate(dt),
      day: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex && dt.getFullYear() === year,
    });
  }
  return cells;
}

interface PopupPosition {
  top: number;
  left: number;
}

function computeCalendarPosition(trigger: HTMLElement): PopupPosition {
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;
  const popupWidth = 304;
  const popupHeight = 356;
  const left = Math.max(8, Math.min(rect.left, vw - popupWidth - 8));
  const spaceBelow = vh - rect.bottom - 10;
  const openUpward = spaceBelow < popupHeight && rect.top > spaceBelow;
  const top = openUpward
    ? Math.max(8, rect.top - popupHeight - 6)
    : Math.min(vh - popupHeight - 8, rect.bottom + 6);
  return { top, left };
}

interface DatePickerProps {
  id?: string;
  ariaLabel?: string;
  value: string; // YYYY-MM-DD or ''
  onChange: (value: string) => void;
  placeholder?: string;
  minDate?: string;
  maxDate?: string;
  allowClear?: boolean;
  className?: string;
}

export function DatePicker({
  id,
  ariaLabel,
  value,
  onChange,
  placeholder = 'Select date',
  minDate,
  maxDate,
  allowClear = false,
  className = '',
}: DatePickerProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopupPosition | null>(null);

  const initialDate = parseLocalYmd(value) ?? new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const todayYmd = formatLocalDate(new Date());
  const cells = useMemo(() => buildCalendarGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const reposition = useCallback(() => {
    if (triggerRef.current) {
      setPos(computeCalendarPosition(triggerRef.current));
    }
  }, []);

  const openCalendar = () => {
    const base = parseLocalYmd(value) ?? new Date();
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
    if (triggerRef.current) {
      setPos(computeCalendarPosition(triggerRef.current));
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);

    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, reposition]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const formattedDisplay = value ? formatInvoiceDate(value) : '';

  return (
    <>
      <div className={`relative inline-flex w-full items-center ${className}`}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          aria-label={ariaLabel}
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : openCalendar())}
          className="flex h-[38px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 text-xs font-medium text-[var(--shayona-text)] transition-colors hover:border-[var(--shayona-accent)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)] cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-[var(--shayona-accent-text)]" />
            {formattedDisplay ? (
              <span>{formattedDisplay}</span>
            ) : (
              <span className="text-[var(--shayona-text-muted)]">{placeholder}</span>
            )}
          </span>
        </button>

        {allowClear && value && (
          <button
            type="button"
            aria-label="Clear date"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            className="absolute right-2 rounded p-1 text-[var(--shayona-text-muted)] hover:bg-[var(--shayona-surface-subtle)] hover:text-[var(--shayona-text)]"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label="Calendar date selector"
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: '304px',
              zIndex: 9999,
            }}
            className="shayona-popup-enter overflow-hidden rounded-2xl border border-[var(--shayona-popup-border)] bg-[var(--shayona-popup-bg)] text-[var(--shayona-text)] shadow-[var(--shayona-shadow-elevated)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--shayona-popup-border)] bg-[var(--shayona-popup-header)] px-3.5 py-2.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={goPrevMonth}
                className="rounded-lg p-1.5 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-popup-hover)] hover:text-[var(--shayona-text)] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="text-xs font-bold tracking-wide">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </div>
              <button
                type="button"
                aria-label="Next month"
                onClick={goNextMonth}
                className="rounded-lg p-1.5 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-popup-hover)] hover:text-[var(--shayona-text)] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Weekdays */}
            <div className="grid grid-cols-7 gap-1 px-3 pt-3 pb-1 text-center text-[10px] font-bold uppercase text-[var(--shayona-text-muted)]">
              {WEEKDAYS.map((day) => (
                <div key={day}>{day}</div>
              ))}
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1 px-3 pb-2">
              {cells.map((cell) => {
                const isSelected = cell.ymd === value;
                const isToday = cell.ymd === todayYmd;
                const isDisabled =
                  Boolean(minDate && cell.ymd < minDate) || Boolean(maxDate && cell.ymd > maxDate);

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      onChange(cell.ymd);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-[var(--shayona-accent)] text-white font-bold shadow-xs'
                        : isToday
                          ? 'border border-[var(--shayona-accent)] text-[var(--shayona-accent-text)] font-bold hover:bg-[var(--shayona-popup-hover)]'
                          : cell.inCurrentMonth
                            ? 'text-[var(--shayona-text)] hover:bg-[var(--shayona-popup-hover)]'
                            : 'text-[var(--shayona-popup-muted)] hover:bg-[var(--shayona-popup-hover)]'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-[var(--shayona-popup-border)] bg-[var(--shayona-popup-header)] px-3.5 py-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className="font-semibold text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)] cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange(todayYmd);
                  setOpen(false);
                }}
                className="font-bold text-[var(--shayona-accent-text)] hover:underline cursor-pointer"
              >
                Today
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  onChange: (startDate: string, endDate: string) => void;
  startLabel?: string;
  endLabel?: string;
  allowClear?: boolean;
  className?: string;
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
  startLabel = 'From Date',
  endLabel = 'To Date',
  allowClear = true,
  className = '',
}: DateRangePickerProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopupPosition | null>(null);
  const [selectingEnd, setSelectingEnd] = useState(false);

  const initialDate = parseLocalYmd(startDate) ?? new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const todayYmd = formatLocalDate(new Date());
  const cells = useMemo(() => buildCalendarGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const reposition = useCallback(() => {
    if (triggerRef.current) {
      setPos(computeCalendarPosition(triggerRef.current));
    }
  }, []);

  const openRangeCalendar = () => {
    const base = parseLocalYmd(startDate) ?? new Date();
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
    setSelectingEnd(false);
    if (triggerRef.current) {
      setPos(computeCalendarPosition(triggerRef.current));
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);

    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, reposition]);

  const handleDayClick = (ymd: string) => {
    if (!selectingEnd) {
      if (endDate && ymd > endDate) {
        onChange(ymd, ymd);
      } else {
        onChange(ymd, endDate);
      }
      setSelectingEnd(true);
    } else {
      if (startDate && ymd < startDate) {
        // Auto-swap cleanly so End is never before Start
        onChange(ymd, startDate);
      } else {
        onChange(startDate || ymd, ymd);
      }
      setSelectingEnd(false);
      setOpen(false);
    }
  };

  const displayText = useMemo(() => {
    if (startDate && endDate) {
      return `${formatInvoiceDate(startDate)} — ${formatInvoiceDate(endDate)}`;
    }
    if (startDate) {
      return `From ${formatInvoiceDate(startDate)}`;
    }
    if (endDate) {
      return `Until ${formatInvoiceDate(endDate)}`;
    }
    return `${startLabel} — ${endLabel}`;
  }, [startDate, endDate, startLabel, endLabel]);

  return (
    <>
      <div className={`relative inline-flex items-center ${className}`}>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`${startLabel} - ${endLabel}`}
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : openRangeCalendar())}
          className="flex h-[38px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 text-xs font-medium text-[var(--shayona-text)] transition-colors hover:border-[var(--shayona-accent)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)] cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-[var(--shayona-accent-text)]" />
            <span
              className={
                startDate || endDate
                  ? 'text-[var(--shayona-text)]'
                  : 'text-[var(--shayona-text-muted)]'
              }
            >
              {displayText}
            </span>
          </span>
        </button>

        {allowClear && (startDate || endDate) && (
          <button
            type="button"
            aria-label="Clear date range"
            onClick={(e) => {
              e.stopPropagation();
              onChange('', '');
            }}
            className="absolute right-2 rounded p-1 text-[var(--shayona-text-muted)] hover:bg-[var(--shayona-surface-subtle)] hover:text-[var(--shayona-text)]"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label="Date range calendar"
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: '304px',
              zIndex: 9999,
            }}
            className="shayona-popup-enter overflow-hidden rounded-2xl border border-[var(--shayona-popup-border)] bg-[var(--shayona-popup-bg)] text-[var(--shayona-text)] shadow-[var(--shayona-shadow-elevated)]"
          >
            {/* Active Bound Indicator */}
            <div className="grid grid-cols-2 border-b border-[var(--shayona-popup-border)] bg-[var(--shayona-popup-header)] text-[11px]">
              <button
                type="button"
                onClick={() => setSelectingEnd(false)}
                className={`px-3 py-2 text-left transition-colors cursor-pointer ${
                  !selectingEnd
                    ? 'bg-[var(--shayona-popup-selected)] text-[var(--shayona-popup-selected-text)] font-bold'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                <div className="text-[9px] uppercase opacity-75">{startLabel}</div>
                <div>{startDate ? formatInvoiceDate(startDate) : 'Pick start'}</div>
              </button>
              <button
                type="button"
                onClick={() => setSelectingEnd(true)}
                className={`px-3 py-2 text-left border-l border-[var(--shayona-popup-border)] transition-colors cursor-pointer ${
                  selectingEnd
                    ? 'bg-[var(--shayona-popup-selected)] text-[var(--shayona-popup-selected-text)] font-bold'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                <div className="text-[9px] uppercase opacity-75">{endLabel}</div>
                <div>{endDate ? formatInvoiceDate(endDate) : 'Pick end'}</div>
              </button>
            </div>

            {/* Month Nav */}
            <div className="flex items-center justify-between px-3.5 py-2">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  viewMonth === 0
                    ? (setViewYear((y) => y - 1), setViewMonth(11))
                    : setViewMonth((m) => m - 1)
                }
                className="rounded-lg p-1.5 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-popup-hover)] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="text-xs font-bold">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </div>
              <button
                type="button"
                aria-label="Next month"
                onClick={() =>
                  viewMonth === 11
                    ? (setViewYear((y) => y + 1), setViewMonth(0))
                    : setViewMonth((m) => m + 1)
                }
                className="rounded-lg p-1.5 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-popup-hover)] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Weekdays */}
            <div className="grid grid-cols-7 gap-1 px-3 pb-1 text-center text-[10px] font-bold uppercase text-[var(--shayona-text-muted)]">
              {WEEKDAYS.map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            {/* Days */}
            <div className="grid grid-cols-7 gap-1 px-3 pb-2">
              {cells.map((cell) => {
                const isStart = cell.ymd === startDate;
                const isEnd = cell.ymd === endDate;
                const inRange =
                  Boolean(startDate && endDate) && cell.ymd > startDate && cell.ymd < endDate;
                const isToday = cell.ymd === todayYmd;

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    onClick={() => handleDayClick(cell.ymd)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      isStart || isEnd
                        ? 'bg-[var(--shayona-accent)] text-white font-bold shadow-xs'
                        : inRange
                          ? 'bg-[var(--shayona-range-bg)] text-[var(--shayona-popup-selected-text)] font-semibold'
                          : isToday
                            ? 'border border-[var(--shayona-accent)] text-[var(--shayona-accent-text)] font-bold hover:bg-[var(--shayona-popup-hover)]'
                            : cell.inCurrentMonth
                              ? 'text-[var(--shayona-text)] hover:bg-[var(--shayona-popup-hover)]'
                              : 'text-[var(--shayona-popup-muted)] hover:bg-[var(--shayona-popup-hover)]'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--shayona-popup-border)] bg-[var(--shayona-popup-header)] px-3.5 py-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  onChange('', '');
                  setOpen(false);
                }}
                className="font-semibold text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)] cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange(todayYmd, todayYmd);
                  setOpen(false);
                }}
                className="font-bold text-[var(--shayona-accent-text)] hover:underline cursor-pointer"
              >
                Today
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

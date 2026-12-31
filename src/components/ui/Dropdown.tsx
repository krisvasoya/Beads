import {
  KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
}

interface DropdownProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  menuMinWidth?: number;
}

interface PopupCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function Dropdown({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = 'Select...',
  searchable = false,
  searchPlaceholder = 'Search options...',
  disabled = false,
  size = 'md',
  className = '',
  menuMinWidth,
}: DropdownProps) {
  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [coords, setCoords] = useState<PopupCoords | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.description ?? '').toLowerCase().includes(q),
    );
  }, [options, search]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const gap = 6;
    const desiredWidth = Math.max(rect.width, menuMinWidth ?? rect.width);
    const width = Math.min(desiredWidth, vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const estimatedHeight = Math.min(280, options.length * 38 + (searchable ? 52 : 16));

    const openUpward = spaceBelow < Math.min(210, estimatedHeight) && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(140, Math.min(280, availableSpace));
    const actualHeight = Math.min(estimatedHeight, maxHeight);
    const top = openUpward ? Math.max(8, rect.top - actualHeight - gap) : rect.bottom + gap;

    setCoords({
      top,
      left,
      width,
      maxHeight,
      placement: openUpward ? 'top' : 'bottom',
    });
  }, [menuMinWidth, options.length, searchable]);

  const closeMenu = useCallback(() => {
    setOpen(false);
    setSearch('');
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    updatePosition();
    const selectedIndex = options.findIndex((o) => o.value === value);
    setHighlightedIdx(selectedIndex >= 0 ? selectedIndex : 0);
    setSearch('');
    setOpen(true);
  }, [disabled, options, updatePosition, value]);

  useEffect(() => {
    if (!open) return;

    updatePosition();
    if (searchable) {
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }

    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) {
        return;
      }
      closeMenu();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
        triggerRef.current?.focus();
      }
    };

    const onReposition = () => updatePosition();

    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);

    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, searchable, updatePosition, closeMenu]);

  const handleSelect = (val: string) => {
    onChange(val);
    closeMenu();
    triggerRef.current?.focus();
  };

  const handleKeyNav = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((idx) =>
        filteredOptions.length === 0 ? 0 : (idx + 1) % filteredOptions.length,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((idx) =>
        filteredOptions.length === 0
          ? 0
          : (idx - 1 + filteredOptions.length) % filteredOptions.length,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const targetOpt = filteredOptions[highlightedIdx] ?? filteredOptions[0];
      if (targetOpt) {
        handleSelect(targetOpt.value);
      }
    } else if (e.key === 'Tab') {
      closeMenu();
    }
  };

  const heightClass = size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-[38px] px-3 text-xs';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={handleKeyNav}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-input)] text-left font-medium text-[var(--shayona-text)] transition-colors hover:border-[var(--shayona-accent)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)] disabled:opacity-50 cursor-pointer ${heightClass} ${className}`}
      >
        <span className="truncate">
          {selectedOption ? (
            selectedOption.label
          ) : (
            <span className="text-[var(--shayona-text-muted)]">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[var(--shayona-text-secondary)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            id={listboxId}
            role="listbox"
            data-placement={coords.placement}
            onKeyDown={handleKeyNav}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              zIndex: 9999,
            }}
            className="shayona-popup-enter overflow-hidden rounded-xl border border-[var(--shayona-popup-border)] bg-[var(--shayona-popup-bg)] text-[var(--shayona-text)] shadow-[var(--shayona-shadow-elevated)]"
          >
            {searchable && (
              <div className="border-b border-[var(--shayona-popup-border)] bg-[var(--shayona-popup-header)] p-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--shayona-text-muted)]" />
                  <input
                    ref={searchInputRef}
                    data-shortcut-ignore="true"
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setHighlightedIdx(0);
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-lg border border-[var(--shayona-popup-border)] bg-[var(--shayona-input)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--shayona-text)] focus:outline-none focus:ring-1 focus:ring-[var(--shayona-accent)]"
                  />
                </div>
              </div>
            )}

            <div
              style={{ maxHeight: `${coords.maxHeight - (searchable ? 48 : 8)}px` }}
              className="overflow-y-auto p-1.5 space-y-0.5"
            >
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-3 text-center text-xs text-[var(--shayona-text-muted)]">
                  No matching options
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIdx;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedIdx(idx)}
                      onClick={() => handleSelect(opt.value)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--shayona-popup-selected)] text-[var(--shayona-popup-selected-text)] font-semibold'
                          : isHighlighted
                            ? 'bg-[var(--shayona-popup-hover)] text-[var(--shayona-text)]'
                            : 'text-[var(--shayona-text)] hover:bg-[var(--shayona-popup-hover)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate">{opt.label}</div>
                        {opt.description && (
                          <div className="truncate text-[10px] text-[var(--shayona-text-muted)]">
                            {opt.description}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {opt.badge && (
                          <span className="text-[10px] font-semibold opacity-80">{opt.badge}</span>
                        )}
                        {isSelected && <Check className="h-3.5 w-3.5" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

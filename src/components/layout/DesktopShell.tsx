import { ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Database,
  FileText,
  Globe,
  HardDrive,
  LayoutDashboard,
  Lock,
  Monitor,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ReceiptText,
  Search,
  Settings,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ShayonaBrandMark } from '@/components/layout/ShayonaBrandMark';
import { Button } from '@/components/ui/Button';
import { formatCurrency } from '@/domain/currency';
import { useLanguage } from '@/localization';
import { dbService } from '@/services/db.service';
import { ActiveRoute, useWorkspaceStore } from '@/store/workspaceStore';
import { useThemeStore } from '@/theme/themeStore';
import { ShopProfile } from '@/types/billing';

interface DesktopShellProps {
  profile: ShopProfile | null;
  appLockEnabled: boolean;
  children: ReactNode;
}

export function DesktopShell({ profile, appLockEnabled, children }: DesktopShellProps) {
  const { t, language, setLanguage } = useLanguage();
  const { themeMode, setThemeMode } = useThemeStore();
  const activeRoute = useWorkspaceStore((s) => s.activeRoute);
  const setActiveRoute = useWorkspaceStore((s) => s.setActiveRoute);
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const activeOperator = useWorkspaceStore((s) => s.activeOperator);
  const setLockState = useWorkspaceStore((s) => s.setLockState);
  const openInvoiceDetail = useWorkspaceStore((s) => s.openInvoiceDetail);
  const openCustomerDetail = useWorkspaceStore((s) => s.openCustomerDetail);
  const openBuyerDetail = useWorkspaceStore((s) => s.openBuyerDetail);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const searchMenuRef = useRef<HTMLDivElement>(null);
  const [searchCoords, setSearchCoords] = useState({ top: 0, left: 0, width: 320 });

  const trimmedQuery = globalSearch.trim();
  const showSearchResults = searchFocused && trimmedQuery.length >= 1;

  const { data: searchResults } = useQuery({
    queryKey: ['global-search', activeUserId, trimmedQuery],
    enabled: trimmedQuery.length >= 1,
    queryFn: async () => {
      const [invoices, customers, buyers] = await Promise.all([
        dbService.listInvoices(activeUserId, { searchQuery: trimmedQuery }),
        dbService.listCustomers(activeUserId, trimmedQuery),
        dbService.listBuyers(activeUserId, trimmedQuery),
      ]);
      return {
        invoices: invoices.slice(0, 4),
        customers: customers.slice(0, 4),
        buyers: buyers.slice(0, 4),
      };
    },
  });

  useEffect(() => {
    if (!showSearchResults) return;
    const syncPosition = () => {
      const rect = searchWrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      setSearchCoords({
        top: rect.bottom + 8,
        left: Math.min(rect.left, window.innerWidth - Math.max(rect.width, 340) - 16),
        width: Math.max(rect.width, 340),
      });
    };
    syncPosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !searchWrapRef.current?.contains(target) &&
        !searchMenuRef.current?.contains(target)
      ) {
        setSearchFocused(false);
      }
    };
    window.addEventListener('resize', syncPosition);
    document.addEventListener('mousedown', handleOutside);
    return () => {
      window.removeEventListener('resize', syncPosition);
      document.removeEventListener('mousedown', handleOutside);
    };
  }, [showSearchResults]);

  const navItems: { id: ActiveRoute; label: string; icon: typeof ReceiptText }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'billing', label: t.nav.counterBilling, icon: ReceiptText },
    { id: 'invoices', label: t.nav.invoices, icon: FileText },
    { id: 'customers', label: t.nav.customers, icon: Users },
    { id: 'buyers', label: t.nav.buyers, icon: Building2 },
    { id: 'products', label: t.nav.products, icon: Package },
    { id: 'expenses', label: t.nav.expenses, icon: Wallet },
    { id: 'backups', label: t.nav.backups, icon: HardDrive },
    { id: 'settings', label: t.nav.shopSettings, icon: Settings },
  ];

  const activeTitle = navItems.find((n) => n.id === activeRoute)?.label ?? t.nav.dashboard;

  const hasAnySearchMatch =
    Boolean(searchResults?.invoices.length) ||
    Boolean(searchResults?.customers.length) ||
    Boolean(searchResults?.buyers.length);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--shayona-bg)] text-[var(--shayona-text)]">
      {/* Persistent Left Sidebar */}
      <aside
        className={`flex shrink-0 flex-col border-r border-[var(--shayona-border)] bg-[var(--shayona-surface-chrome)] transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        {/* Brand Header */}
        {sidebarCollapsed ? (
          <div className="flex flex-col items-center gap-2.5 border-b border-[var(--shayona-border)] px-2 py-3.5">
            <ShayonaBrandMark size="md" />
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="flex h-8 w-10 items-center justify-center rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text-secondary)] hover:border-[var(--shayona-accent)]/50 hover:bg-[var(--shayona-surface-elevated)] hover:text-[var(--shayona-text)] transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="border-b border-[var(--shayona-border)] px-4 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <ShayonaBrandMark size="md" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-extrabold tracking-tight text-[var(--shayona-text)]">
                    {profile?.shopName || 'Shayona Enterprise'}
                  </div>
                  <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-[var(--shayona-text-muted)]">
                    Counter & Ledger
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text-secondary)] hover:border-[var(--shayona-accent)]/50 hover:bg-[var(--shayona-surface-elevated)] hover:text-[var(--shayona-text)] transition-colors cursor-pointer"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>

            <div className="inline-flex w-full items-center gap-1.5 rounded-xl border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] px-2.5 py-1 text-[10px] font-semibold text-[var(--shayona-jama)]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--shayona-jama)]" />
              <span className="truncate">{t.nav.localMode}</span>
            </div>
          </div>
        )}

        {/* Navigation Links */}
        <nav
          className={`flex-1 overflow-y-auto ${
            sidebarCollapsed ? 'space-y-1.5 px-2.5 py-3' : 'space-y-1 p-3'
          }`}
          aria-label="Primary navigation"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            if (sidebarCollapsed) {
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  onClick={() => setActiveRoute(item.id)}
                  className={`mx-auto flex h-10 w-10 items-center justify-center rounded-xl transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[var(--shayona-accent)] text-white shadow-sm ring-2 ring-[var(--shayona-accent-soft)]'
                      : 'text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-elevated)] hover:text-[var(--shayona-text)]'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                </button>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveRoute(item.id)}
                className={`group relative flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-all cursor-pointer ${
                  isActive
                    ? 'border border-[var(--shayona-accent)]/25 bg-[var(--shayona-accent-soft)] text-[var(--shayona-accent)] font-semibold'
                    : 'border border-transparent text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-elevated)] hover:text-[var(--shayona-text)]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-1 top-2 bottom-2 w-[3px] rounded-full bg-[var(--shayona-accent)]"
                  />
                )}
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    isActive
                      ? 'bg-[var(--shayona-accent)] text-white shadow-xs'
                      : 'bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text-secondary)] group-hover:bg-[var(--shayona-surface)] group-hover:text-[var(--shayona-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Shop Identity Card */}
        <div className="border-t border-[var(--shayona-border)] p-3">
          {!sidebarCollapsed ? (
            <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-[var(--shayona-text)]">
                  {profile?.name || 'Shop Counter'}
                </span>
                <span className="rounded-md bg-[var(--shayona-jama-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--shayona-jama)]">
                  SQLite
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[var(--shayona-text-muted)]">
                {profile?.phone || 'Offline Desktop PC'}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setActiveRoute('backups')}
              title={t.nav.localMode}
              aria-label={t.nav.localMode}
              className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)] hover:opacity-90 cursor-pointer"
            >
              <Database className="h-4 w-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-15 shrink-0 items-center justify-between gap-4 border-b border-[var(--shayona-border)] bg-[var(--shayona-surface-chrome)] px-5">
          <div className="flex shrink-0 items-center gap-3">
            <div className="whitespace-nowrap text-base font-bold tracking-tight text-[var(--shayona-text)]">
              {activeTitle}
            </div>
          </div>

          {/* Global Search Input */}
          <div ref={searchWrapRef} className="relative hidden md:block w-72 lg:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--shayona-text-muted)]" />
            <input
              type="text"
              value={globalSearch}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                setSearchFocused(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchFocused(false);
                }
              }}
              placeholder="Search invoice #, customer, buyer..."
              aria-label="Global search"
              className="w-full rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-input)] py-1.5 pl-9 pr-8 text-xs text-[var(--shayona-text)] placeholder:text-[var(--shayona-text-muted)]"
            />
            {globalSearch && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setGlobalSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--shayona-text-muted)] hover:text-[var(--shayona-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {/* Local DB Health Link */}
            <button
              type="button"
              onClick={() => setActiveRoute('backups')}
              title={t.nav.localMode}
              className="hidden xl:inline-flex items-center gap-1.5 rounded-xl border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--shayona-jama)] hover:opacity-90 cursor-pointer"
            >
              <Database className="h-3 w-3" />
              <span>Local DB</span>
            </button>

            {/* Quick New Bill */}
            {activeRoute !== 'billing' && (
              <Button
                variant="primary"
                size="sm"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => setActiveRoute('billing')}
              >
                {t.dashboard.quickNewBill}
              </Button>
            )}

            {/* Language Switcher */}
            <div className="flex items-center rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-0.5 text-xs">
              <Globe className="mx-1.5 h-3.5 w-3.5 text-[var(--shayona-text-secondary)]" />
              <button
                type="button"
                onClick={() => void setLanguage('en')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  language === 'en'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => void setLanguage('gu')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  language === 'gu'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)]'
                }`}
              >
                ગુજરાતી
              </button>
            </div>

            {/* Theme Switcher */}
            <div className="flex items-center rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-0.5 text-xs">
              <button
                type="button"
                title={t.settings.themeLight}
                aria-label={t.settings.themeLight}
                onClick={() => void setThemeMode('light')}
                className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
                  themeMode === 'light'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={t.settings.themeDark}
                aria-label={t.settings.themeDark}
                onClick={() => void setThemeMode('dark')}
                className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
                  themeMode === 'dark'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={t.settings.themeSystem}
                aria-label={t.settings.themeSystem}
                onClick={() => void setThemeMode('system')}
                className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
                  themeMode === 'system'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
              </button>
            </div>

            {appLockEnabled && (
              <Button
                variant="outline"
                size="sm"
                icon={<Lock className="h-3.5 w-3.5" />}
                onClick={() => setLockState(true)}
              >
                {activeOperator ? `${activeOperator.displayName} · ` : ''}
                {t.nav.lockApp}
              </Button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto p-6">
          <div key={activeRoute} className="shayona-page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Global Search Portal Popover */}
      {showSearchResults &&
        createPortal(
          <div
            ref={searchMenuRef}
            style={{
              position: 'fixed',
              top: `${searchCoords.top}px`,
              left: `${searchCoords.left}px`,
              width: `${searchCoords.width}px`,
              zIndex: 9999,
            }}
            className="shayona-popup-enter overflow-hidden rounded-xl border border-[var(--shayona-popup-border)] bg-[var(--shayona-popup-bg)] p-2 shadow-[var(--shayona-shadow-popup)]"
          >
            {!hasAnySearchMatch ? (
              <div className="px-3 py-4 text-center text-xs text-[var(--shayona-text-muted)]">
                No matching invoices, customers or buyers
              </div>
            ) : (
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {searchResults && searchResults.invoices.length > 0 && (
                  <div>
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--shayona-text-muted)]">
                      {t.nav.invoices}
                    </div>
                    {searchResults.invoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => {
                          openInvoiceDetail(inv.id);
                          setSearchFocused(false);
                          setGlobalSearch('');
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--shayona-popup-hover)]"
                      >
                        <div className="min-w-0">
                          <span className="font-bold">#{inv.invoiceNumber}</span>
                          <span className="ml-2 text-[var(--shayona-text-secondary)]">
                            {inv.partyName}
                          </span>
                        </div>
                        <span className="ml-2 shrink-0 font-semibold tabular-nums text-[var(--shayona-accent)]">
                          {formatCurrency(inv.totalAmount)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults && searchResults.customers.length > 0 && (
                  <div>
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--shayona-text-muted)]">
                      {t.nav.customers}
                    </div>
                    {searchResults.customers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          openCustomerDetail(c.id);
                          setSearchFocused(false);
                          setGlobalSearch('');
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--shayona-popup-hover)]"
                      >
                        <span className="truncate font-semibold">{c.name}</span>
                        <span className="ml-2 shrink-0 text-[var(--shayona-text-secondary)]">
                          {c.phone || 'Customer'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults && searchResults.buyers.length > 0 && (
                  <div>
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--shayona-text-muted)]">
                      {t.nav.buyers}
                    </div>
                    {searchResults.buyers.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          openBuyerDetail(b.id);
                          setSearchFocused(false);
                          setGlobalSearch('');
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--shayona-popup-hover)]"
                      >
                        <span className="truncate font-semibold">{b.name}</span>
                        <span className="ml-2 shrink-0 text-[var(--shayona-text-secondary)]">
                          {b.phone || 'Buyer'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

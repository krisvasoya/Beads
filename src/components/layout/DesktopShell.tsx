import { ReactNode } from 'react';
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
  ReceiptText,
  Settings,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
import logoHorizontal from '@/assets/logo-horizontal.png';
import { useLanguage } from '@/localization';
import { useThemeStore } from '@/theme/themeStore';
import { ActiveRoute, useWorkspaceStore } from '@/store/workspaceStore';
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
  const activeOperator = useWorkspaceStore((s) => s.activeOperator);
  const setLockState = useWorkspaceStore((s) => s.setLockState);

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

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--shayona-bg)] text-[var(--shayona-text)]">
      {/* Persistent Left Sidebar */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-[var(--shayona-border)] bg-[var(--shayona-surface)]">
        <div className="border-b border-[var(--shayona-border)] px-4 py-4">
          <img
            src={logoHorizontal}
            alt="Shayona Enterprise"
            className="h-9 w-auto object-contain"
          />
          <div className="mt-2 truncate text-sm font-bold">
            {profile?.shopName || 'Shayona Enterprise'}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-[var(--shayona-jama)]">
            <Database className="h-3 w-3" />
            <span>{t.nav.localMode}</span>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveRoute(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[var(--shayona-accent-soft)] text-[var(--shayona-accent)] font-semibold'
                    : 'text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-subtle)] hover:text-[var(--shayona-text)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[var(--shayona-border)] px-4 py-3 text-[11px] text-[var(--shayona-text-muted)]">
          Shayona Desktop · Local-First
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-6">
          <div className="text-base font-bold tracking-tight">{activeTitle}</div>

          <div className="flex items-center gap-3">
            {/* Language Switcher */}
            <div className="flex items-center rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-0.5 text-xs">
              <Globe className="mx-1.5 h-3.5 w-3.5 text-[var(--shayona-text-secondary)]" />
              <button
                type="button"
                onClick={() => void setLanguage('en')}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  language === 'en'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => void setLanguage('gu')}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  language === 'gu'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                ગુજરાતી
              </button>
            </div>

            {/* Theme Switcher */}
            <div className="flex items-center rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-0.5 text-xs">
              <button
                type="button"
                title={t.settings.themeLight}
                aria-label={t.settings.themeLight}
                onClick={() => void setThemeMode('light')}
                className={`rounded-md p-1.5 ${
                  themeMode === 'light'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={t.settings.themeDark}
                aria-label={t.settings.themeDark}
                onClick={() => void setThemeMode('dark')}
                className={`rounded-md p-1.5 ${
                  themeMode === 'dark'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={t.settings.themeSystem}
                aria-label={t.settings.themeSystem}
                onClick={() => void setThemeMode('system')}
                className={`rounded-md p-1.5 ${
                  themeMode === 'system'
                    ? 'bg-[var(--shayona-surface)] text-[var(--shayona-text)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
              </button>
            </div>

            {appLockEnabled && (
              <button
                type="button"
                onClick={() => setLockState(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] px-2.5 py-1.5 text-xs font-semibold hover:opacity-90"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>
                  {activeOperator ? `${activeOperator.displayName} · ` : ''}
                  {t.nav.lockApp}
                </span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}

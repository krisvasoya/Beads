import { useCallback, useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DesktopShell } from '@/components/layout/DesktopShell';
import { PrintableInvoiceSheet } from '@/components/invoices/PrintableInvoiceSheet';
import { AppLockOverlay } from '@/components/security/AppLockOverlay';
import { BackupsPage } from '@/features/backups/BackupsPage';
import { CounterBillingPage } from '@/features/billing/CounterBillingPage';
import { BuyersPage } from '@/features/buyers/BuyersPage';
import { CustomersPage } from '@/features/customers/CustomersPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ExpensesPage } from '@/features/expenses/ExpensesPage';
import { InvoicesPage } from '@/features/invoices/InvoicesPage';
import { ProductsPage } from '@/features/products/ProductsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { useIdleLockMinutes, useLocalAuthStatus, useShopProfile } from '@/features/billing/hooks';
import { useLanguageStore } from '@/localization';
import { isTauriRuntime } from '@/services/runtime';
import { useThemeStore } from '@/theme/themeStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { InvoiceDetailRecord } from '@/types/billing';

function ShayonaWorkspace({ queryClient }: { queryClient: QueryClient }) {
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const activeRoute = useWorkspaceStore((s) => s.activeRoute);
  const isLocked = useWorkspaceStore((s) => s.isLocked);
  const activeOperator = useWorkspaceStore((s) => s.activeOperator);
  const setLockState = useWorkspaceStore((s) => s.setLockState);

  const { data: profile = null } = useShopProfile(activeUserId);
  const { data: authStatus } = useLocalAuthStatus();
  const { data: idleLockMinutes = 10 } = useIdleLockMinutes();
  const [printJob, setPrintJob] = useState<{ invoice: InvoiceDetailRecord; nonce: number } | null>(
    null,
  );

  const appLockEnabled = Boolean(authStatus?.appLockEnabled);
  const showLockScreen = appLockEnabled && (isLocked || !activeOperator);

  useEffect(() => {
    void useLanguageStore.getState().initializeLanguage();
    void useThemeStore.getState().initializeTheme();
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlistenFn: (() => void) | null = null;
    void listen('shayona-sync-updated', () => {
      void queryClient.invalidateQueries();
    }).then((fn) => {
      if (active) {
        unlistenFn = fn;
      } else {
        fn();
      }
    });
    return () => {
      active = false;
      if (unlistenFn) unlistenFn();
    };
  }, [queryClient]);

  useEffect(() => {
    if (!appLockEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setLockState(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appLockEnabled, setLockState]);

  useEffect(() => {
    if (!appLockEnabled || showLockScreen || idleLockMinutes <= 0) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeoutMs = idleLockMinutes * 60 * 1000;

    const resetIdleTimer = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setLockState(true);
      }, timeoutMs);
    };

    resetIdleTimer();
    window.addEventListener('mousemove', resetIdleTimer, { passive: true });
    window.addEventListener('keydown', resetIdleTimer);
    window.addEventListener('mousedown', resetIdleTimer);
    window.addEventListener('touchstart', resetIdleTimer, { passive: true });

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('mousemove', resetIdleTimer);
      window.removeEventListener('keydown', resetIdleTimer);
      window.removeEventListener('mousedown', resetIdleTimer);
      window.removeEventListener('touchstart', resetIdleTimer);
    };
  }, [appLockEnabled, showLockScreen, idleLockMinutes, setLockState]);

  useEffect(() => {
    if (!printJob) return;
    const frameId = requestAnimationFrame(() => {
      window.print();
    });
    return () => cancelAnimationFrame(frameId);
  }, [printJob]);

  const handlePrintInvoice = useCallback((invoice: InvoiceDetailRecord) => {
    setPrintJob((prev) => ({ invoice, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  return (
    <>
      <div id="app-shell-root">
        <DesktopShell profile={profile} appLockEnabled={appLockEnabled}>
          {activeRoute === 'dashboard' && <DashboardPage />}
          {activeRoute === 'billing' && (
            <CounterBillingPage onPrintInvoice={handlePrintInvoice} profile={profile} />
          )}
          {activeRoute === 'invoices' && (
            <InvoicesPage onPrintInvoice={handlePrintInvoice} profile={profile} />
          )}
          {activeRoute === 'customers' && <CustomersPage />}
          {activeRoute === 'buyers' && <BuyersPage />}
          {activeRoute === 'products' && <ProductsPage />}
          {activeRoute === 'expenses' && <ExpensesPage />}
          {activeRoute === 'backups' && <BackupsPage />}
          {activeRoute === 'settings' && <SettingsPage />}
        </DesktopShell>
      </div>

      {showLockScreen && authStatus && (
        <AppLockOverlay
          shopName={profile?.shopName || 'Shayona Enterprise'}
          operators={authStatus.operators}
        />
      )}

      {/* Dedicated A4 print-only container (hidden on screen, sole root in @media print) */}
      <div id="shayona-print-root" aria-hidden="true">
        {printJob && <PrintableInvoiceSheet invoice={printJob.invoice} profile={profile} />}
      </div>
    </>
  );
}

export function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 30,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ShayonaWorkspace queryClient={queryClient} />
    </QueryClientProvider>
  );
}

export default App;

import { useCallback, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DesktopShell } from '@/components/layout/DesktopShell';
import { PrintableInvoiceSheet } from '@/components/invoices/PrintableInvoiceSheet';
import { CounterBillingPage } from '@/features/billing/CounterBillingPage';
import { CustomersPage } from '@/features/customers/CustomersPage';
import { ProductsPage } from '@/features/products/ProductsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { useShopProfile } from '@/features/billing/hooks';
import { useLanguageStore } from '@/localization';
import { useThemeStore } from '@/theme/themeStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { InvoiceDetailRecord } from '@/types/billing';

function ShayonaWorkspace() {
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const activeRoute = useWorkspaceStore((s) => s.activeRoute);
  const { data: profile = null } = useShopProfile(activeUserId);
  const [printInvoice, setPrintInvoice] = useState<InvoiceDetailRecord | null>(null);

  useEffect(() => {
    void useLanguageStore.getState().initializeLanguage();
    void useThemeStore.getState().initializeTheme();
  }, []);

  const handlePrintInvoice = useCallback((invoice: InvoiceDetailRecord) => {
    setPrintInvoice(invoice);
    requestAnimationFrame(() => {
      window.print();
    });
  }, []);

  return (
    <>
      <div id="app-shell-root">
        <DesktopShell profile={profile}>
          {activeRoute === 'billing' && (
            <CounterBillingPage onPrintInvoice={handlePrintInvoice} profile={profile} />
          )}
          {activeRoute === 'customers' && <CustomersPage />}
          {activeRoute === 'products' && <ProductsPage />}
          {activeRoute === 'settings' && <SettingsPage />}
        </DesktopShell>
      </div>

      {/* Dedicated A4 print-only container (hidden on screen, sole root in @media print) */}
      <div id="shayona-print-root" aria-hidden="true">
        {printInvoice && <PrintableInvoiceSheet invoice={printInvoice} profile={profile} />}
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
      <ShayonaWorkspace />
    </QueryClientProvider>
  );
}

export default App;

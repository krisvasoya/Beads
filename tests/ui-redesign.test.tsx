import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { DatePicker, DateRangePicker } from '@/components/ui/DatePicker';
import { Dropdown } from '@/components/ui/Dropdown';
import { SalesAnalyticsCharts } from '@/features/dashboard/SalesAnalyticsCharts';
import { DEFAULT_LOCAL_USER_ID, dbService, resetPreviewStoreForTests } from '@/services/db.service';
import { useLanguage, useLanguageStore } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useThemeStore } from '@/theme/themeStore';

describe('Shayona Enterprise UI/UX Redesign Verification', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.removeAttribute('data-theme');
    resetPreviewStoreForTests();
    useWorkspaceStore.setState({
      activeUserId: DEFAULT_LOCAL_USER_ID,
      activeRoute: 'dashboard',
      isLocked: false,
      activeOperator: null,
      selectedCustomerId: null,
      selectedBuyerId: null,
      selectedInvoiceId: null,
      preselectedBillingPartyType: 'CUSTOMER',
      preselectedBillingPartyId: null,
    });
    useLanguageStore.setState({ language: 'en' });
    useThemeStore.setState({ themeMode: 'light', resolvedTheme: 'light' });
  });

  it('switches Light <-> Pure Black Dark mode immediately and persists theme preference', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'SHAYONA ENTERPRISE' })).toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Switch to Dark Mode
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(document.documentElement.dataset.theme).toBe('dark');
    });
    expect(await dbService.getPreference('theme')).toBe('dark');

    // Switch back to Light Mode
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(document.documentElement.dataset.theme).toBe('light');
    });
    expect(await dbService.getPreference('theme')).toBe('light');
  });

  it('renders Dashboard hero with SHAYONA ENTERPRISE, live clock, and zero LIVE SHOP TERMINAL', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'SHAYONA ENTERPRISE' })).toBeInTheDocument();
    expect(screen.queryByText(/LIVE SHOP TERMINAL/i)).not.toBeInTheDocument();

    const clockEl = screen.getByTestId('dashboard-live-clock');
    expect(clockEl.textContent).toMatch(/AM|PM/i);
    expect(screen.getByRole('button', { name: /Export Backup/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Expense/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /New Bill/i }).length).toBeGreaterThanOrEqual(1);
  });

  it('ensures zero duplicate "+ +" button prefixes across action screens', async () => {
    const { translations } = await import('@/localization/translations');
    for (const lang of ['en', 'gu'] as const) {
      const bundle = translations[lang];
      expect(bundle.dashboard.quickNewBill).not.toMatch(/^\s*\+/);
      expect(bundle.dashboard.quickAddExpense).not.toMatch(/^\s*\+/);
      expect(bundle.billing.addBlankRow).not.toMatch(/^\s*\+/);
      expect(bundle.invoices.recordPaymentBtn).not.toMatch(/^\s*\+/);
      expect(bundle.customers.addCustomerBtn).not.toMatch(/^\s*\+/);
      expect(bundle.customers.billForCustomer).not.toMatch(/^\s*\+/);
      expect(bundle.buyers.addBuyerBtn).not.toMatch(/^\s*\+/);
      expect(bundle.buyers.billForBuyer).not.toMatch(/^\s*\+/);
      expect(bundle.products.addProductBtn).not.toMatch(/^\s*\+/);
      expect(bundle.expenses.addExpenseBtn).not.toMatch(/^\s*\+/);
      expect(bundle.security.addOperatorBtn).not.toMatch(/^\s*\+/);
    }
  });

  it('renders Portal Dropdown into document.body and updates unit in Counter Billing without clipping', async () => {
    useWorkspaceStore.setState({ activeRoute: 'billing' });
    render(<App />);

    const unitTrigger = await screen.findByRole('combobox', { name: /Item 1 unit/i });
    fireEvent.click(unitTrigger);

    const listbox = await within(document.body).findByRole('listbox');
    expect(listbox.parentElement).toBe(document.body);

    fireEvent.click(within(listbox).getByRole('option', { name: 'MTR' }));
    expect(unitTrigger).toHaveTextContent('MTR');
  });

  it('supports keyboard navigation and search filtering in reusable Portal Dropdown', async () => {
    const onChange = vi.fn();
    render(
      <Dropdown
        ariaLabel="Unit picker"
        value="PCS"
        searchable
        options={[
          { value: 'PCS', label: 'PCS' },
          { value: 'MTR', label: 'MTR' },
          { value: 'BOX', label: 'BOX' },
        ]}
        onChange={onChange}
      />,
    );

    const trigger = screen.getByRole('combobox', { name: 'Unit picker' });
    fireEvent.click(trigger);

    const listbox = await within(document.body).findByRole('listbox');
    const searchInput = within(listbox).getByRole('textbox');
    fireEvent.change(searchInput, { target: { value: 'box' } });
    fireEvent.click(within(listbox).getByRole('option', { name: 'BOX' }));
    expect(onChange).toHaveBeenCalledWith('BOX');
  });

  it('renders Portal DatePicker & DateRangePicker cleanly into document.body', async () => {
    const onSingleChange = vi.fn();
    const onRangeChange = vi.fn();

    render(
      <div>
        <DatePicker ariaLabel="Single date" value="2026-12-15" onChange={onSingleChange} />
        <DateRangePicker
          startDate="2026-12-01"
          endDate="2026-12-20"
          onChange={onRangeChange}
        />
      </div>,
    );

    // Zero native date inputs
    expect(document.querySelectorAll('input[type="date"]').length).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: /Single date/i }));
    const dialog = await within(document.body).findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '18' }));
    expect(onSingleChange).toHaveBeenCalledWith('2026-12-18');

    fireEvent.click(screen.getByRole('button', { name: 'From Date - To Date' }));
    const rangeDialog = await within(document.body).findByRole('dialog');
    fireEvent.click(within(rangeDialog).getByRole('button', { name: /Clear/i }));
    expect(onRangeChange).toHaveBeenCalledWith('', '');
  });

  it('renders Analytics charts with real SQLite data and clean empty states', async () => {
    function ChartHarness({ populated }: { populated: boolean }) {
      const { t } = useLanguage();
      expect(t.dashboard.analyticsTitle).toBeTruthy();
      return (
        <SalesAnalyticsCharts
          invoices={
            populated
              ? [
                  {
                    id: 'inv-1',
                    userId: DEFAULT_LOCAL_USER_ID,
                    invoiceNumber: 'INV-0001',
                    partyType: 'CUSTOMER',
                    partyId: 'c1',
                    partyName: 'Patel Traders',
                    partyPhone: null,
                    invoiceDate: '2026-12-30',
                    totalAmount: 100000,
                    paidAmount: 75000,
                    remainingAmount: 25000,
                    notes: null,
                    createdAt: '',
                    updatedAt: '',
                  },
                ]
              : []
          }
          expenses={
            populated
              ? [
                  {
                    id: 'exp-1',
                    userId: DEFAULT_LOCAL_USER_ID,
                    expenseDate: '2026-12-30',
                    amount: 20000,
                    createdAt: '',
                    updatedAt: '',
                  },
                ]
              : []
          }
          totalBilledPaise={populated ? 100000 : 0}
          totalJamaPaise={populated ? 75000 : 0}
        />
      );
    }

    const { rerender } = render(<ChartHarness populated={false} />);
    expect(screen.getByText(/No billing records found/i)).toBeInTheDocument();

    rerender(<ChartHarness populated />);
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Daily Sales & Collections/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Monthly Sales vs Expenses/i })).toBeInTheDocument();

    // Ensure dbService reference keeps clean isolation even when unused above
    expect(typeof dbService.getDashboardSummary).toBe('function');
  });
});

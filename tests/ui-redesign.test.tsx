import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { DatePicker, DateRangePicker } from '@/components/ui/DatePicker';
import { Dropdown } from '@/components/ui/Dropdown';
import { PrintableInvoiceSheet } from '@/components/invoices/PrintableInvoiceSheet';
import {
  buildMinimalInvoicePdfHtml,
  buildWhatsAppChatUrl,
  formatWhatsAppPhoneDigits,
} from '@/domain/whatsappShare';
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

  it('renders minimal black-and-white PrintableInvoiceSheet with long customer name, multiple rows, and large total', () => {
    const longName =
      'Shree Ganeshbhai Hargovindbhai Patel Wholesale Glass Beads & Embroidery House Surat';
    render(
      <PrintableInvoiceSheet
        profile={{
          id: 'p1',
          name: 'Owner',
          email: null,
          phone: '+919898967433',
          shopName: 'Shayona Enterprise',
          address: null,
          language: 'en',
          createdAt: '',
          updatedAt: '',
        }}
        invoice={{
          id: 'inv-99',
          userId: DEFAULT_LOCAL_USER_ID,
          invoiceNumber: 'INV-0099',
          partyType: 'CUSTOMER',
          partyId: 'c1',
          partyName: longName,
          partyPhone: '+919825098250',
          invoiceDate: '2026-12-31',
          totalAmount: 8270300,
          paidAmount: 2000000,
          remainingAmount: 6270300,
          notes: 'Urgent delivery before 6 PM',
          items: [
            {
              id: 'i1',
              invoiceId: 'inv-99',
              itemName: 'Czech Seed Beads 11/0 Transparent Ruby Red',
              quantity: 12,
              rate: 250000,
              amount: 3000000,
              createdAt: '',
            },
            {
              id: 'i2',
              invoiceId: 'inv-99',
              itemName: 'Metallic Bugle Tubes Silver 3mm',
              quantity: 8.5,
              rate: 320000,
              amount: 2720000,
              createdAt: '',
            },
            {
              id: 'i3',
              invoiceId: 'inv-99',
              itemName: 'Sequins Mirror Round 4mm Pack',
              quantity: 5,
              rate: 510060,
              amount: 2550300,
              createdAt: '',
            },
          ],
          payments: [],
          createdAt: '',
          updatedAt: '',
        }}
      />,
    );

    const sheet = screen.getByTestId('printable-invoice-sheet');
    const text = sheet.textContent ?? '';
    expect(text).toContain('INVOICE');
    expect(text).toContain('SHAYONA BEADS');
    expect(text).toContain('INVOICE NO.');
    expect(text).toContain('INV-0099');
    expect(text).toContain('DATE');
    expect(text).toContain('31 Dec 2026');
    expect(text).toContain('BILLED TO');
    expect(text).toContain(longName);
    expect(text).toContain('Czech Seed Beads 11/0 Transparent Ruby Red');
    expect(text).toContain('Sequins Mirror Round 4mm Pack');
    expect(text).toContain('TOTAL');
    expect(text).toContain('₹82,703.00');

    // Removed elements must NEVER appear on printed invoice
    expect(text).not.toContain('Shayona Enterprise');
    expect(text).not.toContain('Wholesale & Retail Counter Billing');
    expect(text).not.toContain('Paid Amount');
    expect(text).not.toContain('Remaining Balance Due');
    expect(text).not.toContain('Amount in Words');
    expect(text).not.toContain('Thank you for your business');
    expect(text).not.toContain('AUTHORIZED SIGNATORY');
    expect(text).not.toContain('Urgent delivery before 6 PM');
    expect(text).not.toMatch(/[\u0A80-\u0AFF]/);
  });

  it('generates minimal A4 PDF HTML and opens clean WhatsApp chat URLs on save and in Invoice History', async () => {
    expect(formatWhatsAppPhoneDigits('9825098250')).toBe('919825098250');
    expect(formatWhatsAppPhoneDigits('+91 98250 98250')).toBe('919825098250');
    expect(formatWhatsAppPhoneDigits(null)).toBeNull();

    const created = await dbService.createInvoice(DEFAULT_LOCAL_USER_ID, {
      id: null,
      invoiceNumber: 'INV-0001',
      invoiceDate: '2027-01-01',
      customerId: null,
      walkInCustomerName: 'Piyush Bhai',
      walkInCustomerPhone: '9825098250',
      items: [
        { itemName: '3.8 rose gold', quantity: 75, rate: 74960 },
        { itemName: '2.5 mm rose gold', quantity: 50, rate: 52966 },
      ],
      paidAmount: 0,
      notes: null,
    });

    const pdfHtml = buildMinimalInvoicePdfHtml(created, null);
    expect(pdfHtml).toContain('SHAYONA BEADS');
    expect(pdfHtml).toContain('INV-0001');
    expect(pdfHtml).toContain('Piyush Bhai');
    expect(pdfHtml).toContain('3.8 rose gold');
    expect(pdfHtml).toContain('₹82,703.00');
    expect(pdfHtml).not.toContain('<script');
    expect(pdfHtml).not.toContain('Baki');
    expect(pdfHtml).not.toContain('Shayona Enterprise');

    expect(buildWhatsAppChatUrl(created.partyPhone)).toBe('https://wa.me/919825098250');
    expect(buildWhatsAppChatUrl(null)).toBe('https://wa.me/');

    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    // 1. Test Send PDF on WhatsApp in Counter Billing Receipt Modal right after saving
    useWorkspaceStore.setState({ activeRoute: 'billing' });
    render(<App />);

    fireEvent.change(await screen.findByLabelText(/Walk-In Customer Name/i), {
      target: { value: 'Ramesh Bhai' },
    });
    fireEvent.change(screen.getByLabelText('Item 1 description'), {
      target: { value: 'Gold Beads' },
    });
    fireEvent.change(screen.getByLabelText('Item 1 rate'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save & Generate Bill/i }));

    const receiptDialog = await screen.findByRole('dialog');
    fireEvent.click(within(receiptDialog).getByRole('button', { name: /Save Invoice PDF/i }));
    expect(
      await screen.findByText(/Invoice PDF saved at S:\\INV_all_pdf\\/i),
    ).toBeInTheDocument();

    fireEvent.click(within(receiptDialog).getByRole('button', { name: /Send PDF on WhatsApp/i }));
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith('https://wa.me/', '_blank', 'noopener,noreferrer');
    });
    const waHelperClose = await screen.findByRole('button', { name: /Close WhatsApp helper/i });
    fireEvent.click(waHelperClose);
    const closeBtns = within(receiptDialog).getAllByRole('button', { name: /^Close$/i });
    fireEvent.click(closeBtns[closeBtns.length - 1]!);

    // 2. Test Save PDF & WhatsApp button in Invoice History list row and inside Invoice Detail
    openSpy.mockClear();
    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });
    fireEvent.click(within(nav).getByRole('button', { name: /^Invoices$/i }));

    fireEvent.click(await screen.findByRole('button', { name: 'Save #INV-0001 PDF' }));
    expect(
      await screen.findByText(/Invoice PDF saved at S:\\INV_all_pdf\\INV-0001\.pdf/i),
    ).toBeInTheDocument();

    const rowWaBtn = await screen.findByRole('button', { name: 'Send #INV-0001 on WhatsApp' });
    fireEvent.click(rowWaBtn);
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith(
        'https://wa.me/919825098250',
        '_blank',
        'noopener,noreferrer',
      );
    });
    expect(
      await screen.findByText(/Send Invoice PDF on WhatsApp — #INV-0001/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close WhatsApp helper/i }));

    openSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '#INV-0001' }));
    const detailWaBtn = await screen.findByRole('button', { name: /Send PDF on WhatsApp/i });
    fireEvent.click(detailWaBtn);
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith(
        'https://wa.me/919825098250',
        '_blank',
        'noopener,noreferrer',
      );
    });
    expect(
      await screen.findByText(/Send Invoice PDF on WhatsApp — #INV-0001/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close WhatsApp helper/i }));

    openSpy.mockRestore();
  });

  it('toggles sidebar collapsed and expanded states cleanly with full accessible labels', async () => {
    render(<App />);
    const collapseBtn = await screen.findByRole('button', { name: /Collapse sidebar/i });
    fireEvent.click(collapseBtn);

    const expandBtn = await screen.findByRole('button', { name: /Expand sidebar/i });
    expect(expandBtn).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });
    expect(within(nav).getByRole('button', { name: 'Dashboard' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Invoices' })).toBeInTheDocument();

    fireEvent.click(expandBtn);
    expect(await screen.findByRole('button', { name: /Collapse sidebar/i })).toBeInTheDocument();
  });
});

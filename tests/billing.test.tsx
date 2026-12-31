import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { dbService, DEFAULT_LOCAL_USER_ID, resetPreviewStoreForTests } from '@/services/db.service';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useLanguageStore } from '@/localization';
import { useThemeStore } from '@/theme/themeStore';

describe('Phase 2 Counter Billing UI & A4 Print Isolation', () => {
  beforeEach(() => {
    resetPreviewStoreForTests();
    useWorkspaceStore.setState({
      activeUserId: DEFAULT_LOCAL_USER_ID,
      activeRoute: 'billing',
      selectedCustomerId: null,
      selectedBuyerId: null,
      selectedInvoiceId: null,
      preselectedBillingPartyType: 'CUSTOMER',
      preselectedBillingPartyId: null,
    });
    useLanguageStore.setState({ language: 'en' });
    useThemeStore.setState({ themeMode: 'light', resolvedTheme: 'light' });
  });

  it('creates an invoice with product catalog selection, fractional qty, initial Jama, and clean A4 print', async () => {
    await dbService.createProduct(DEFAULT_LOCAL_USER_ID, {
      name: 'Cotton Fabric Roll',
      unit: 'meter',
      sellingRate: 15000, // ₹150.00
      description: 'White cotton',
    });

    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<App />);

    // Enter walk-in customer name
    const walkInInput = await screen.findByLabelText(/Walk-In Customer Name/i);
    fireEvent.change(walkInInput, { target: { value: 'Rameshbhai Patel' } });

    // Click product from catalog quick-picker
    const prodBtn = await screen.findByRole('button', { name: /Cotton Fabric Roll/i });
    fireEvent.click(prodBtn);

    // Update fractional quantity to 2.5 (2.5 * 150.00 = ₹375.00)
    const qtyInput = screen.getByLabelText('Item 1 quantity');
    fireEvent.change(qtyInput, { target: { value: '2.5' } });

    expect(screen.getByTestId('billing-grand-total')).toHaveTextContent('₹375.00');

    // Enter initial payment Jama = ₹100.00 -> Remaining Baki = ₹275.00
    const paidInput = screen.getByLabelText(/Initial Payment Received/i);
    fireEvent.change(paidInput, { target: { value: '100' } });

    expect(screen.getByTestId('billing-remaining-baki')).toHaveTextContent('₹275.00');

    // Save invoice atomically
    fireEvent.click(screen.getByRole('button', { name: /Save & Generate Bill/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Saved in local SQLite/i)).toBeInTheDocument();
    expect(within(dialog).getByText('Rameshbhai Patel')).toBeInTheDocument();

    // Verify dedicated #shayona-print-root is isolated from modal chrome and is 100% English-only
    fireEvent.click(within(dialog).getByRole('button', { name: /Print A4 Invoice/i }));

    await waitFor(() => expect(printSpy).toHaveBeenCalledTimes(1));

    const printRoot = document.getElementById('shayona-print-root');
    expect(printRoot).not.toBeNull();
    const printText = printRoot?.textContent ?? '';
    expect(printText).toContain('INVOICE');
    expect(printText).toContain('SHAYONA BEADS');
    expect(printText).toContain('INVOICE NO.');
    expect(printText).toContain('DATE');
    expect(printText).toContain('BILLED TO');
    expect(printText).toContain('Item Description');
    expect(printText).toContain('TOTAL');
    expect(printText).toContain('₹375.00');
    // Minimal B&W invoice: remove extras, payments, signatory, thank-you, app heading, Gujarati
    expect(printText).not.toContain('Shayona Enterprise');
    expect(printText).not.toContain('Wholesale & Retail Counter Billing');
    expect(printText).not.toContain('Paid Amount');
    expect(printText).not.toContain('Remaining Balance Due');
    expect(printText).not.toContain('Amount in Words');
    expect(printText).not.toContain('Thank you for your business!');
    expect(printText).not.toContain('AUTHORIZED SIGNATORY');
    expect(printText).not.toMatch(/[\u0A80-\u0AFF]/);
    expect(printText).not.toContain('Saved in local SQLite');
    expect(printText).not.toContain('Print A4 Invoice');

    printSpy.mockRestore();
  });

  it('ignores Ctrl+Enter shortcut when focus is inside an unrelated search input', async () => {
    render(<App />);
    const productSearchInput = await screen.findByPlaceholderText(/Search product catalog/i);
    productSearchInput.focus();

    fireEvent.keyDown(productSearchInput, { key: 'Enter', ctrlKey: true });

    // Should NOT trigger validation alert or save because search input has data-shortcut-ignore="true"
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

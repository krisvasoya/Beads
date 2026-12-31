import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { dbService, DEFAULT_LOCAL_USER_ID, resetPreviewStoreForTests } from '@/services/db.service';
import { useLanguageStore } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useThemeStore } from '@/theme/themeStore';

describe('Phase 5 Final Shop E2E Workflow, USB Backup Restore & Security Controls', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetPreviewStoreForTests();
    useWorkspaceStore.setState({
      activeUserId: DEFAULT_LOCAL_USER_ID,
      activeRoute: 'customers',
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

  it('executes complete 14-step shop workflow, English-only print, USB backup & fresh restore', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const { unmount } = render(<App />);

    // 1. Add customer
    fireEvent.click(await screen.findByRole('button', { name: /Add Customer/i }));
    const custDialog = await screen.findByRole('dialog');
    fireEvent.change(within(custDialog).getByLabelText(/Customer Name/i), {
      target: { value: 'Sureshbhai Patel' },
    });
    fireEvent.change(within(custDialog).getByLabelText(/Mobile Number/i), {
      target: { value: '9825098250' },
    });
    fireEvent.click(within(custDialog).getByRole('button', { name: /Save Customer/i }));
    expect(await screen.findByRole('button', { name: 'Sureshbhai Patel' })).toBeInTheDocument();

    // 2. Add product
    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });
    fireEvent.click(within(nav).getByRole('button', { name: /^Products$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Add Product/i }));
    const prodDialog = await screen.findByRole('dialog');
    fireEvent.change(within(prodDialog).getByLabelText(/Product Name/i), {
      target: { value: 'Organza Saree' },
    });
    fireEvent.click(within(prodDialog).getByRole('combobox', { name: /Unit of Measurement/i }));
    fireEvent.click(await within(document.body).findByRole('option', { name: /PCS/i }));
    fireEvent.change(within(prodDialog).getByLabelText(/Default Selling Rate/i), {
      target: { value: '1200' },
    });
    fireEvent.click(within(prodDialog).getByRole('button', { name: /Save Product/i }));
    expect(await screen.findByText('Organza Saree')).toBeInTheDocument();

    // 3 & 4. Create invoice for Sureshbhai Patel with qty 2 (₹2,400) and ₹400 initial payment
    fireEvent.click(within(nav).getByRole('button', { name: /^Counter Billing$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Existing Customer/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Sureshbhai Patel/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Organza Saree/i }));
    fireEvent.change(screen.getByLabelText('Item 1 quantity'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/Initial Payment Received/i), {
      target: { value: '400' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save & Generate Bill/i }));
    const receiptDialog = await screen.findByRole('dialog');
    const closeBtns = within(receiptDialog).getAllByRole('button', { name: /^Close$/i });
    fireEvent.click(closeBtns[closeBtns.length - 1]!);

    // 5, 6 & 8. Reopen Invoice History -> record ₹600 partial payment -> verify ₹1,400 Baki
    fireEvent.click(within(nav).getByRole('button', { name: /^Invoices$/i }));
    fireEvent.click(await screen.findByRole('button', { name: '#INV-0001' }));
    fireEvent.click(await screen.findByRole('button', { name: /Record Payment/i }));
    const payDialog = await screen.findByRole('dialog');
    fireEvent.change(within(payDialog).getByLabelText(/Payment Amount/i), {
      target: { value: '600' },
    });
    fireEvent.click(within(payDialog).getByRole('button', { name: /Save Payment/i }));
    expect(await screen.findByText('₹1,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹1,400.00')).toBeInTheDocument();

    // 7. Print invoice after switching app UI to Gujarati -> printed output MUST be English-only
    fireEvent.click(screen.getByRole('button', { name: 'ગુજરાતી' }));
    fireEvent.click(await screen.findByRole('button', { name: /A4 બિલ પ્રિન્ટ કરો/i }));
    await waitFor(() => expect(printSpy).toHaveBeenCalled());
    const printText = document.getElementById('shayona-print-root')?.textContent ?? '';
    expect(printText).toContain('SHAYONA BEADS');
    expect(printText).toContain('BILLED TO');
    expect(printText).toContain('TOTAL');
    expect(printText).toContain('₹2,400.00');
    expect(printText).not.toContain('Shayona Enterprise');
    expect(printText).not.toContain('Wholesale & Retail');
    expect(printText).not.toContain('Paid Amount');
    expect(printText).not.toContain('Remaining Balance Due');
    expect(printText).not.toContain('Amount in Words');
    expect(printText).not.toContain('Thank you for your business!');
    expect(printText).not.toContain('AUTHORIZED SIGNATORY');
    expect(printText).not.toMatch(/[\u0A80-\u0AFF]/);

    // Switch back to EN while verifying Gujarati localization was active
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));

    // 9. View Customer Ledger
    fireEvent.click(within(nav).getByRole('button', { name: /^Customers$/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sureshbhai Patel' }));
    expect((await screen.findAllByText('₹2,400.00')).length).toBeGreaterThanOrEqual(1);

    // 10. Add an Expense (₹250)
    fireEvent.click(within(nav).getByRole('button', { name: /^Expenses$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Add Expense/i }));
    const expDialog = await screen.findByRole('dialog');
    fireEvent.change(within(expDialog).getByLabelText(/Amount \(₹\)/i), {
      target: { value: '250' },
    });
    fireEvent.click(within(expDialog).getByRole('button', { name: /Save Expense/i }));
    expect((await screen.findAllByText('₹250.00')).length).toBeGreaterThanOrEqual(1);

    // 11. Create verified backup to external drive path (E:\USBBackups)
    fireEvent.click(within(nav).getByRole('button', { name: /^Backup & Restore$/i }));
    const customInput = await screen.findByLabelText(/Custom \/ External Folder Path/i);
    fireEvent.change(customInput, { target: { value: 'E:\\USBBackups' } });
    fireEvent.click(screen.getByRole('button', { name: /Use Custom Folder/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create Verified Backup Now/i }));
    expect(await screen.findByText(/Verified backup saved cleanly:/i)).toBeInTheDocument();

    // 12 & 13. Simulate application restart and confirm all records remain persisted
    unmount();
    useWorkspaceStore.setState({ activeRoute: 'dashboard' });
    render(<App />);
    expect((await screen.findAllByText('₹2,400.00')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('₹1,400.00').length).toBeGreaterThanOrEqual(1);

    // 14. Restore USB backup after post-backup mutation
    const savedUsbPath = (await dbService.backupScanAvailable())[0]?.filePath ?? '';
    expect(savedUsbPath).toContain('E:\\USBBackups');
    await dbService.createExpense(DEFAULT_LOCAL_USER_ID, {
      expenseDate: new Date().toISOString().slice(0, 10),
      amount: 50000,
    });
    const restored = await dbService.backupRestoreFile(savedUsbPath);
    expect(restored.integrityOk).toBe(true);
    expect(restored.restoredCounts.invoices).toBe(1);
    expect(restored.restoredCounts.expenses).toBe(1);

    printSpy.mockRestore();
  });

  it('enforces PIN attempt brute-force cooldown and Ctrl+L locking', async () => {
    await dbService.authEnableLock('Owner', '4321');
    const auth = await dbService.authGetStatus();
    const ownerId = auth.operators[0]?.id ?? null;

    for (let i = 0; i < 4; i++) {
      await expect(dbService.authVerifyUnlock(ownerId, '0000')).rejects.toThrow(
        /Invalid PIN or password/i,
      );
    }
    await expect(dbService.authVerifyUnlock(ownerId, '0000')).rejects.toThrow(
      /Too many failed PIN attempts/i,
    );
    await expect(dbService.authVerifyUnlock(ownerId, '4321')).rejects.toThrow(
      /Too many failed PIN attempts/i,
    );

    // Reset attempt state cleanly and verify Ctrl+L locks active session
    resetPreviewStoreForTests();
    await dbService.authEnableLock('Owner', '4321');
    const auth2 = await dbService.authGetStatus();
    useWorkspaceStore.setState({
      isLocked: false,
      activeOperator: auth2.operators[0] ?? null,
      activeRoute: 'dashboard',
    });

    render(<App />);
    expect(await screen.findByRole('heading', { name: /Business Overview/i })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Lock App/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'l', ctrlKey: true });
    expect(await screen.findByText(/Shayona Desktop Locked/i)).toBeInTheDocument();
  });
});

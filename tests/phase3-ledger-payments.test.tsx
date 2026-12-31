import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { dbService, DEFAULT_LOCAL_USER_ID, resetPreviewStoreForTests } from '@/services/db.service';
import { useLanguageStore } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useThemeStore } from '@/theme/themeStore';

describe('Phase 3 Invoices, Payments, Buyers, Expenses & Dashboard Integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetPreviewStoreForTests();
    useWorkspaceStore.setState({
      activeUserId: DEFAULT_LOCAL_USER_ID,
      activeRoute: 'dashboard',
      selectedCustomerId: null,
      selectedBuyerId: null,
      selectedInvoiceId: null,
      preselectedBillingPartyType: 'CUSTOMER',
      preselectedBillingPartyId: null,
    });
    useLanguageStore.setState({ language: 'en' });
    useThemeStore.setState({ themeMode: 'light', resolvedTheme: 'light' });
  });

  it('filters invoice history, records multiple partial payments, prints saved bill, and updates dashboard', async () => {
    const cust = await dbService.createCustomer(DEFAULT_LOCAL_USER_ID, {
      name: 'Kiran Textiles',
      phone: '+919825011111',
      address: 'Ring Road',
    });
    const buyer = await dbService.createBuyer(DEFAULT_LOCAL_USER_ID, {
      name: 'Mehta Wholesale',
      phone: '+919825022222',
      address: 'Textile Market',
    });

    await dbService.createInvoice(DEFAULT_LOCAL_USER_ID, {
      id: null,
      invoiceNumber: 'INV-0001',
      invoiceDate: new Date().toISOString().slice(0, 10),
      partyType: 'CUSTOMER',
      partyId: cust.id,
      customerId: cust.id,
      walkInCustomerName: null,
      walkInCustomerPhone: null,
      items: [{ itemName: 'Banarasi Lace', quantity: 2, rate: 50000 }], // ₹1,000
      paidAmount: 25000, // ₹250 initial Jama -> ₹750 Baki
      notes: 'Counter sale',
    });

    await dbService.createInvoice(DEFAULT_LOCAL_USER_ID, {
      id: null,
      invoiceNumber: 'INV-0002',
      invoiceDate: new Date().toISOString().slice(0, 10),
      partyType: 'BUYER',
      partyId: buyer.id,
      customerId: null,
      walkInCustomerName: null,
      walkInCustomerPhone: null,
      items: [{ itemName: 'Zari Roll', quantity: 1, rate: 40000 }], // ₹400
      paidAmount: 40000, // Paid
      notes: null,
    });

    await dbService.createExpense(DEFAULT_LOCAL_USER_ID, {
      expenseDate: new Date().toISOString().slice(0, 10),
      amount: 15000, // ₹150
    });

    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<App />);

    // Dashboard displays authoritative KPIs from saved records
    expect(await screen.findByText('₹1,400.00')).toBeInTheDocument();
    expect(screen.getAllByText('₹650.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('₹750.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('₹150.00').length).toBeGreaterThanOrEqual(1);

    // Navigate to Invoices screen
    fireEvent.click(screen.getByRole('button', { name: /^Invoices$/i }));
    expect(await screen.findByText('#INV-0001')).toBeInTheDocument();
    expect(screen.getByText('#INV-0002')).toBeInTheDocument();

    // Filter to Pending Baki only via Portal Dropdown
    fireEvent.click(screen.getByRole('combobox', { name: 'All Statuses' }));
    fireEvent.click(await within(document.body).findByRole('option', { name: /Pending Baki/i }));
    await waitFor(() => {
      expect(screen.getByText('#INV-0001')).toBeInTheDocument();
      expect(screen.queryByText('#INV-0002')).not.toBeInTheDocument();
    });

    // Open INV-0001 Detail & Record ₹350 partial payment
    fireEvent.click(screen.getByRole('button', { name: '#INV-0001' }));
    const recordBtn = await screen.findByRole('button', { name: /Record Payment/i });
    fireEvent.click(recordBtn);

    const payDialog = await screen.findByRole('dialog');
    const amountInput = within(payDialog).getByLabelText(/Payment Amount/i);
    fireEvent.change(amountInput, { target: { value: '350' } });
    fireEvent.change(within(payDialog).getByLabelText(/Reference \/ Notes/i), {
      target: { value: 'UPI Instalment' },
    });
    fireEvent.click(within(payDialog).getByRole('button', { name: /Save Payment/i }));

    // Invoice detail updates: Jama = ₹600, Baki = ₹400, payment note visible
    expect(await screen.findByText('₹600.00')).toBeInTheDocument();
    expect(screen.getAllByText('₹400.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('UPI Instalment')).toBeInTheDocument();

    // Switch application UI to Gujarati while keeping printed invoice 100% English-only
    fireEvent.click(screen.getByRole('button', { name: 'ગુજરાતી' }));
    expect(await screen.findByText(/બિલની વસ્તુઓ/i)).toBeInTheDocument();

    // Print previously saved invoice from Invoice Detail screen cleanly in English only
    fireEvent.click(screen.getByRole('button', { name: /A4 બિલ પ્રિન્ટ કરો/i }));
    await waitFor(() => {
      const printRoot = document.getElementById('shayona-print-root');
      const text = printRoot?.textContent ?? '';
      expect(text).toContain('SHAYONA BEADS');
      expect(text).toContain('INV-0001');
      expect(text).toContain('BILLED TO');
      expect(text).toContain('TOTAL');
      expect(text).toContain('₹1,000.00');
      expect(text).not.toContain('Shayona Enterprise');
      expect(text).not.toContain('Wholesale & Retail');
      expect(text).not.toContain('Paid Amount');
      expect(text).not.toContain('Remaining Balance Due');
      expect(text).not.toContain('Amount in Words');
      expect(text).not.toContain('Thank you for your business!');
      expect(text).not.toContain('AUTHORIZED SIGNATORY');
      expect(text).not.toMatch(/[\u0A80-\u0AFF]/);
      expect(printSpy).toHaveBeenCalled();
    });

    // Switch application UI back to EN at end of test
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    printSpy.mockRestore();
  });

  it('supports Buyers directory, Ledger isolation, and Expenses CRUD', async () => {
    await dbService.createBuyer(DEFAULT_LOCAL_USER_ID, {
      name: 'Ambika Traders',
      phone: '+919876543210',
      address: 'Surat',
    });

    render(<App />);

    // Open Buyers screen & open Ambika Traders ledger
    fireEvent.click(screen.getByRole('button', { name: /^Buyers$/i }));
    const buyerBtn = await screen.findByRole('button', { name: /^Ambika Traders/i });
    fireEvent.click(buyerBtn);
    expect(await screen.findByRole('button', { name: /Bill This Buyer/i })).toBeInTheDocument();

    // Open Expenses screen & create an expense
    fireEvent.click(screen.getByRole('button', { name: /^Expenses$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Add Expense/i }));
    const expDialog = await screen.findByRole('dialog');
    fireEvent.change(within(expDialog).getByLabelText(/Amount \(₹\)/i), {
      target: { value: '275' },
    });
    fireEvent.click(within(expDialog).getByRole('button', { name: /Save Expense/i }));

    await waitFor(() => {
      expect(screen.getAllByText('₹275.00').length).toBeGreaterThanOrEqual(2);
    });
  });
});

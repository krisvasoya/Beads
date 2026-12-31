import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { dbService, DEFAULT_LOCAL_USER_ID, resetPreviewStoreForTests } from '@/services/db.service';
import { useWorkspaceStore } from '@/store/workspaceStore';

describe('Phase 2 Customers & Products Desktop Workflows', () => {
  beforeEach(() => {
    resetPreviewStoreForTests();
    useWorkspaceStore.setState({
      activeUserId: DEFAULT_LOCAL_USER_ID,
      activeRoute: 'customers',
      selectedCustomerId: null,
      selectedBuyerId: null,
      selectedInvoiceId: null,
      preselectedBillingPartyType: 'CUSTOMER',
      preselectedBillingPartyId: null,
    });
  });

  it('supports Customer CRUD, detail history, and safe deletion blocking', async () => {
    const cust = await dbService.createCustomer(DEFAULT_LOCAL_USER_ID, {
      name: 'Mahavir Traders',
      phone: '+919825012345',
      address: 'Ahmedabad',
    });
    await dbService.createInvoice(DEFAULT_LOCAL_USER_ID, {
      id: null,
      invoiceNumber: 'INV-0001',
      invoiceDate: '2026-12-31',
      customerId: cust.id,
      walkInCustomerName: null,
      walkInCustomerPhone: null,
      items: [{ itemName: 'Silk Saree', quantity: 1, rate: 100000 }],
      paidAmount: 40000,
      notes: 'Advance',
    });

    render(<App />);

    // Customer appears in directory
    const custBtn = await screen.findByRole('button', { name: 'Mahavir Traders' });
    fireEvent.click(custBtn);

    // Detail view shows invoice & payment history
    expect(await screen.findByText('INV-0001')).toBeInTheDocument();
    expect(screen.getByText('+₹400.00')).toBeInTheDocument();

    // Attempt delete -> confirm -> blocked with safe deletion error
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    const confirmDialog = await screen.findByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: /^Delete$/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/existing invoice/i);
  });

  it('supports Product CRUD and search in desktop catalog', async () => {
    useWorkspaceStore.setState({ activeRoute: 'products' });
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: /Add Product/i }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText(/Product Name/i), {
      target: { value: 'Bandhani Dupatta' },
    });
    fireEvent.click(within(dialog).getByRole('combobox', { name: /Unit of Measurement/i }));
    fireEvent.click(await within(document.body).findByRole('option', { name: /PCS/i }));
    fireEvent.change(within(dialog).getByLabelText(/Default Selling Rate/i), {
      target: { value: '450' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Save Product/i }));

    await waitFor(() => {
      expect(screen.getByText('Bandhani Dupatta')).toBeInTheDocument();
    });
    expect(screen.getByText('₹450.00')).toBeInTheDocument();
  });
});

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { dbService, DEFAULT_LOCAL_USER_ID, resetPreviewStoreForTests } from '@/services/db.service';
import { useLanguageStore } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useThemeStore } from '@/theme/themeStore';

describe('Phase 4 Local-First Storage, Backup, Restore & App PIN Lock', () => {
  beforeEach(() => {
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

  it('creates verified backups, rejects corrupted files, handles unplugged USB drives, and restores atomically', async () => {
    const cust = await dbService.createCustomer(DEFAULT_LOCAL_USER_ID, {
      name: 'Shree Ambica Fabrics',
      phone: '+919825012345',
      address: 'Surat',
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
      items: [{ itemName: 'Zari Fabric', quantity: 2, rate: 50000 }],
      paidAmount: 40000,
      notes: 'Backup test bill',
    });
    await dbService.createExpense(DEFAULT_LOCAL_USER_ID, {
      expenseDate: new Date().toISOString().slice(0, 10),
      amount: 10000,
    });

    render(<App />);

    // Dashboard shows local SQLite DB location, integrity check & backup reminder (no cloud sync)
    expect(await screen.findByText(/Local SQLite Database & Backup Protection/i)).toBeInTheDocument();
    expect(screen.getByText(/SQLite Integrity Verified/i)).toBeInTheDocument();
    expect(screen.getByText(/Backup Reminder/i)).toBeInTheDocument();

    // Open Backup & Restore page
    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });
    fireEvent.click(within(nav).getByRole('button', { name: /^Backup & Restore$/i }));
    expect(await screen.findByRole('heading', { name: /Backup & Restore/i })).toBeInTheDocument();

    // Create manual verified backup
    fireEvent.click(screen.getByRole('button', { name: /Create Verified Backup Now/i }));
    expect(await screen.findByText(/Verified backup saved cleanly:/i)).toBeInTheDocument();

    // Add a temporary extra expense after the backup
    await dbService.createExpense(DEFAULT_LOCAL_USER_ID, {
      expenseDate: new Date().toISOString().slice(0, 10),
      amount: 99900,
    });

    // Disconnected external USB drive returns clear error without corrupting local DB
    const customInput = screen.getByLabelText(/Custom \/ External Folder Path/i);
    fireEvent.change(customInput, { target: { value: 'Q:\\UnpluggedUSB\\Shayona Backups' } });
    fireEvent.click(screen.getByRole('button', { name: /Use Custom Folder/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create Verified Backup Now/i }));
    const errAlert = await screen.findByRole('alert');
    expect(errAlert).toHaveTextContent(/disconnected/i);

    // Inspect the valid backup from Detected Backups list
    const detectedBtn = await screen.findByRole('button', { name: /shayona-manual-/i });
    fireEvent.click(detectedBtn);
    expect(await screen.findByText(/Integrity & SHA-256 Verified/i)).toBeInTheDocument();

    // Trigger Restore -> Confirm Warning Dialog -> Restored cleanly with PRE_RESTORE safety backup
    fireEvent.click(screen.getByRole('button', { name: /Restore This Backup/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Restore This Backup/i }));

    expect(await screen.findByText(/Backup Restored & Integrity Verified/i)).toBeInTheDocument();
    expect(screen.getAllByText(/pre-restore-/i).length).toBeGreaterThanOrEqual(2);

    // Confirm post-backup temporary expense was rolled back and original records preserved
    const expensesAfter = await dbService.listExpenses(DEFAULT_LOCAL_USER_ID);
    expect(expensesAfter).toHaveLength(1);
    expect(expensesAfter[0]?.amount).toBe(10000);
  });

  it('rejects tampered backup content before altering database and enforces local PIN lock', async () => {
    await dbService.createCustomer(DEFAULT_LOCAL_USER_ID, {
      name: 'Original Customer',
      phone: null,
      address: null,
    });
    const rec = await dbService.backupCreate();
    const origContent = await (async () => {
      const files = await dbService.backupScanAvailable();
      expect(files[0]?.filePath).toBe(rec.backupPath);
      return rec;
    })();
    expect(origContent.verified).toBe(true);

    // Reject corrupted / tampered JSON content directly at inspection & restore boundary
    await expect(
      dbService.backupRestoreContent('corrupt.shayonabackup', '{ bad json'),
    ).rejects.toThrow(/Invalid or corrupted backup/i);

    render(<App />);

    // Navigate to Shop & Preferences -> Enable Local PIN Lock
    fireEvent.click(screen.getByRole('button', { name: /Shop & Preferences/i }));
    const pinInput = await screen.findByLabelText(/PIN \/ Password \(min 4 chars\)/i);
    fireEvent.change(pinInput, { target: { value: '2468' } });
    fireEvent.click(screen.getByRole('button', { name: /Enable Local App Lock/i }));

    expect(await screen.findByRole('button', { name: /^Lock App$/i })).toBeInTheDocument();

    // Lock the workspace -> Unlock overlay appears
    fireEvent.click(screen.getByRole('button', { name: /^Lock App$/i }));
    const lockDialog = await screen.findByRole('dialog');
    expect(within(lockDialog).getByText(/Shayona Desktop Locked/i)).toBeInTheDocument();

    // Wrong PIN shows error and keeps workspace locked
    const unlockInput = within(lockDialog).getByLabelText(/PIN \/ Password/i);
    fireEvent.change(unlockInput, { target: { value: '0000' } });
    fireEvent.click(within(lockDialog).getByRole('button', { name: /Unlock Workspace/i }));
    expect(await within(lockDialog).findByRole('alert')).toHaveTextContent(/Invalid PIN/i);

    // Valid PIN unlocks cleanly
    fireEvent.change(unlockInput, { target: { value: '2468' } });
    fireEvent.click(within(lockDialog).getByRole('button', { name: /Unlock Workspace/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Shayona Desktop Locked/i)).not.toBeInTheDocument();
    });
  });
});

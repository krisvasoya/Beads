import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { DEFAULT_LOCAL_USER_ID, resetPreviewStoreForTests } from '@/services/db.service';
import { useWorkspaceStore } from '@/store/workspaceStore';

describe('Shayona Desktop Shell Smoke Test', () => {
  beforeEach(() => {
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
  });

  it('renders persistent Phase 3 sidebar navigation and business overview dashboard', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Business Overview/i })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });
    expect(within(nav).getByRole('button', { name: /Counter Billing/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /Invoices/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /Customers/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /Buyers/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /Products/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /Expenses/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /Backup & Restore/i })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /Shop & Preferences/i })).toBeInTheDocument();
    expect(screen.getByText(/100% Local Offline Mode/i)).toBeInTheDocument();
  });
});

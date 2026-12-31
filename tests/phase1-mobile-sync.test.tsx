import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { DEFAULT_LOCAL_USER_ID, resetPreviewStoreForTests } from '@/services/db.service';
import { useWorkspaceStore } from '@/store/workspaceStore';

describe('Phase 1 Mobile Sync & Pairing Settings UI', () => {
  beforeEach(() => {
    resetPreviewStoreForTests();
    useWorkspaceStore.setState({
      activeUserId: DEFAULT_LOCAL_USER_ID,
      activeRoute: 'settings',
      isLocked: false,
      activeOperator: null,
    });
  });

  it('defaults mobile sync to off, toggles enable/disable, pairs phone QR with M1 prefix, and revokes', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: /Mobile devices/i })).toBeInTheDocument();
    expect(screen.getByText('Sync Off')).toBeInTheDocument();
    expect(screen.getByText(/192\.168\.1\.100:8787/)).toBeInTheDocument();

    // Enable Sync
    fireEvent.click(screen.getByRole('button', { name: 'Enable Sync' }));
    expect(await screen.findByText('Sync Enabled')).toBeInTheDocument();

    // Pair Phone -> generates QR and assigns M1 prefix
    fireEvent.change(screen.getByLabelText('Phone Name'), {
      target: { value: 'Father Android' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Pair Phone/i }));

    expect(await screen.findByAltText('Mobile sync pairing QR code')).toBeInTheDocument();
    expect(screen.getByText(/M1-0001/)).toBeInTheDocument();
    expect(screen.getByText('M1-####')).toBeInTheDocument();

    // Revoke paired device cleanly with confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    const confirmDialog = await screen.findByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Revoke' }));

    await waitFor(() => {
      expect(screen.getByText('Revoked')).toBeInTheDocument();
    });
  });
});

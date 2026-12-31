import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '@/App';
import { getClientEnvironmentStatus } from '@/domain/environment';

describe('Shayona Desktop Phase 1 Foundation', () => {
  it('renders Shayona Desktop foundation shell and brand logo', async () => {
    render(<App />);
    expect(screen.getByText('Shayona Desktop — Phase 1 Foundation')).toBeInTheDocument();
    expect(screen.getByAltText('Shayona Invoice')).toBeInTheDocument();
    expect(await screen.findByText(/Vite Preview/i)).toBeInTheDocument();
  });

  it('rejects missing, placeholder, and service_role credentials in client environment check', () => {
    const empty = getClientEnvironmentStatus({});
    expect(empty.isConfigured).toBe(false);
    expect(empty.issues).toContain('VITE_SUPABASE_URL is not configured.');
    expect(empty.issues).toContain('VITE_SUPABASE_ANON_KEY is not configured.');

    const serviceRole = getClientEnvironmentStatus({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'my_service_role_secret',
    });
    expect(serviceRole.isConfigured).toBe(false);
    expect(serviceRole.issues.some((i) => i.includes('service_role'))).toBe(true);
  });

  it('accepts valid public HTTPS Supabase client config', () => {
    const valid = getClientEnvironmentStatus({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'sb_publishable_public_key_example',
    });
    expect(valid.isConfigured).toBe(true);
    expect(valid.issues).toHaveLength(0);
  });
});

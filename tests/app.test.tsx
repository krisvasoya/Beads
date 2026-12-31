import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '@/App';

describe('Shayona Desktop Shell Smoke Test', () => {
  it('renders persistent sidebar navigation and counter billing workspace', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Counter Billing/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Customers/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Products/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Shop & Preferences/i })).toBeInTheDocument();
  });
});

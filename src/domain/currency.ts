/**
 * Integer-paise currency arithmetic (1 INR = 100 paise).
 * Uses scaled integer arithmetic to avoid floating-point drift.
 */

export function formatCurrency(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function rupeesToPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? parseFloat(rupees) : rupees;
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/**
 * Matches Rust `compute_line_amount_paise` exactly:
 * scales quantity to 3 decimal places (milli-units) and rounds half-up.
 */
export function computeLineAmountPaise(quantity: number, ratePaise: number): number {
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(ratePaise) || ratePaise < 0) {
    return 0;
  }
  const qtyMilli = Math.round(quantity * 1000);
  if (qtyMilli <= 0) return 0;
  return Math.floor((qtyMilli * Math.round(ratePaise) + 500) / 1000);
}

/**
 * Integer-paise currency utilities matching desktop Rust arithmetic (1 INR = 100 paise).
 */

export function formatCurrency(paise: number): string {
  const safePaise = Number.isFinite(paise) ? Math.trunc(paise) : 0;
  const negative = safePaise < 0;
  const absPaise = Math.abs(safePaise);
  const wholeRupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;

  const formattedRupees = formatIndianInteger(wholeRupees);
  const remStr = String(remPaise).padStart(2, '0');
  return `${negative ? '-' : ''}₹${formattedRupees}.${remStr}`;
}

function formatIndianInteger(value: number): string {
  const digits = String(value);
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${grouped},${lastThree}`;
}

export function computeLineAmountPaise(quantity: number, ratePaise: number): number {
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(ratePaise) || ratePaise < 0) {
    return 0;
  }
  const qtyMilli = Math.round(quantity * 1000);
  if (qtyMilli <= 0) return 0;
  return Math.floor((qtyMilli * Math.round(ratePaise) + 500) / 1000);
}

/**
 * Indian Mobile Number Validation and Normalization Utilities (matches desktop src/domain/phone.ts)
 */

export function isValidIndianMobile(raw: string): boolean {
  if (!raw) return false;
  const digits = raw.replace(/\D/g, '');

  if (digits.length === 10) {
    return /^[6-9]\d{9}$/.test(digits);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return /^[6-9]\d{9}$/.test(digits.slice(1));
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return /^[6-9]\d{9}$/.test(digits.slice(2));
  }
  return false;
}

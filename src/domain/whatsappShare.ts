import { formatCurrency } from './currency';
import { buildPrintableInvoiceModel } from './invoicePrint';
import { normalizePhoneE164 } from './phone';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';

/**
 * Extracts normalized digits for https://wa.me/<digits> links.
 * Returns null if the phone number has fewer than 10 digits.
 */
export function formatWhatsAppPhoneDigits(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 10) return null;
  const e164 = normalizePhoneE164(rawPhone);
  const cleaned = e164.replace(/\D/g, '');
  return cleaned.length >= 10 ? cleaned : null;
}

/**
 * Formats a clean English-only customer-facing WhatsApp invoice summary
 * consistent with the minimal printed shop bill (SHAYONA BEADS, Invoice No., Date,
 * Customer Name, itemized lines, and TOTAL).
 */
export function buildWhatsAppInvoiceMessage(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
): string {
  const model = buildPrintableInvoiceModel(invoice, profile, 'en');
  const lines: string[] = [
    `*${model.shopName}*`,
    `*INVOICE: #${model.invoiceNumber}*`,
    `Date: ${model.formattedDate}`,
    `Billed To: ${model.partyName}`,
    '',
    '*Items:*',
    ...model.items.map(
      (item) =>
        `${item.index}. ${item.description} (${item.quantity} x ${formatCurrency(item.ratePaise)}) = ${formatCurrency(item.amountPaise)}`,
    ),
    '',
    `*${model.totalLabel}: ${formatCurrency(model.grandTotalPaise)}*`,
  ];
  return lines.join('\n');
}

/**
 * Builds an official https://wa.me/ share URL with optional customer mobile digits
 * and URL-encoded invoice text.
 */
export function buildWhatsAppShareUrl(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
): string {
  const message = buildWhatsAppInvoiceMessage(invoice, profile);
  const digits = formatWhatsAppPhoneDigits(invoice.partyPhone);
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(message)}`;
}

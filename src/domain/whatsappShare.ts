import { formatCurrency } from './currency';
import { buildPrintableInvoiceModel } from './invoicePrint';
import { normalizePhoneE164 } from './phone';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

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
 * Builds the direct WhatsApp chat URL for web fallback WITHOUT prefilled text.
 */
export function buildWhatsAppChatUrl(rawPhone: string | null | undefined): string {
  const digits = formatWhatsAppPhoneDigits(rawPhone);
  return digits ? `https://wa.me/${digits}` : 'https://wa.me/';
}

/**
 * Builds the native Windows WhatsApp Desktop protocol URI (whatsapp://send?phone=...)
 * so WhatsApp Desktop opens straight to the customer's chat without an intermediate browser tab.
 */
export function buildWhatsAppDesktopUri(rawPhone: string | null | undefined): string {
  const digits = formatWhatsAppPhoneDigits(rawPhone);
  return digits ? `whatsapp://send?phone=${digits}` : 'whatsapp://';
}

/**
 * Optional concise text summary fallback if the user chooses text-only sharing.
 */
export function buildWhatsAppInvoiceTextFallback(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
): string {
  const model = buildPrintableInvoiceModel(invoice, profile, 'en');
  return [
    `*${model.shopName}*`,
    `Invoice: #${model.invoiceNumber} (${model.formattedDate})`,
    `Billed To: ${model.partyName}`,
    ...model.items.map(
      (item) =>
        `${item.index}. ${item.description} (${item.quantity} x ${formatCurrency(item.ratePaise)}) = ${formatCurrency(item.amountPaise)}`,
    ),
    `*TOTAL: ${formatCurrency(model.grandTotalPaise)}*`,
  ].join('\n');
}

/**
 * Builds a clean self-contained A4 portrait HTML document mirroring PrintableInvoiceSheet
 * for offline vector PDF export (pure white paper, black ink, thin borders, totals only).
 */
export function buildMinimalInvoicePdfHtml(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
): string {
  const model = buildPrintableInvoiceModel(invoice, profile, 'en');

  const rowsHtml = model.items
    .map(
      (item) => `
        <tr>
          <td class="c-idx">${item.index}</td>
          <td class="c-desc">${escapeHtml(item.description)}</td>
          <td class="c-qty">${escapeHtml(String(item.quantity))}</td>
          <td class="c-num">${escapeHtml(formatCurrency(item.ratePaise))}</td>
          <td class="c-num c-bold">${escapeHtml(formatCurrency(item.amountPaise))}</td>
        </tr>`,
    )
    .join('\n');

  const phoneLine = model.shopPhone
    ? `<div class="shop-meta">${escapeHtml(model.shopPhone)}</div>`
    : '';
  const addrLine = model.shopAddress
    ? `<div class="shop-meta">${escapeHtml(model.shopAddress).replaceAll('\n', '<br />')}</div>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>INVOICE ${escapeHtml(model.invoiceNumber)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #000000;
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 12px;
    line-height: 1.45;
  }
  .sheet {
    width: 100%;
    border: 1px solid #000000;
    padding: 20px;
    background: #ffffff;
  }
  .top-header {
    border-bottom: 1px solid #000000;
    padding-bottom: 10px;
    margin-bottom: 16px;
    text-align: center;
    font-size: 24px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .meta-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 24px;
    margin-bottom: 16px;
  }
  .shop-name {
    font-size: 16px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .shop-meta {
    margin-top: 3px;
    font-size: 11px;
    color: #000000;
  }
  .meta-right {
    text-align: right;
    flex-shrink: 0;
  }
  .meta-block + .meta-block {
    margin-top: 8px;
  }
  .meta-label {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .meta-value {
    font-size: 13px;
    font-weight: 700;
  }
  .billed-to {
    border: 1px solid #000000;
    padding: 8px 12px;
    margin-bottom: 16px;
  }
  .billed-name {
    margin-top: 2px;
    font-size: 14px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  table.items {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 16px;
    font-size: 12px;
  }
  table.items th,
  table.items td {
    border: 1px solid #000000;
    padding: 6px 8px;
    vertical-align: top;
  }
  table.items thead {
    display: table-header-group;
  }
  table.items tr {
    page-break-inside: avoid;
    break-inside: avoid;
  }
  table.items th {
    font-weight: 700;
  }
  .c-idx { width: 7%; text-align: center; }
  .c-desc { width: 45%; text-align: left; overflow-wrap: anywhere; }
  .c-qty { width: 12%; text-align: center; white-space: nowrap; }
  .c-num { width: 18%; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .c-bold { font-weight: 700; }
  .total-wrap {
    display: flex;
    justify-content: flex-end;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  table.total-box {
    border-collapse: collapse;
    font-size: 14px;
  }
  table.total-box td {
    border: 1px solid #000000;
    padding: 8px 16px;
    font-weight: 700;
    white-space: nowrap;
  }
  .total-val {
    text-align: right;
    min-width: 145px;
    font-variant-numeric: tabular-nums;
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="top-header">${escapeHtml(model.title)}</div>

    <div class="meta-row">
      <div>
        <div class="shop-name">${escapeHtml(model.shopName)}</div>
        ${phoneLine}
        ${addrLine}
      </div>
      <div class="meta-right">
        <div class="meta-block">
          <div class="meta-label">INVOICE NO.</div>
          <div class="meta-value">${escapeHtml(model.invoiceNumber)}</div>
        </div>
        <div class="meta-block">
          <div class="meta-label">DATE</div>
          <div class="meta-value">${escapeHtml(model.formattedDate)}</div>
        </div>
      </div>
    </div>

    <div class="billed-to">
      <div class="meta-label">${escapeHtml(model.billedToLabel)}</div>
      <div class="billed-name">${escapeHtml(model.partyName)}</div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th class="c-idx">#</th>
          <th class="c-desc">Item Description</th>
          <th class="c-qty">Qty</th>
          <th class="c-num">Rate (&#8377;)</th>
          <th class="c-num">Amount (&#8377;)</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="total-wrap">
      <table class="total-box">
        <tbody>
          <tr>
            <td>${escapeHtml(model.totalLabel)}</td>
            <td class="total-val">${escapeHtml(formatCurrency(model.grandTotalPaise))}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</body>
</html>`;
}

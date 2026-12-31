import { invoke } from '@tauri-apps/api/core';
import {
  buildMinimalInvoicePdfHtml,
  buildWhatsAppChatUrl,
  buildWhatsAppDesktopUri,
  buildWhatsAppInvoiceTextFallback,
  formatWhatsAppPhoneDigits,
} from '@/domain/whatsappShare';
import { isTauriRuntime } from '@/services/runtime';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';

export interface WhatsAppPdfShareResult {
  pdfPath: string | null;
  pdfFileName: string;
  desktopUri: string;
  webUrl: string;
  clipboardCopied: boolean;
  openedVia: 'tauri' | 'browser';
}

function getFileNameFromPath(path: string | null, invoiceNumber: string): string {
  if (!path) return `${invoiceNumber}.pdf`;
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || `${invoiceNumber}.pdf`;
}

/**
 * Exports the minimal A4 invoice PDF to Documents\Shayona Invoices,
 * places the PDF file on the Windows file-drop clipboard (CF_HDROP),
 * reveals the PDF in Explorer (so Drag & Drop / Document picker is effortless),
 * and opens WhatsApp Desktop directly to the customer's chat.
 */
export async function shareInvoiceOnWhatsApp(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
): Promise<WhatsAppPdfShareResult> {
  const desktopUri = buildWhatsAppDesktopUri(invoice.partyPhone);
  const webUrl = buildWhatsAppChatUrl(invoice.partyPhone);

  if (isTauriRuntime()) {
    const html = buildMinimalInvoicePdfHtml(invoice, profile);
    const pdfPath = await invoke<string>('export_invoice_html_to_pdf', {
      invoiceNumber: invoice.invoiceNumber,
      partyName: invoice.partyName,
      html,
      copyFileToClipboard: true,
    });

    // Open File Explorer selecting the PDF & open WhatsApp Desktop directly
    await Promise.allSettled([
      invoke<void>('reveal_invoice_pdf', { pdfPath }),
      invoke<void>('open_whatsapp_url', { url: desktopUri, fallbackUrl: webUrl }),
    ]);

    return {
      pdfPath,
      pdfFileName: getFileNameFromPath(pdfPath, invoice.invoiceNumber),
      desktopUri,
      webUrl,
      clipboardCopied: true,
      openedVia: 'tauri',
    };
  }

  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(webUrl, '_blank', 'noopener,noreferrer');
  }

  return {
    pdfPath: null,
    pdfFileName: `${invoice.invoiceNumber}.pdf`,
    desktopUri,
    webUrl,
    clipboardCopied: false,
    openedVia: 'browser',
  };
}

export async function launchWhatsAppChat(rawPhone: string | null | undefined): Promise<void> {
  const desktopUri = buildWhatsAppDesktopUri(rawPhone);
  const webUrl = buildWhatsAppChatUrl(rawPhone);
  if (isTauriRuntime()) {
    await invoke<void>('open_whatsapp_url', { url: desktopUri, fallbackUrl: webUrl });
    return;
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(webUrl, '_blank', 'noopener,noreferrer');
  }
}

export async function launchWhatsAppTextFallback(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
): Promise<void> {
  const text = encodeURIComponent(buildWhatsAppInvoiceTextFallback(invoice, profile));
  const digits = formatWhatsAppPhoneDigits(invoice.partyPhone);
  const desktopUri = digits
    ? `whatsapp://send?phone=${digits}&text=${text}`
    : `whatsapp://send?text=${text}`;
  const webUrl = digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;

  if (isTauriRuntime()) {
    await invoke<void>('open_whatsapp_url', { url: desktopUri, fallbackUrl: webUrl });
    return;
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(webUrl, '_blank', 'noopener,noreferrer');
  }
}

export async function revealSavedInvoicePdf(pdfPath: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke<void>('reveal_invoice_pdf', { pdfPath });
}

export async function openSavedInvoicePdf(pdfPath: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke<void>('open_invoice_pdf', { pdfPath });
}

export async function copySavedInvoicePdfToClipboard(pdfPath: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke<void>('copy_invoice_pdf_to_clipboard', { pdfPath });
}

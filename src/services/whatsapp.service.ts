import { invoke } from '@tauri-apps/api/core';
import {
  buildMinimalInvoicePdfHtml,
  buildWhatsAppChatUrl,
} from '@/domain/whatsappShare';
import { isTauriRuntime } from '@/services/runtime';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';

export interface WhatsAppPdfShareResult {
  pdfPath: string | null;
  whatsappUrl: string;
  clipboardCopied: boolean;
  openedVia: 'tauri' | 'browser';
}

/**
 * Exports the minimal A4 invoice to a real PDF in Documents\Shayona Invoices,
 * places that PDF file on the Windows file-drop clipboard (CF_HDROP),
 * and opens the customer's WhatsApp chat directly (no text wall inserted)
 * so the owner can attach & send the PDF immediately with Ctrl+V.
 */
export async function shareInvoiceOnWhatsApp(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
): Promise<WhatsAppPdfShareResult> {
  const whatsappUrl = buildWhatsAppChatUrl(invoice.partyPhone);

  if (isTauriRuntime()) {
    const html = buildMinimalInvoicePdfHtml(invoice, profile);
    const pdfPath = await invoke<string>('export_invoice_html_to_pdf', {
      invoiceNumber: invoice.invoiceNumber,
      partyName: invoice.partyName,
      html,
      copyFileToClipboard: true,
    });
    await invoke<void>('open_whatsapp_url', { url: whatsappUrl });
    return {
      pdfPath,
      whatsappUrl,
      clipboardCopied: true,
      openedVia: 'tauri',
    };
  }

  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  }

  return {
    pdfPath: null,
    whatsappUrl,
    clipboardCopied: false,
    openedVia: 'browser',
  };
}

export async function revealSavedInvoicePdf(pdfPath: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke<void>('reveal_invoice_pdf', { pdfPath });
}

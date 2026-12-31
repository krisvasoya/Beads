import { invoke } from '@tauri-apps/api/core';
import { buildWhatsAppInvoiceMessage, buildWhatsAppShareUrl } from '@/domain/whatsappShare';
import { isTauriRuntime } from '@/services/runtime';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';

export interface WhatsAppShareResult {
  url: string;
  message: string;
  copiedToClipboard: boolean;
  openedVia: 'tauri' | 'browser';
}

/**
 * Copies invoice summary text best-effort and launches WhatsApp (Desktop or Web)
 * with the formatted invoice ready to send.
 */
export async function shareInvoiceOnWhatsApp(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
): Promise<WhatsAppShareResult> {
  const message = buildWhatsAppInvoiceMessage(invoice, profile);
  const url = buildWhatsAppShareUrl(invoice, profile);

  let copiedToClipboard = false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(message);
      copiedToClipboard = true;
    } catch {
      copiedToClipboard = false;
    }
  }

  if (isTauriRuntime()) {
    await invoke<void>('open_whatsapp_url', { url });
    return { url, message, copiedToClipboard, openedVia: 'tauri' };
  }

  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  return { url, message, copiedToClipboard, openedVia: 'browser' };
}

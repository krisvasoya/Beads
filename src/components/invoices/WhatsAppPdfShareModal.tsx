import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  MessageCircle,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  copySavedInvoicePdfToClipboard,
  launchWhatsAppChat,
  launchWhatsAppTextFallback,
  openSavedInvoicePdf,
  revealSavedInvoicePdf,
  WhatsAppPdfShareResult,
} from '@/services/whatsapp.service';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';

interface WhatsAppPdfShareModalProps {
  open: boolean;
  invoice: InvoiceDetailRecord | null;
  profile: ShopProfile | null;
  shareResult: WhatsAppPdfShareResult | null;
  onClose: () => void;
}

/**
 * Interactive PDF attachment helper shown after generating the minimal A4 PDF,
 * giving 1-click access to open WhatsApp, highlight/drag the PDF in Explorer,
 * preview the PDF, re-copy the PDF file, or fall back to text summary.
 */
export function WhatsAppPdfShareModal({
  open,
  invoice,
  profile,
  shareResult,
  onClose,
}: WhatsAppPdfShareModalProps) {
  const [copiedAgain, setCopiedAgain] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!open || !invoice || !shareResult) return null;

  const handleCopyPdfAgain = async () => {
    if (!shareResult.pdfPath) return;
    setActionError(null);
    try {
      await copySavedInvoicePdfToClipboard(shareResult.pdfPath);
      setCopiedAgain(true);
      window.setTimeout(() => setCopiedAgain(false), 2500);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to copy PDF file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-pdf-modal-title"
    >
      <div className="shayona-popup-enter w-full max-w-lg rounded-2xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] shadow-[var(--shayona-shadow-popup)]">
        <div className="flex items-center justify-between border-b border-[var(--shayona-border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#16a34a]/15 text-[#16a34a] dark:text-[#4ade80]">
              <MessageCircle className="h-4 w-4" />
            </span>
            <div>
              <h2 id="wa-pdf-modal-title" className="text-sm font-bold text-[var(--shayona-text)]">
                Send Invoice PDF on WhatsApp — #{invoice.invoiceNumber}
              </h2>
              <p className="text-[11px] text-[var(--shayona-text-secondary)]">
                {invoice.partyName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close WhatsApp helper"
            className="rounded-lg p-1.5 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-elevated)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {shareResult.pdfPath ? (
            <div className="rounded-xl border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--shayona-jama)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>PDF Created & Copied: {shareResult.pdfFileName}</span>
              </div>
              <p className="break-all font-mono text-[11px] text-[var(--shayona-text-secondary)]">
                {shareResult.pdfPath}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-3.5 text-xs text-[var(--shayona-text-secondary)]">
              Browser preview opened WhatsApp chat. Use the native Windows app (`npm run tauri:dev`)
              to export & copy the A4 `.pdf` file automatically.
            </div>
          )}

          <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-3.5 space-y-2 text-xs text-[var(--shayona-text)]">
            <div className="font-bold">How to attach the PDF inside WhatsApp Desktop:</div>
            <ol className="list-decimal list-inside space-y-1 text-[var(--shayona-text-secondary)]">
              <li>
                Drag &amp; drop <strong className="text-[var(--shayona-text)]">{shareResult.pdfFileName}</strong>{' '}
                from the opened File Explorer window directly into the WhatsApp chat.
              </li>
              <li>
                Or press <kbd className="rounded border border-[var(--shayona-border)] px-1.5 py-0.5 text-[10px] font-bold">Ctrl + V</kbd> in the chat box (or click <strong>📎 → Document</strong> and select it from <code className="font-mono">Documents\Shayona Invoices</code>).
              </li>
            </ol>
          </div>

          {actionError && (
            <p className="text-xs font-semibold text-[var(--shayona-baki)]">{actionError}</p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Button
              variant="success"
              size="md"
              icon={<MessageCircle className="h-4 w-4" />}
              onClick={() => void launchWhatsAppChat(invoice.partyPhone)}
              className="w-full"
            >
              Open WhatsApp Chat
            </Button>

            {shareResult.pdfPath && (
              <Button
                variant="outline"
                size="md"
                icon={<FolderOpen className="h-4 w-4" />}
                onClick={() => void revealSavedInvoicePdf(shareResult.pdfPath!)}
                className="w-full"
              >
                Show PDF in Folder
              </Button>
            )}

            {shareResult.pdfPath && (
              <Button
                variant="secondary"
                size="md"
                icon={<FileText className="h-4 w-4" />}
                onClick={() => void openSavedInvoicePdf(shareResult.pdfPath!)}
                className="w-full"
              >
                Open PDF File
              </Button>
            )}

            {shareResult.pdfPath && (
              <Button
                variant="outline"
                size="md"
                icon={<Copy className="h-4 w-4" />}
                onClick={() => void handleCopyPdfAgain()}
                className="w-full"
              >
                {copiedAgain ? 'Copied PDF File!' : 'Copy PDF File Again'}
              </Button>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[var(--shayona-border)] pt-3">
            <button
              type="button"
              onClick={() => void launchWhatsAppTextFallback(invoice, profile)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--shayona-text-secondary)] hover:text-[var(--shayona-text)] hover:underline cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Send Text Summary Instead
            </button>

            <Button variant="ghost" size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

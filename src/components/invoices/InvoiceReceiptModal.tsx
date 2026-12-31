import { useState } from 'react';
import { CheckCircle2, FileDown, MessageCircle, Plus, Printer, X } from 'lucide-react';
import { formatCurrency } from '@/domain/currency';
import { useLanguage } from '@/localization';
import {
  openSavedInvoicePdf,
  revealSavedInvoicePdf,
  saveInvoicePdf,
  shareInvoiceOnWhatsApp,
  WhatsAppPdfShareResult,
} from '@/services/whatsapp.service';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';
import { PrintableInvoiceSheet } from './PrintableInvoiceSheet';
import { WhatsAppPdfShareModal } from './WhatsAppPdfShareModal';

interface InvoiceReceiptModalProps {
  invoice: InvoiceDetailRecord | null;
  profile: ShopProfile | null;
  onPrint: () => void;
  onNewBill: () => void;
  onClose: () => void;
}

export function InvoiceReceiptModal({
  invoice,
  profile,
  onPrint,
  onNewBill,
  onClose,
}: InvoiceReceiptModalProps) {
  const { t } = useLanguage();
  const [waBusy, setWaBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [waShareResult, setWaShareResult] = useState<WhatsAppPdfShareResult | null>(null);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waStatus, setWaStatus] = useState<{
    kind: 'ok' | 'err';
    text: string;
    pdfPath?: string | null;
  } | null>(null);

  if (!invoice) return null;

  const handleSavePdf = async () => {
    if (pdfBusy || waBusy) return;
    setPdfBusy(true);
    setWaStatus(null);
    try {
      const res = await saveInvoicePdf(invoice, profile);
      setWaStatus({
        kind: 'ok',
        text: `${t.receipt.pdfSavedNote} ${res.pdfPath}`,
        pdfPath: res.pdfPath,
      });
    } catch (err) {
      setWaStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : t.receipt.whatsappError,
      });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleShareWhatsApp = async () => {
    if (waBusy || pdfBusy) return;
    setWaBusy(true);
    setWaStatus(null);
    try {
      const res = await shareInvoiceOnWhatsApp(invoice, profile);
      setWaShareResult(res);
      setWaModalOpen(true);
      setWaStatus({
        kind: 'ok',
        text: t.receipt.whatsappOpenedNote,
        pdfPath: res.pdfPath,
      });
    } catch (err) {
      setWaStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : t.receipt.whatsappError,
      });
    } finally {
      setWaBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] shadow-2xl">
        {/* Modal Header (hidden in print via #app-shell-root) */}
        <div className="flex items-center justify-between border-b border-[var(--shayona-border)] px-6 py-4">
          <div className="flex items-center gap-3">
            <h2 id="receipt-modal-title" className="text-lg font-bold">
              {t.receipt.modalTitle} — #{invoice.invoiceNumber}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--shayona-jama)]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t.receipt.savedLocallyBadge}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-subtle)]"
            aria-label={t.receipt.closeBtn}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-[var(--shayona-bg)]">
          {/* Internal Counter Summary (on-screen only, never printed) */}
          <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--shayona-text-secondary)] mb-2.5">
              {t.receipt.internalSummary}
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-[var(--shayona-text-secondary)]">
                  {t.billing.grandTotal}
                </div>
                <div className="text-base font-bold tabular-nums">
                  {formatCurrency(invoice.totalAmount)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--shayona-jama)]">{t.receipt.paidJama}</div>
                <div className="text-base font-bold text-[var(--shayona-jama)] tabular-nums">
                  {formatCurrency(invoice.paidAmount)}
                </div>
              </div>
              <div>
                <div
                  className={`text-xs ${
                    invoice.remainingAmount > 0
                      ? 'text-[var(--shayona-baki)]'
                      : 'text-[var(--shayona-jama)]'
                  }`}
                >
                  {t.receipt.remainingBaki}
                </div>
                <div
                  className={`text-base font-bold tabular-nums ${
                    invoice.remainingAmount > 0
                      ? 'text-[var(--shayona-baki)]'
                      : 'text-[var(--shayona-jama)]'
                  }`}
                >
                  {formatCurrency(invoice.remainingAmount)}
                </div>
              </div>
            </div>
          </div>

          {/* Clean A4 Invoice Preview */}
          <div className="overflow-x-auto">
            <PrintableInvoiceSheet invoice={invoice} profile={profile} />
          </div>
        </div>

        {/* Modal Footer (hidden in print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--shayona-border)] px-6 py-4 bg-[var(--shayona-surface)]">
          <div className="min-w-0 space-y-0.5">
            {waStatus && (
              <div className="flex flex-wrap items-center gap-2">
                <p
                  className={`text-xs font-semibold ${
                    waStatus.kind === 'ok'
                      ? 'text-[var(--shayona-jama)]'
                      : 'text-[var(--shayona-baki)]'
                  }`}
                >
                  {waStatus.text}
                </p>
                {waStatus.pdfPath && (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void openSavedInvoicePdf(waStatus.pdfPath!)}
                      className="rounded border border-[var(--shayona-jama-border)] px-2 py-0.5 text-[11px] font-semibold text-[var(--shayona-jama)] hover:underline cursor-pointer"
                    >
                      {t.receipt.openPdfBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => void revealSavedInvoicePdf(waStatus.pdfPath!)}
                      className="rounded border border-[var(--shayona-jama-border)] px-2 py-0.5 text-[11px] font-semibold text-[var(--shayona-jama)] hover:underline cursor-pointer"
                    >
                      {t.receipt.whatsappShowPdfBtn}
                    </button>
                  </div>
                )}
              </div>
            )}
            <p className="text-[11px] text-[var(--shayona-text-muted)]">
              {t.receipt.printDialogTip}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--shayona-border)] px-4 py-2 text-sm font-medium hover:bg-[var(--shayona-surface-subtle)] cursor-pointer"
            >
              {t.receipt.closeBtn}
            </button>
            <button
              type="button"
              onClick={onNewBill}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] px-4 py-2 text-sm font-semibold hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {t.receipt.newBillBtn}
            </button>
            <button
              type="button"
              disabled={pdfBusy || waBusy}
              onClick={() => void handleSavePdf()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] px-4 py-2 text-sm font-semibold text-[var(--shayona-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <FileDown className="h-4 w-4" />
              {pdfBusy ? t.receipt.savingPdf : t.receipt.savePdfBtn}
            </button>
            <button
              type="button"
              disabled={waBusy || pdfBusy}
              onClick={() => void handleShareWhatsApp()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16a34a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#15803d] disabled:opacity-50 cursor-pointer"
            >
              <MessageCircle className="h-4 w-4" />
              {waBusy ? t.receipt.whatsappSending : t.receipt.whatsappShareBtn}
            </button>
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              {t.receipt.printBillBtn}
            </button>
          </div>
        </div>
      </div>

      <WhatsAppPdfShareModal
        open={waModalOpen}
        invoice={invoice}
        profile={profile}
        shareResult={waShareResult}
        onClose={() => setWaModalOpen(false)}
      />
    </div>
  );
}

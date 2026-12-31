import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FileDown,
  IndianRupee,
  MessageCircle,
  Printer,
  ReceiptText,
  RotateCcw,
  Search,
} from 'lucide-react';
import { formatCurrency } from '@/domain/currency';
import { formatPhoneDisplay } from '@/domain/phone';
import { useInvoiceDetail, useInvoices } from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { dbService } from '@/services/db.service';
import {
  openSavedInvoicePdf,
  revealSavedInvoicePdf,
  saveInvoicePdf,
  shareInvoiceOnWhatsApp,
  WhatsAppPdfShareResult,
} from '@/services/whatsapp.service';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';
import { RecordPaymentModal } from '@/components/invoices/RecordPaymentModal';
import { WhatsAppPdfShareModal } from '@/components/invoices/WhatsAppPdfShareModal';
import { Card } from '@/components/ui/Card';
import { DateRangePicker } from '@/components/ui/DatePicker';
import { Dropdown } from '@/components/ui/Dropdown';

interface InvoicesPageProps {
  onPrintInvoice: (invoice: InvoiceDetailRecord) => void;
  profile?: ShopProfile | null;
}

export function InvoicesPage({ onPrintInvoice, profile = null }: InvoicesPageProps) {
  const { t } = useLanguage();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const selectedInvoiceId = useWorkspaceStore((s) => s.selectedInvoiceId);
  const openInvoiceDetail = useWorkspaceStore((s) => s.openInvoiceDetail);
  const closeInvoiceDetail = useWorkspaceStore((s) => s.closeInvoiceDetail);
  const openCustomerDetail = useWorkspaceStore((s) => s.openCustomerDetail);
  const openBuyerDetail = useWorkspaceStore((s) => s.openBuyerDetail);

  const [searchQuery, setSearchQuery] = useState('');
  const [partyFilter, setPartyFilter] = useState<'ALL' | 'CUSTOMER' | 'BUYER'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'BAKI'>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [sharingInvoiceId, setSharingInvoiceId] = useState<string | null>(null);
  const [waModalInvoice, setWaModalInvoice] = useState<InvoiceDetailRecord | null>(null);
  const [waModalResult, setWaModalResult] = useState<WhatsAppPdfShareResult | null>(null);
  const [shareFeedback, setShareFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
    pdfPath?: string | null;
  } | null>(null);

  const handleSavePdf = async (invoiceOrId: InvoiceDetailRecord | string) => {
    const targetId = typeof invoiceOrId === 'string' ? invoiceOrId : invoiceOrId.id;
    if (sharingInvoiceId) return;
    setSharingInvoiceId(targetId);
    setShareFeedback(null);
    try {
      const detail =
        typeof invoiceOrId === 'string'
          ? await dbService.getInvoiceDetail(activeUserId, invoiceOrId)
          : invoiceOrId;
      const res = await saveInvoicePdf(detail, profile);
      setShareFeedback({
        kind: 'ok',
        text: `${t.invoices.pdfSavedNote} ${res.pdfPath}`,
        pdfPath: res.pdfPath,
      });
    } catch (err) {
      setShareFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.invoices.whatsappError,
      });
    } finally {
      setSharingInvoiceId(null);
    }
  };

  const handleWhatsAppShare = async (invoiceOrId: InvoiceDetailRecord | string) => {
    const targetId = typeof invoiceOrId === 'string' ? invoiceOrId : invoiceOrId.id;
    if (sharingInvoiceId) return;
    setSharingInvoiceId(targetId);
    setShareFeedback(null);
    try {
      const detail =
        typeof invoiceOrId === 'string'
          ? await dbService.getInvoiceDetail(activeUserId, invoiceOrId)
          : invoiceOrId;
      const res = await shareInvoiceOnWhatsApp(detail, profile);
      setWaModalInvoice(detail);
      setWaModalResult(res);
      setShareFeedback({
        kind: 'ok',
        text: t.invoices.whatsappOpenedNote,
        pdfPath: res.pdfPath,
      });
    } catch (err) {
      setShareFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.invoices.whatsappError,
      });
    } finally {
      setSharingInvoiceId(null);
    }
  };

  const filters = useMemo(
    () => ({
      partyType: partyFilter,
      paymentStatus: statusFilter,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      searchQuery: searchQuery.trim() || undefined,
    }),
    [partyFilter, statusFilter, startDate, endDate, searchQuery],
  );

  const { data: invoices = [], isLoading, isError, error, refetch } = useInvoices(
    activeUserId,
    filters,
  );
  const { data: invoiceDetail, isLoading: loadingDetail } = useInvoiceDetail(
    activeUserId,
    selectedInvoiceId,
  );

  const totals = useMemo(() => {
    let billed = 0;
    let jama = 0;
    let baki = 0;
    for (const inv of invoices) {
      billed += inv.totalAmount;
      jama += inv.paidAmount;
      baki += inv.remainingAmount;
    }
    return { billed, jama, baki };
  }, [invoices]);

  const currentIdx = useMemo(
    () => (selectedInvoiceId ? invoices.findIndex((i) => i.id === selectedInvoiceId) : -1),
    [invoices, selectedInvoiceId],
  );

  const prevInvoiceId = currentIdx > 0 ? invoices[currentIdx - 1]?.id ?? null : null;
  const nextInvoiceId =
    currentIdx >= 0 && currentIdx < invoices.length - 1
      ? invoices[currentIdx + 1]?.id ?? null
      : null;

  // Detail View
  if (selectedInvoiceId) {
    return (
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={closeInvoiceDetail}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--shayona-surface-subtle)]"
          >
            <ArrowLeft className="h-4 w-4" />
            {t.invoices.backToList}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {invoices.length > 1 && (
              <div className="inline-flex rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-0.5">
                <button
                  type="button"
                  disabled={!prevInvoiceId}
                  onClick={() => prevInvoiceId && openInvoiceDetail(prevInvoiceId)}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold disabled:opacity-40 hover:bg-[var(--shayona-surface-subtle)]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {t.invoices.prevInvoice}
                </button>
                <button
                  type="button"
                  disabled={!nextInvoiceId}
                  onClick={() => nextInvoiceId && openInvoiceDetail(nextInvoiceId)}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold disabled:opacity-40 hover:bg-[var(--shayona-surface-subtle)]"
                >
                  {t.invoices.nextInvoice}
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {invoiceDetail && invoiceDetail.remainingAmount > 0 && (
              <button
                type="button"
                onClick={() => setShowPaymentModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-jama)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                <IndianRupee className="h-3.5 w-3.5" />
                {t.invoices.recordPaymentBtn}
              </button>
            )}

            {invoiceDetail && (
              <>
                <button
                  type="button"
                  disabled={sharingInvoiceId === invoiceDetail.id}
                  onClick={() => void handleSavePdf(invoiceDetail)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--shayona-text)] hover:bg-[var(--shayona-surface-subtle)] disabled:opacity-50 cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  {sharingInvoiceId === invoiceDetail.id
                    ? t.invoices.savingPdf
                    : t.invoices.savePdfBtn}
                </button>
                <button
                  type="button"
                  disabled={sharingInvoiceId === invoiceDetail.id}
                  onClick={() => void handleWhatsAppShare(invoiceDetail)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#16a34a] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#15803d] disabled:opacity-50 cursor-pointer"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  {sharingInvoiceId === invoiceDetail.id
                    ? t.invoices.whatsappSending
                    : t.invoices.whatsappShareBtn}
                </button>
                <button
                  type="button"
                  onClick={() => onPrintInvoice(invoiceDetail)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {t.invoices.printInvoiceBtn}
                </button>
              </>
            )}
          </div>
        </div>

        {shareFeedback && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2 text-xs font-semibold ${
              shareFeedback.kind === 'ok'
                ? 'border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)]'
                : 'border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] text-[var(--shayona-baki)]'
            }`}
          >
            <span>{shareFeedback.text}</span>
            {shareFeedback.pdfPath && (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void openSavedInvoicePdf(shareFeedback.pdfPath!)}
                  className="rounded border border-current px-2.5 py-0.5 text-[11px] font-bold hover:opacity-80 cursor-pointer"
                >
                  {t.invoices.openPdfBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void revealSavedInvoicePdf(shareFeedback.pdfPath!)}
                  className="rounded border border-current px-2.5 py-0.5 text-[11px] font-bold hover:opacity-80 cursor-pointer"
                >
                  {t.invoices.whatsappShowPdfBtn}
                </button>
              </div>
            )}
          </div>
        )}

        {loadingDetail || !invoiceDetail ? (
          <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-8 text-center text-sm text-[var(--shayona-text-secondary)]">
            {t.common.loading}
          </div>
        ) : (
          <>
            {/* Invoice Header Summary Card */}
            <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl font-bold">#{invoiceDetail.invoiceNumber}</h1>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        invoiceDetail.remainingAmount > 0
                          ? 'bg-[var(--shayona-baki-bg)] text-[var(--shayona-baki)]'
                          : 'bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)]'
                      }`}
                    >
                      {invoiceDetail.remainingAmount > 0
                        ? t.common.statusBaki
                        : t.common.statusPaid}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                    <button
                      type="button"
                      onClick={() =>
                        invoiceDetail.partyType === 'BUYER'
                          ? openBuyerDetail(invoiceDetail.partyId)
                          : openCustomerDetail(invoiceDetail.partyId)
                      }
                      className="font-semibold text-[var(--shayona-accent)] hover:underline"
                    >
                      {invoiceDetail.partyName}
                    </button>
                    <span className="rounded bg-[var(--shayona-surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--shayona-text-secondary)]">
                      {invoiceDetail.partyType === 'BUYER'
                        ? t.common.buyerBadge
                        : t.common.customerBadge}
                    </span>
                    {invoiceDetail.partyPhone && (
                      <span className="text-[var(--shayona-text-secondary)]">
                        · {formatPhoneDisplay(invoiceDetail.partyPhone)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-right text-xs text-[var(--shayona-text-secondary)]">
                  <div>{t.invoices.date}</div>
                  <div className="text-sm font-bold text-[var(--shayona-text)]">
                    {invoiceDetail.invoiceDate}
                  </div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-3">
                  <div className="text-xs text-[var(--shayona-text-secondary)]">
                    {t.billing.grandTotal}
                  </div>
                  <div className="mt-1 text-lg font-extrabold tabular-nums">
                    {formatCurrency(invoiceDetail.totalAmount)}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] p-3">
                  <div className="text-xs text-[var(--shayona-jama)]">{t.invoices.jama}</div>
                  <div className="mt-1 text-lg font-extrabold text-[var(--shayona-jama)] tabular-nums">
                    {formatCurrency(invoiceDetail.paidAmount)}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-3">
                  <div className="text-xs text-[var(--shayona-baki)]">{t.invoices.baki}</div>
                  <div className="mt-1 text-lg font-extrabold text-[var(--shayona-baki)] tabular-nums">
                    {formatCurrency(invoiceDetail.remainingAmount)}
                  </div>
                </div>
              </div>

              {invoiceDetail.notes && (
                <div className="mt-3 text-xs text-[var(--shayona-text-secondary)]">
                  <span className="font-semibold">{t.receipt.printNotes}: </span>
                  {invoiceDetail.notes}
                </div>
              )}
            </section>

            {/* Line Items Table */}
            <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
              <h2 className="text-sm font-bold mb-3">
                {t.invoices.itemsTitle} ({invoiceDetail.items.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--shayona-border)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                      <th className="py-2 pr-3 w-12">#</th>
                      <th className="py-2 pr-3">{t.billing.colItem}</th>
                      <th className="py-2 pr-3 text-right">{t.billing.colQty}</th>
                      <th className="py-2 pr-3 text-right">{t.billing.colRate}</th>
                      <th className="py-2 text-right">{t.billing.colAmount}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--shayona-border)]">
                    {invoiceDetail.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3 text-[var(--shayona-text-secondary)]">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 pr-3 font-medium">{item.itemName}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{item.quantity}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">
                          {formatCurrency(item.rate)}
                        </td>
                        <td className="py-2.5 text-right font-semibold tabular-nums">
                          {formatCurrency(item.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Payment History Table */}
            <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold">
                  {t.invoices.paymentHistory} ({invoiceDetail.payments.length})
                </h2>
              </div>
              {invoiceDetail.payments.length === 0 ? (
                <p className="text-sm text-[var(--shayona-text-secondary)]">
                  {t.invoices.noPaymentsYet}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--shayona-border)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                        <th className="py-2 pr-4">{t.invoices.date}</th>
                        <th className="py-2 pr-4">{t.receipt.printNotes}</th>
                        <th className="py-2 text-right">{t.invoices.jama}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--shayona-border)]">
                      {invoiceDetail.payments.map((pay) => (
                        <tr key={pay.id}>
                          <td className="py-2.5 pr-4">{pay.paymentDate}</td>
                          <td className="py-2.5 pr-4 text-[var(--shayona-text-secondary)]">
                            {pay.notes ?? '—'}
                          </td>
                          <td className="py-2.5 text-right font-bold text-[var(--shayona-jama)] tabular-nums">
                            +{formatCurrency(pay.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {showPaymentModal && (
              <RecordPaymentModal
                invoice={invoiceDetail}
                onClose={() => setShowPaymentModal(false)}
              />
            )}

            <WhatsAppPdfShareModal
              open={Boolean(waModalInvoice && waModalResult)}
              invoice={waModalInvoice}
              profile={profile}
              shareResult={waModalResult}
              onClose={() => {
                setWaModalInvoice(null);
                setWaModalResult(null);
              }}
            />
          </>
        )}
      </div>
    );
  }

  // List View
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-5 py-4">
        <div>
          <h1 className="text-lg font-bold">{t.invoices.title}</h1>
          <p className="text-xs text-[var(--shayona-text-secondary)]">{t.invoices.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span className="text-[var(--shayona-text-secondary)]">{t.invoices.summaryBilled}: </span>
            <span className="font-bold tabular-nums">{formatCurrency(totals.billed)}</span>
          </div>
          <div>
            <span className="text-[var(--shayona-jama)]">{t.invoices.summaryJama}: </span>
            <span className="font-bold text-[var(--shayona-jama)] tabular-nums">
              {formatCurrency(totals.jama)}
            </span>
          </div>
          <div>
            <span className="text-[var(--shayona-baki)]">{t.invoices.summaryBaki}: </span>
            <span className="font-bold text-[var(--shayona-baki)] tabular-nums">
              {formatCurrency(totals.baki)}
            </span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <Card padding="sm" className="grid grid-cols-1 gap-3 p-4 md:grid-cols-12">
        <div className="md:col-span-4 relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--shayona-text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.invoices.searchPlaceholder}
            className="w-full rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-input)] pl-9 pr-3 py-2 text-xs text-[var(--shayona-text)] placeholder:text-[var(--shayona-text-muted)]"
          />
        </div>

        <div className="md:col-span-2">
          <Dropdown
            size="sm"
            ariaLabel={t.invoices.allParties}
            value={partyFilter}
            options={[
              { value: 'ALL', label: t.invoices.allParties },
              { value: 'CUSTOMER', label: t.invoices.customersOnly },
              { value: 'BUYER', label: t.invoices.buyersOnly },
            ]}
            onChange={(val) => setPartyFilter(val as 'ALL' | 'CUSTOMER' | 'BUYER')}
          />
        </div>

        <div className="md:col-span-2">
          <Dropdown
            size="sm"
            ariaLabel={t.invoices.allStatuses}
            value={statusFilter}
            options={[
              { value: 'ALL', label: t.invoices.allStatuses },
              { value: 'BAKI', label: t.invoices.bakiOnly },
              { value: 'PAID', label: t.invoices.paidOnly },
            ]}
            onChange={(val) => setStatusFilter(val as 'ALL' | 'PAID' | 'BAKI')}
          />
        </div>

        <div className="md:col-span-4 flex flex-wrap items-center gap-2">
          <DateRangePicker
            startDate={startDate}
            endDate={endDate}
            startLabel={t.invoices.fromDate}
            endLabel={t.invoices.toDate}
            onChange={(s, e) => {
              setStartDate(s);
              setEndDate(e);
            }}
            className="flex-1"
          />
          {(searchQuery || partyFilter !== 'ALL' || statusFilter !== 'ALL' || startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setPartyFilter('ALL');
                setStatusFilter('ALL');
                setStartDate('');
                setEndDate('');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--shayona-border)] px-2.5 py-2 text-xs font-medium hover:bg-[var(--shayona-surface-subtle)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.invoices.clearFilters}
            </button>
          )}
        </div>
      </Card>

      {shareFeedback && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2 text-xs font-semibold ${
            shareFeedback.kind === 'ok'
              ? 'border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)]'
              : 'border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] text-[var(--shayona-baki)]'
          }`}
        >
          <span>{shareFeedback.text}</span>
          {shareFeedback.pdfPath && (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => void openSavedInvoicePdf(shareFeedback.pdfPath!)}
                className="rounded border border-current px-2.5 py-0.5 text-[11px] font-bold hover:opacity-80 cursor-pointer"
              >
                {t.invoices.openPdfBtn}
              </button>
              <button
                type="button"
                onClick={() => void revealSavedInvoicePdf(shareFeedback.pdfPath!)}
                className="rounded border border-current px-2.5 py-0.5 text-[11px] font-bold hover:opacity-80 cursor-pointer"
              >
                {t.invoices.whatsappShowPdfBtn}
              </button>
            </div>
          )}
        </div>
      )}

      {isError ? (
        <div className="rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-5 text-sm text-[var(--shayona-baki)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            <span>{error instanceof Error ? error.message : 'Failed to load invoices.'}</span>
          </div>
          <button type="button" onClick={() => void refetch()} className="font-semibold underline">
            {t.common.retry}
          </button>
        </div>
      ) : isLoading ? (
        <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-10 text-center text-sm text-[var(--shayona-text-secondary)]">
          {t.common.loading}
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-12 text-center">
          <ReceiptText className="mx-auto h-10 w-10 text-[var(--shayona-text-muted)]" />
          <h2 className="mt-3 text-base font-bold">{t.invoices.emptyTitle}</h2>
          <p className="mt-1 text-xs text-[var(--shayona-text-secondary)]">
            {t.invoices.emptySubtitle}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)]">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                <th className="px-4 py-3">{t.invoices.invoiceNumber}</th>
                <th className="px-4 py-3">{t.invoices.party}</th>
                <th className="px-4 py-3">{t.invoices.date}</th>
                <th className="px-4 py-3 text-right">{t.invoices.total}</th>
                <th className="px-4 py-3 text-right">{t.invoices.jama}</th>
                <th className="px-4 py-3 text-right">{t.invoices.baki}</th>
                <th className="px-4 py-3 text-center">{t.invoices.status}</th>
                <th className="px-4 py-3 text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--shayona-border)]">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-[var(--shayona-surface-subtle)]">
                  <td className="px-4 py-3 font-bold">
                    <button
                      type="button"
                      onClick={() => openInvoiceDetail(inv.id)}
                      className="text-[var(--shayona-accent)] hover:underline"
                    >
                      #{inv.invoiceNumber}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium">{inv.partyName}</span>
                      <span className="rounded bg-[var(--shayona-surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--shayona-text-secondary)]">
                        {inv.partyType === 'BUYER'
                          ? t.common.buyerBadge
                          : t.common.customerBadge}
                      </span>
                    </div>
                    {inv.partyPhone && (
                      <div className="text-[11px] text-[var(--shayona-text-secondary)]">
                        {formatPhoneDisplay(inv.partyPhone)}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-[var(--shayona-text-secondary)]">
                    {inv.invoiceDate}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatCurrency(inv.totalAmount)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--shayona-jama)] tabular-nums">
                    {formatCurrency(inv.paidAmount)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-bold tabular-nums ${
                      inv.remainingAmount > 0
                        ? 'text-[var(--shayona-baki)]'
                        : 'text-[var(--shayona-jama)]'
                    }`}
                  >
                    {formatCurrency(inv.remainingAmount)}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        inv.remainingAmount > 0
                          ? 'bg-[var(--shayona-baki-bg)] text-[var(--shayona-baki)]'
                          : 'bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)]'
                      }`}
                    >
                      {inv.remainingAmount > 0 ? t.common.statusBaki : t.common.statusPaid}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={sharingInvoiceId === inv.id}
                        aria-label={`Save #${inv.invoiceNumber} PDF`}
                        title={t.invoices.savePdfBtn}
                        onClick={() => void handleSavePdf(inv.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--shayona-border)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--shayona-surface)] disabled:opacity-50 cursor-pointer"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        disabled={sharingInvoiceId === inv.id}
                        aria-label={`Send #${inv.invoiceNumber} on WhatsApp`}
                        title={t.invoices.whatsappShareBtn}
                        onClick={() => void handleWhatsAppShare(inv.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#16a34a]/40 bg-[#16a34a]/10 px-2.5 py-1 text-xs font-semibold text-[#16a34a] dark:text-[#4ade80] hover:bg-[#16a34a]/20 disabled:opacity-50 cursor-pointer"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>WhatsApp PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openInvoiceDetail(inv.id)}
                        className="rounded-lg border border-[var(--shayona-border)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--shayona-surface)] cursor-pointer"
                      >
                        {t.common.viewDetail}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <WhatsAppPdfShareModal
        open={Boolean(waModalInvoice && waModalResult)}
        invoice={waModalInvoice}
        profile={profile}
        shareResult={waModalResult}
        onClose={() => {
          setWaModalInvoice(null);
          setWaModalResult(null);
        }}
      />
    </div>
  );
}

import { formatCurrency } from '@/domain/currency';
import { buildPrintableInvoiceModel } from '@/domain/invoicePrint';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';

interface PrintableInvoiceSheetProps {
  invoice: InvoiceDetailRecord;
  profile: ShopProfile | null;
}

/**
 * Dedicated A4 portrait customer-facing printed invoice.
 * Strictly English-only labels, numerical currency totals, and English amount in words.
 * Never renders Gujarati UI translations, modal chrome, or navigation controls.
 */
export function PrintableInvoiceSheet({ invoice, profile }: PrintableInvoiceSheetProps) {
  const model = buildPrintableInvoiceModel(invoice, profile, 'en');

  return (
    <div className="print-invoice-sheet mx-auto max-w-[780px] border-2 border-black bg-white p-6 text-black">
      {/* Header Title */}
      <div className="border-b-2 border-black pb-2 mb-4 text-center">
        <div className="text-xl font-extrabold tracking-wider uppercase">{model.title}</div>
      </div>

      {/* Shop Header & Invoice Meta */}
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="w-3/5">
          <div className="text-lg font-extrabold uppercase tracking-tight">{model.shopName}</div>
          <div className="text-xs font-medium text-neutral-700">{model.subtitle}</div>
          {model.shopPhone && (
            <div className="mt-1 text-xs font-semibold text-neutral-800">
              Mobile: {model.shopPhone}
            </div>
          )}
          {model.shopAddress && (
            <div className="mt-0.5 text-xs text-neutral-800 whitespace-pre-line">
              {model.shopAddress}
            </div>
          )}
        </div>

        <div className="w-2/5 text-right space-y-1.5">
          <div>
            <div className="text-[10px] font-bold uppercase text-neutral-600">Invoice No.</div>
            <div className="text-sm font-bold">{model.invoiceNumber}</div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase text-neutral-600">Date</div>
            <div className="text-sm font-bold">{model.formattedDate}</div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase text-neutral-600">
              {model.statusLabel}
            </div>
            <div className="text-xs font-extrabold tracking-wide">{model.statusValue}</div>
          </div>
        </div>
      </div>

      {/* Billed To Box */}
      <div className="border border-black bg-neutral-50 px-3 py-2 mb-4">
        <div className="text-[10px] font-bold uppercase tracking-wide text-neutral-600">
          {model.billedToLabel}
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-sm font-bold">{model.partyName}</div>
          {model.partyPhone && (
            <div className="text-xs text-neutral-700">{model.partyPhone}</div>
          )}
        </div>
      </div>

      {/* Line Items Table */}
      <table className="print-invoice-table w-full border-collapse mb-4 text-xs">
        <thead>
          <tr className="bg-neutral-100">
            <th className="w-[7%] border border-black px-2 py-1.5 text-center font-bold">#</th>
            <th className="w-[45%] border border-black px-2 py-1.5 text-left font-bold">
              Item Description
            </th>
            <th className="w-[14%] border border-black px-2 py-1.5 text-center font-bold">Qty</th>
            <th className="w-[17%] border border-black px-2 py-1.5 text-right font-bold">
              Rate (₹)
            </th>
            <th className="w-[17%] border border-black px-2 py-1.5 text-right font-bold">
              Amount (₹)
            </th>
          </tr>
        </thead>
        <tbody>
          {model.items.map((item) => (
            <tr key={item.index} className="even:bg-neutral-50">
              <td className="border border-neutral-400 px-2 py-1.5 text-center font-semibold">
                {item.index}
              </td>
              <td className="border border-neutral-400 px-2 py-1.5 font-medium">
                {item.description}
              </td>
              <td className="border border-neutral-400 px-2 py-1.5 text-center tabular-nums">
                {item.quantity}
              </td>
              <td className="border border-neutral-400 px-2 py-1.5 text-right tabular-nums">
                {formatCurrency(item.ratePaise)}
              </td>
              <td className="border border-neutral-400 px-2 py-1.5 text-right font-semibold tabular-nums">
                {formatCurrency(item.amountPaise)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Summary: Amount in Words (EN) + Grand Total, Paid Amount, Remaining Balance Due */}
      <div className="print-avoid-break grid grid-cols-12 gap-3 mb-5">
        <div className="col-span-6 border border-black bg-neutral-50 p-3 flex flex-col justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase text-neutral-600">
              {model.amountInWordsLabel}
            </div>
            <div className="mt-1 text-xs font-semibold leading-relaxed">{model.wordsEn}</div>
          </div>
          {model.notes && (
            <div className="mt-2 pt-2 border-t border-neutral-300 text-[11px] text-neutral-700">
              <span className="font-semibold">Notes: </span>
              <span>{model.notes}</span>
            </div>
          )}
        </div>

        <div className="col-span-6 border border-black bg-white">
          <div className="flex items-center justify-between border-b border-neutral-300 px-3 py-2 bg-neutral-100">
            <span className="text-xs font-bold">Grand Total</span>
            <span className="text-sm font-extrabold tabular-nums">
              {formatCurrency(model.grandTotalPaise)}
            </span>
          </div>
          <div className="flex items-center justify-between border-b border-neutral-300 px-3 py-1.5">
            <span className="text-xs font-medium text-neutral-700">Paid Amount</span>
            <span className="text-xs font-bold tabular-nums">
              {formatCurrency(model.paidAmountPaise)}
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-xs font-bold">Remaining Balance Due</span>
            <span className="text-sm font-extrabold tabular-nums">
              {formatCurrency(model.remainingAmountPaise)}
            </span>
          </div>
        </div>
      </div>

      {/* Thank-you & Signatory Footer */}
      <div className="print-avoid-break flex items-end justify-between border-t border-neutral-300 pt-4 gap-4">
        <div className="w-1/2 text-xs font-semibold text-neutral-800">{model.thankYouText}</div>
        <div className="w-1/2 text-right">
          <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 mb-7">
            {model.signatoryLabel}
          </div>
          <div className="text-xs font-bold uppercase">{model.shopName}</div>
        </div>
      </div>
    </div>
  );
}

import { formatCurrency } from '@/domain/currency';
import { buildPrintableInvoiceModel } from '@/domain/invoicePrint';
import { useLanguage } from '@/localization';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';

interface PrintableInvoiceSheetProps {
  invoice: InvoiceDetailRecord;
  profile: ShopProfile | null;
}

/**
 * Clean, A4 customer-facing invoice sheet.
 * Strictly follows Shayona rule: Grand Total + Amount in Words ONLY
 * (NO Jama, Paid Amount, Baki, Remaining Due, Subtotal, or GST).
 */
export function PrintableInvoiceSheet({ invoice, profile }: PrintableInvoiceSheetProps) {
  const { language, t } = useLanguage();
  const model = buildPrintableInvoiceModel(invoice, profile, language);

  return (
    <div className="print-invoice-sheet mx-auto max-w-[780px] border-2 border-black bg-white p-5 text-black">
      {/* Title */}
      <div className="border-b-2 border-black pb-2 mb-3 text-center">
        <div className="text-xl font-extrabold tracking-wider uppercase">{model.title}</div>
      </div>

      {/* Shop Header & Invoice Meta */}
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="w-3/5">
          <div className="text-lg font-extrabold uppercase tracking-tight">{model.shopName}</div>
          <div className="text-xs font-medium text-neutral-700">{model.subtitle}</div>
          {model.shopPhone && (
            <div className="mt-1 text-xs font-semibold text-neutral-800">
              {t.receipt.printMobile}: {model.shopPhone}
            </div>
          )}
          {model.shopAddress && (
            <div className="mt-0.5 text-xs text-neutral-800 whitespace-pre-line">
              {model.shopAddress}
            </div>
          )}
        </div>

        <div className="w-2/5 text-right">
          <div className="text-[11px] font-bold uppercase text-neutral-600">
            {t.receipt.printInvoiceNo}
          </div>
          <div className="text-sm font-bold mb-1.5">{model.invoiceNumber}</div>
          <div className="text-[11px] font-bold uppercase text-neutral-600">
            {t.receipt.printDate}
          </div>
          <div className="text-sm font-bold">{model.formattedDate}</div>
        </div>
      </div>

      {/* Party Box */}
      <div className="border border-black bg-neutral-50 px-3 py-2 mb-4">
        <div className="text-[10px] font-bold uppercase text-neutral-600">{model.partyLabel}</div>
        <div className="text-sm font-bold">{model.partyName}</div>
      </div>

      {/* Line Items Table */}
      <table className="print-invoice-table w-full border-collapse mb-4 text-xs">
        <thead>
          <tr className="bg-neutral-100">
            <th className="w-[7%] border border-black px-2 py-1.5 text-center font-bold">#</th>
            <th className="w-[49%] border border-black px-2 py-1.5 text-left font-bold">
              {t.receipt.printDesc}
            </th>
            <th className="w-[14%] border border-black px-2 py-1.5 text-center font-bold">
              {t.receipt.printQty}
            </th>
            <th className="w-[15%] border border-black px-2 py-1.5 text-right font-bold">
              {t.receipt.printRate}
            </th>
            <th className="w-[15%] border border-black px-2 py-1.5 text-right font-bold">
              {t.receipt.printAmount}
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
              <td className="border border-neutral-400 px-2 py-1.5 text-center">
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

      {/* Summary: Amount in Words & Grand Total ONLY */}
      <div className="print-avoid-break grid grid-cols-12 gap-3 mb-5">
        <div className="col-span-7 border border-black bg-neutral-50 p-2.5">
          <div className="text-[10px] font-bold uppercase text-neutral-600">
            {t.receipt.printAmountWords}
          </div>
          <div className="mt-1 text-xs font-semibold">₹ {model.activeWords}</div>
          <div className="mt-0.5 text-[11px] text-neutral-700">
            {language === 'en' ? model.wordsGu : model.wordsEn}
          </div>
        </div>

        <div className="col-span-5 border border-black bg-neutral-100 p-3 flex items-center justify-between">
          <span className="text-sm font-bold">{t.receipt.printGrandTotal}</span>
          <span className="text-base font-extrabold tabular-nums">
            {formatCurrency(model.grandTotalPaise)}
          </span>
        </div>
      </div>

      {/* Notes & Authorised Signatory */}
      <div className="print-avoid-break flex items-end justify-between pt-4 gap-4">
        <div className="w-1/2 text-xs text-neutral-700">
          {model.notes && (
            <div>
              <span className="font-semibold">{t.receipt.printNotes}: </span>
              <span>{model.notes}</span>
            </div>
          )}
        </div>
        <div className="w-1/2 text-right">
          <div className="text-xs text-neutral-600 mb-7">{model.signatoryLabel}</div>
          <div className="text-xs font-bold uppercase">{model.shopName}</div>
        </div>
      </div>
    </div>
  );
}

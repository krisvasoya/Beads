import { formatCurrency } from '@/domain/currency';
import { buildPrintableInvoiceModel } from '@/domain/invoicePrint';
import { InvoiceDetailRecord, ShopProfile } from '@/types/billing';

interface PrintableInvoiceSheetProps {
  invoice: InvoiceDetailRecord;
  profile: ShopProfile | null;
}

/**
 * Minimal traditional black-and-white A4 portrait shop invoice.
 * Pure white paper background, thin black borders, zero decorative UI or secondary balances.
 */
export function PrintableInvoiceSheet({ invoice, profile }: PrintableInvoiceSheetProps) {
  const model = buildPrintableInvoiceModel(invoice, profile, 'en');

  return (
    <div
      className="print-invoice-sheet mx-auto max-w-[780px] border border-black bg-white p-6 text-black font-serif"
      data-testid="printable-invoice-sheet"
    >
      {/* Top Centered Header */}
      <div className="border-b border-black pb-2.5 mb-4 text-center">
        <div className="text-2xl font-bold tracking-widest uppercase text-black">
          {model.title}
        </div>
      </div>

      {/* Shop Identity (Left) & Invoice Meta (Right) */}
      <div className="flex items-start justify-between gap-6 mb-4">
        <div className="min-w-0 flex-1">
          <div className="text-base font-bold uppercase tracking-wide text-black">
            {model.shopName}
          </div>
          {model.shopPhone && (
            <div className="mt-1 text-xs text-black">{model.shopPhone}</div>
          )}
          {model.shopAddress && (
            <div className="mt-0.5 text-xs text-black whitespace-pre-line break-words">
              {model.shopAddress}
            </div>
          )}
        </div>

        <div className="shrink-0 text-right space-y-1.5">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-black">
              INVOICE NO.
            </div>
            <div className="text-sm font-bold text-black">{model.invoiceNumber}</div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-black">DATE</div>
            <div className="text-sm font-bold text-black">{model.formattedDate}</div>
          </div>
        </div>
      </div>

      {/* Billed To Box */}
      <div className="border border-black bg-white px-3 py-2 mb-4">
        <div className="text-[10px] font-bold uppercase tracking-wider text-black">
          {model.billedToLabel}
        </div>
        <div className="mt-0.5 text-sm font-bold text-black break-words">{model.partyName}</div>
      </div>

      {/* Bill Items Table */}
      <table className="print-invoice-table w-full border-collapse mb-4 text-xs text-black bg-white">
        <thead>
          <tr>
            <th className="w-[7%] border border-black px-2 py-1.5 text-center font-bold">#</th>
            <th className="w-[45%] border border-black px-2 py-1.5 text-left font-bold">
              Item Description
            </th>
            <th className="w-[12%] border border-black px-2 py-1.5 text-center font-bold">Qty</th>
            <th className="w-[18%] border border-black px-2 py-1.5 text-right font-bold">
              Rate (₹)
            </th>
            <th className="w-[18%] border border-black px-2 py-1.5 text-right font-bold">
              Amount (₹)
            </th>
          </tr>
        </thead>
        <tbody>
          {model.items.map((item) => (
            <tr key={item.index} className="print-avoid-break">
              <td className="border border-black px-2 py-1.5 text-center align-top">
                {item.index}
              </td>
              <td className="border border-black px-2 py-1.5 break-words align-top">
                {item.description}
              </td>
              <td className="border border-black px-2 py-1.5 text-center tabular-nums whitespace-nowrap align-top">
                {item.quantity}
              </td>
              <td className="border border-black px-2 py-1.5 text-right tabular-nums whitespace-nowrap align-top">
                {formatCurrency(item.ratePaise)}
              </td>
              <td className="border border-black px-2 py-1.5 text-right font-bold tabular-nums whitespace-nowrap align-top">
                {formatCurrency(item.amountPaise)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Right-Aligned Bordered Total Box */}
      <div className="print-avoid-break flex justify-end">
        <table className="border-collapse text-sm text-black bg-white">
          <tbody>
            <tr>
              <td className="border border-black px-4 py-2 font-bold uppercase tracking-wide whitespace-nowrap">
                {model.totalLabel}
              </td>
              <td className="border border-black px-5 py-2 text-right font-bold tabular-nums whitespace-nowrap min-w-[150px]">
                {formatCurrency(model.grandTotalPaise)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

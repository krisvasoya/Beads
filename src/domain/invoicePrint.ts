import { amountInWords } from './numberToWords';
import { formatPhoneDisplay } from './phone';
import { AppLanguage, InvoiceDetailRecord, ShopProfile } from '@/types/billing';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatInvoiceDate(dateString: string): string {
  const parts = dateString.split('-');
  if (parts.length === 3) {
    const year = parts[0];
    const monthIndex = parseInt(parts[1] ?? '', 10) - 1;
    const day = (parts[2] ?? '').padStart(2, '0');
    const month = SHORT_MONTHS[monthIndex] ?? parts[1] ?? '';
    return `${day} ${month} ${year}`;
  }
  return dateString;
}

export interface PrintableInvoiceModel {
  title: string;
  subtitle: string;
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  invoiceNumber: string;
  formattedDate: string;
  partyLabel: string;
  partyName: string;
  items: {
    index: number;
    description: string;
    quantity: number;
    ratePaise: number;
    amountPaise: number;
  }[];
  grandTotalPaise: number;
  wordsEn: string;
  wordsGu: string;
  activeWords: string;
  notes: string;
  signatoryLabel: string;
}

/**
 * Builds customer-facing printable invoice data strictly following Shayona rules:
 * Grand Total + Amount in Words ONLY (zero Jama, Paid, Baki, Remaining Due, Subtotal, or GST).
 */
export function buildPrintableInvoiceModel(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
  language: AppLanguage,
): PrintableInvoiceModel {
  const isGu = language === 'gu';
  const grandTotalRupees = invoice.totalAmount / 100;
  const wordsEn = amountInWords(grandTotalRupees, 'en');
  const wordsGu = amountInWords(grandTotalRupees, 'gu');

  return {
    title: isGu ? 'ઇનવોઇસ (INVOICE)' : 'INVOICE',
    subtitle: isGu ? 'હોલસેલ અને રિટેલ કાઉન્ટર બિલિંગ' : 'Wholesale & Retail Counter Billing',
    shopName: (profile?.shopName || 'Shayona Enterprise').trim(),
    shopPhone: profile?.phone ? formatPhoneDisplay(profile.phone) : '',
    shopAddress: (profile?.address || '').trim(),
    invoiceNumber: invoice.invoiceNumber,
    formattedDate: formatInvoiceDate(invoice.invoiceDate),
    partyLabel:
      invoice.partyType === 'CUSTOMER'
        ? isGu
          ? 'ગ્રાહક (CUSTOMER)'
          : 'CUSTOMER'
        : isGu
          ? 'વેપારી (BUYER)'
          : 'BUYER',
    partyName: invoice.partyName,
    items: invoice.items.map((item, idx) => ({
      index: idx + 1,
      description: item.itemName,
      quantity: item.quantity,
      ratePaise: item.rate,
      amountPaise: item.amount,
    })),
    grandTotalPaise: invoice.totalAmount,
    wordsEn,
    wordsGu,
    activeWords: isGu ? wordsGu : wordsEn,
    notes: (invoice.notes || '').trim(),
    signatoryLabel: isGu ? 'સહી / સિક્કો' : 'Authorised Signatory',
  };
}

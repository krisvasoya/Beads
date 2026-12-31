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
  billedToLabel: string;
  partyName: string;
  partyPhone: string;
  statusLabel: string;
  statusValue: 'PAID' | 'BAKI DUE';
  items: {
    index: number;
    description: string;
    quantity: number;
    ratePaise: number;
    amountPaise: number;
  }[];
  grandTotalPaise: number;
  paidAmountPaise: number;
  remainingAmountPaise: number;
  wordsEn: string;
  amountInWordsLabel: string;
  notes: string;
  thankYouText: string;
  signatoryLabel: string;
}

/**
 * Builds the customer-facing printable invoice view model.
 * Strictly English-only regardless of active application UI language.
 */
export function buildPrintableInvoiceModel(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
  _appLanguage?: AppLanguage,
): PrintableInvoiceModel {
  void _appLanguage;
  const grandTotalRupees = invoice.totalAmount / 100;
  const wordsEn = amountInWords(grandTotalRupees, 'en');

  return {
    title: 'INVOICE',
    subtitle: 'Wholesale & Retail Counter Billing',
    shopName: (profile?.shopName || 'Shayona Enterprise').trim(),
    shopPhone: profile?.phone ? formatPhoneDisplay(profile.phone) : '',
    shopAddress: (profile?.address || '').trim(),
    invoiceNumber: invoice.invoiceNumber,
    formattedDate: formatInvoiceDate(invoice.invoiceDate),
    billedToLabel: 'BILLED TO',
    partyName: invoice.partyName,
    partyPhone: invoice.partyPhone ? formatPhoneDisplay(invoice.partyPhone) : '',
    statusLabel: 'Status',
    statusValue: invoice.remainingAmount <= 0 ? 'PAID' : 'BAKI DUE',
    items: invoice.items.map((item, idx) => ({
      index: idx + 1,
      description: item.itemName,
      quantity: item.quantity,
      ratePaise: item.rate,
      amountPaise: item.amount,
    })),
    grandTotalPaise: invoice.totalAmount,
    paidAmountPaise: invoice.paidAmount,
    remainingAmountPaise: invoice.remainingAmount,
    wordsEn,
    amountInWordsLabel: 'Amount in Words (EN)',
    notes: (invoice.notes || '').trim(),
    thankYouText: 'Thank you for your business!',
    signatoryLabel: 'AUTHORIZED SIGNATORY',
  };
}

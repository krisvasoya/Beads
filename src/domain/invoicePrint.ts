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
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  invoiceNumber: string;
  formattedDate: string;
  billedToLabel: string;
  partyName: string;
  items: {
    index: number;
    description: string;
    quantity: number;
    ratePaise: number;
    amountPaise: number;
  }[];
  totalLabel: string;
  grandTotalPaise: number;
}

function resolveInvoiceShopHeading(profile: ShopProfile | null): string {
  const raw = (profile?.shopName || '').trim();
  if (!raw || raw.toLowerCase() === 'shayona enterprise') {
    return 'SHAYONA BEADS';
  }
  return raw.toUpperCase();
}

/**
 * Builds the minimal customer-facing printed A4 invoice view model.
 * Strictly black-and-white English-only output displaying essential billing details:
 * Header, Shop identity, Invoice No./Date, Billed To customer name, itemized table, and TOTAL.
 */
export function buildPrintableInvoiceModel(
  invoice: InvoiceDetailRecord,
  profile: ShopProfile | null,
  _appLanguage?: AppLanguage,
): PrintableInvoiceModel {
  void _appLanguage;

  return {
    title: 'INVOICE',
    shopName: resolveInvoiceShopHeading(profile),
    shopPhone: profile?.phone ? formatPhoneDisplay(profile.phone) : '',
    shopAddress: (profile?.address || '').trim(),
    invoiceNumber: invoice.invoiceNumber,
    formattedDate: formatInvoiceDate(invoice.invoiceDate),
    billedToLabel: 'BILLED TO',
    partyName: invoice.partyName,
    items: invoice.items.map((item, idx) => ({
      index: idx + 1,
      description: item.itemName,
      quantity: item.quantity,
      ratePaise: item.rate,
      amountPaise: item.amount,
    })),
    totalLabel: 'TOTAL',
    grandTotalPaise: invoice.totalAmount,
  };
}

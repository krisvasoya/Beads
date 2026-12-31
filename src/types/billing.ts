export type AppLanguage = 'en' | 'gu';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface ShopProfile {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  shopName: string;
  address: string | null;
  language: AppLanguage;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateShopProfileInput {
  shopName: string;
  phone: string | null;
  address: string | null;
  language?: AppLanguage;
}

export interface CustomerSummary {
  id: string;
  userId: string;
  name: string;
  phone: string | null;
  address: string | null;
  totalBills: number;
  totalAmount: number;
  totalJama: number;
  totalBaki: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerInvoiceRow {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  notes: string | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  invoiceId: string;
  invoiceNumber: string;
  amount: number;
  paymentDate: string;
  notes: string | null;
  createdAt: string;
}

export interface CustomerDetail {
  customer: CustomerSummary;
  invoices: CustomerInvoiceRow[];
  payments: PaymentRecord[];
}

export interface CustomerInput {
  name: string;
  phone: string | null;
  address: string | null;
}

export interface ProductRecord {
  id: string;
  userId: string;
  name: string;
  unit: string;
  sellingRate: number; // in paise
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductInput {
  name: string;
  unit: string;
  sellingRate: number; // in paise
  description: string | null;
}

export interface InvoiceItemInput {
  itemName: string;
  quantity: number;
  rate: number; // in paise
}

export interface CreateInvoiceInput {
  id: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string | null;
  walkInCustomerName: string | null;
  walkInCustomerPhone: string | null;
  items: InvoiceItemInput[];
  paidAmount: number; // in paise
  notes: string | null;
}

export interface InvoiceItemRecord {
  id: string;
  invoiceId: string;
  itemName: string;
  quantity: number;
  rate: number; // in paise
  amount: number; // in paise
  createdAt: string;
}

export interface InvoiceDetailRecord {
  id: string;
  userId: string;
  invoiceNumber: string;
  partyType: 'CUSTOMER' | 'BUYER';
  partyId: string;
  partyName: string;
  partyPhone: string | null;
  invoiceDate: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  notes: string | null;
  items: InvoiceItemRecord[];
  payments: PaymentRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface DbStatusInfo {
  dbPath: string;
  appliedMigrations: number[];
  foreignKeysEnabled: boolean;
}

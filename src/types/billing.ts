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

export type PartyType = 'CUSTOMER' | 'BUYER';

export interface CreateInvoiceInput {
  id: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  partyType?: PartyType;
  partyId?: string | null;
  customerId: string | null;
  walkInCustomerName: string | null;
  walkInCustomerPhone: string | null;
  items: InvoiceItemInput[];
  paidAmount: number; // in paise
  notes: string | null;
}

export interface InvoiceSummary {
  id: string;
  userId: string;
  invoiceNumber: string;
  partyType: PartyType;
  partyId: string;
  partyName: string;
  partyPhone: string | null;
  invoiceDate: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceFilters {
  partyType?: 'ALL' | PartyType;
  paymentStatus?: 'ALL' | 'PAID' | 'BAKI';
  startDate?: string;
  endDate?: string;
  searchQuery?: string;
}

export interface BuyerSummary {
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

export interface BuyerDetail {
  buyer: BuyerSummary;
  invoices: CustomerInvoiceRow[];
  payments: PaymentRecord[];
}

export interface BuyerInput {
  name: string;
  phone: string | null;
  address: string | null;
}

export interface RecordPaymentInput {
  id?: string | null;
  invoiceId: string;
  amount: number; // in paise
  paymentDate: string;
  notes: string | null;
}

export interface ExpenseRecord {
  id: string;
  userId: string;
  expenseDate: string;
  amount: number; // in paise
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseInput {
  expenseDate: string;
  amount: number; // in paise
}

export interface RecentPaymentRow {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  partyType: PartyType;
  partyName: string;
  amount: number;
  paymentDate: string;
  notes: string | null;
  createdAt: string;
}

export interface DashboardSummary {
  totalBilledPaise: number;
  totalJamaPaise: number;
  totalBakiPaise: number;
  totalExpensesPaise: number;
  totalInvoicesCount: number;
  paidTransactionsCount: number;
  pendingInvoicesCount: number;
  recentInvoices: InvoiceSummary[];
  recentPayments: RecentPaymentRow[];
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
  integrityOk: boolean;
  dbSizeBytes: number;
  schemaVersion: number;
}

export interface LocalOperatorInfo {
  id: string;
  username: string;
  displayName: string;
  role: 'OWNER' | 'STAFF';
  createdAt: string;
}

export interface LocalAuthStatus {
  appLockEnabled: boolean;
  hasOwner: boolean;
  operators: LocalOperatorInfo[];
}

export interface BackupRecordCounts {
  profiles: number;
  customers: number;
  buyers: number;
  products: number;
  invoices: number;
  invoiceItems: number;
  payments: number;
  expenses: number;
}

export interface BackupDestinationInfo {
  label: string;
  path: string;
  destinationType: string;
  isRemovable: boolean;
  writable: boolean;
}

export interface BackupHistoryRecord {
  id: string;
  backupPath: string;
  destinationType: string;
  triggerType: string;
  formatVersion: string;
  fileSizeBytes: number;
  sha256Hex: string;
  schemaVersion: number;
  verified: boolean;
  status: string;
  errorMessage: string | null;
  createdAt: string;
}

export interface BackupInspection {
  valid: boolean;
  filePath: string;
  formatVersion: string;
  schemaVersion: number;
  createdAt: string;
  fileSizeBytes: number;
  checksumSha256: string;
  checksumMatch: boolean;
  recordCounts: BackupRecordCounts;
  error: string | null;
}

export interface BackupStatusSummary {
  dbPath: string;
  defaultBackupDir: string;
  lastSuccessfulBackup: BackupHistoryRecord | null;
  totalVerifiedBackups: number;
  backupReminderDue: boolean;
  integrityOk: boolean;
  dbSizeBytes: number;
  schemaVersion: number;
}

export interface RestoreResult {
  preRestoreBackupPath: string;
  restoredCounts: BackupRecordCounts;
  integrityOk: boolean;
  restoredAt: string;
}

export interface DiscoveredBackupFile {
  filePath: string;
  fileName: string;
  destinationType: string;
  fileSizeBytes: number;
  createdAt: string;
  valid: boolean;
  error: string | null;
}

export interface PairedDeviceSummary {
  id: string;
  deviceName: string;
  prefix: string;
  createdAt: string;
  revokedAt: string | null;
  lastSyncAt: string | null;
  active: boolean;
}

export interface MobileSyncStatus {
  enabled: boolean;
  port: number;
  localIp: string;
  devices: PairedDeviceSummary[];
}

export interface PairNewDeviceResponse {
  device: PairedDeviceSummary;
  token: string;
  qrPayloadJson: string;
  qrSvg: string;
  localIp: string;
  port: number;
}

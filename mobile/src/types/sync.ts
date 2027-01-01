export type PartyType = 'CUSTOMER' | 'BUYER';

export type OutboxEntity =
  | 'customer'
  | 'buyer'
  | 'product'
  | 'expense'
  | 'invoice'
  | 'payment';

export type OutboxAction = 'create' | 'update' | 'delete';

export type OutboxStatus = 'PENDING' | 'IN_FLIGHT' | 'CONFLICT' | 'REJECTED';

export interface ConflictComparison {
  outboxId: string;
  entity: OutboxEntity;
  action: OutboxAction;
  mineSummary: string;
  laptopSummary: string | null;
  laptopUpdatedAt: string | null;
}

export interface DiscardImpact {
  outboxId: string;
  dependentInvoicesCount: number;
  dependentPaymentsCount: number;
  summary: string;
}

export interface OutboxEntryRow {
  id: string;
  entity: OutboxEntity;
  action: OutboxAction;
  entityId: string;
  baseUpdatedAt: string | null;
  payloadJson: string;
  status: OutboxStatus;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PairingQrPayload {
  ip: string;
  port: number;
  token: string;
  prefix: string;
  shopName: string;
}

export interface StoredPairingConfig {
  ip: string;
  port: number;
  prefix: string;
  shopName: string;
  lastSyncAt: string | null;
}

export interface PingResponse {
  ok: boolean;
  prefix: string;
  deviceName: string;
  shopName: string;
  schemaVersion: number;
}

export interface SyncOperationInput {
  opId: string;
  entity: string;
  action: string;
  entityId: string;
  baseUpdatedAt?: string | null;
  payload: Record<string, unknown>;
}

export interface SyncRequest {
  operations: SyncOperationInput[];
}

export interface SyncOperationResult {
  opId: string;
  status: 'applied' | 'conflict' | 'rejected';
  message: string;
}

export interface ShopProfileRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  shopName: string;
  address: string | null;
  language: string;
  createdAt: string;
  updatedAt: string;
}

export interface SnapshotCustomerRow {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SnapshotBuyerRow {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SnapshotProductRow {
  id: string;
  name: string;
  unit: string;
  sellingRate: number;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SnapshotInvoiceRow {
  id: string;
  invoiceNumber: string;
  partyType: string;
  partyId: string;
  invoiceDate: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SnapshotInvoiceItemRow {
  id: string;
  invoiceId: string;
  itemName: string;
  quantity: number;
  rate: number;
  amount: number;
  createdAt: string;
}

export interface SnapshotPaymentRow {
  id: string;
  invoiceId: string;
  amount: number;
  paymentDate: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  outboxStatus?: OutboxStatus | null;
  notOnLaptop?: boolean;
}

export interface SnapshotExpenseRow {
  id: string;
  expenseDate: string;
  amount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SyncSnapshot {
  generatedAt: string;
  profile: ShopProfileRow;
  customers: SnapshotCustomerRow[];
  buyers: SnapshotBuyerRow[];
  products: SnapshotProductRow[];
  invoices: SnapshotInvoiceRow[];
  invoiceItems: SnapshotInvoiceItemRow[];
  payments: SnapshotPaymentRow[];
  expenses: SnapshotExpenseRow[];
}

export interface SyncResponse {
  results: SyncOperationResult[];
  mutated: boolean;
  snapshot: SyncSnapshot;
}

export interface InvoiceListRow extends SnapshotInvoiceRow {
  partyName: string;
  partyPhone: string | null;
  outboxStatus?: OutboxStatus | null;
  notOnLaptop?: boolean;
}

export interface InvoiceDetailData {
  invoice: InvoiceListRow;
  items: SnapshotInvoiceItemRow[];
  payments: SnapshotPaymentRow[];
}

export interface PartySummaryRow {
  id: string;
  partyType: PartyType;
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

export interface PartyPaymentRow extends SnapshotPaymentRow {
  invoiceNumber: string;
}

export interface PartyDetailData {
  party: PartySummaryRow;
  invoices: SnapshotInvoiceRow[];
  payments: PartyPaymentRow[];
}

export interface RecentPaymentView {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  partyType: PartyType;
  partyName: string;
  amount: number;
  paymentDate: string;
  notes: string | null;
  createdAt: string;
  outboxStatus?: OutboxStatus | null;
  notOnLaptop?: boolean;
}

export interface DashboardSummaryData {
  totalBilledPaise: number;
  totalJamaPaise: number;
  totalBakiPaise: number;
  totalExpensesPaise: number;
  totalInvoicesCount: number;
  paidBillsCount: number;
  pendingBillsCount: number;
  customersCount: number;
  buyersCount: number;
  productsCount: number;
  recentInvoices: InvoiceListRow[];
  recentPayments: RecentPaymentView[];
}

export interface PartyFormInput {
  name: string;
  phone?: string | null;
  address?: string | null;
}

export interface ProductFormInput {
  name: string;
  unit: string;
  sellingRate: number;
  description?: string | null;
}

export interface ExpenseFormInput {
  expenseDate: string;
  amount: number;
}

export interface OfflineInvoiceItemInput {
  itemName: string;
  quantity: number;
  rate: number;
}

export interface CreateOfflineInvoiceInput {
  partyMode: 'EXISTING_CUSTOMER' | 'WALK_IN_CUSTOMER' | 'EXISTING_BUYER';
  partyId?: string;
  walkInCustomerName?: string;
  walkInCustomerPhone?: string;
  invoiceDate: string;
  items: OfflineInvoiceItemInput[];
  paidAmount: number;
  notes?: string | null;
}

export interface RecordOfflinePaymentInput {
  invoiceId: string;
  amount: number;
  paymentDate: string;
  notes?: string | null;
}

import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from './runtime';
import { computeLineAmountPaise } from '@/domain/currency';
import {
  BuyerDetail,
  BuyerInput,
  BuyerSummary,
  CreateInvoiceInput,
  CustomerDetail,
  CustomerInput,
  CustomerInvoiceRow,
  CustomerSummary,
  DashboardSummary,
  DbStatusInfo,
  ExpenseInput,
  ExpenseRecord,
  InvoiceDetailRecord,
  InvoiceFilters,
  InvoiceSummary,
  PaymentRecord,
  ProductInput,
  ProductRecord,
  RecentPaymentRow,
  RecordPaymentInput,
  ShopProfile,
  UpdateShopProfileInput,
} from '@/types/billing';

export const DEFAULT_LOCAL_USER_ID = 'local-owner-default';

interface StoredInvoiceRow {
  id: string;
  userId: string;
  invoiceNumber: string;
  partyType: 'CUSTOMER' | 'BUYER';
  partyId: string;
  invoiceDate: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  notes: string | null;
  items: {
    id: string;
    invoiceId: string;
    itemName: string;
    quantity: number;
    rate: number;
    amount: number;
    createdAt: string;
  }[];
  createdAt: string;
  updatedAt: string;
}

interface StoredCustomerRow {
  id: string;
  userId: string;
  name: string;
  phone: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PreviewState {
  profiles: Map<string, ShopProfile>;
  customers: Map<string, StoredCustomerRow>;
  buyers: Map<string, StoredCustomerRow>;
  products: Map<string, ProductRecord>;
  invoices: Map<string, StoredInvoiceRow>;
  payments: Map<string, PaymentRecord>;
  expenses: Map<string, ExpenseRecord>;
  preferences: Map<string, string>;
}

const previewState: PreviewState = {
  profiles: new Map(),
  customers: new Map(),
  buyers: new Map(),
  products: new Map(),
  invoices: new Map(),
  payments: new Map(),
  expenses: new Map(),
  preferences: new Map(),
};

export function resetPreviewStoreForTests(): void {
  previewState.profiles.clear();
  previewState.customers.clear();
  previewState.buyers.clear();
  previewState.products.clear();
  previewState.invoices.clear();
  previewState.payments.clear();
  previewState.expenses.clear();
  previewState.preferences.clear();
}

function nowIso(): string {
  return new Date().toISOString();
}

function cleanOpt(val: string | null | undefined): string | null {
  const trimmed = (val ?? '').trim();
  return trimmed ? trimmed : null;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildPreviewCustomerSummary(c: StoredCustomerRow): CustomerSummary {
  const invs = Array.from(previewState.invoices.values()).filter(
    (inv) => inv.userId === c.userId && inv.partyType === 'CUSTOMER' && inv.partyId === c.id,
  );
  let totalAmount = 0;
  let totalJama = 0;
  let totalBaki = 0;
  for (const inv of invs) {
    totalAmount += inv.totalAmount;
    totalJama += inv.paidAmount;
    totalBaki += inv.remainingAmount;
  }
  return {
    ...c,
    totalBills: invs.length,
    totalAmount,
    totalJama,
    totalBaki,
  };
}

function buildPreviewBuyerSummary(b: StoredCustomerRow): BuyerSummary {
  const invs = Array.from(previewState.invoices.values()).filter(
    (inv) => inv.userId === b.userId && inv.partyType === 'BUYER' && inv.partyId === b.id,
  );
  let totalAmount = 0;
  let totalJama = 0;
  let totalBaki = 0;
  for (const inv of invs) {
    totalAmount += inv.totalAmount;
    totalJama += inv.paidAmount;
    totalBaki += inv.remainingAmount;
  }
  return {
    ...b,
    totalBills: invs.length,
    totalAmount,
    totalJama,
    totalBaki,
  };
}

function resolvePreviewPartyInfo(inv: StoredInvoiceRow): { name: string; phone: string | null } {
  if (inv.partyType === 'BUYER') {
    const buyer = previewState.buyers.get(inv.partyId);
    return { name: buyer?.name ?? 'Buyer', phone: buyer?.phone ?? null };
  }
  const cust = previewState.customers.get(inv.partyId);
  return { name: cust?.name ?? 'Customer', phone: cust?.phone ?? null };
}

function buildPreviewInvoiceDetail(inv: StoredInvoiceRow): InvoiceDetailRecord {
  const party = resolvePreviewPartyInfo(inv);
  const pays = Array.from(previewState.payments.values())
    .filter((p) => p.userId === inv.userId && p.invoiceId === inv.id)
    .sort((a, b) => {
      const dateCmp = b.paymentDate.localeCompare(a.paymentDate);
      return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
    });
  return {
    id: inv.id,
    userId: inv.userId,
    invoiceNumber: inv.invoiceNumber,
    partyType: inv.partyType,
    partyId: inv.partyId,
    partyName: party.name,
    partyPhone: party.phone,
    invoiceDate: inv.invoiceDate,
    totalAmount: inv.totalAmount,
    paidAmount: inv.paidAmount,
    remainingAmount: inv.remainingAmount,
    notes: inv.notes,
    items: inv.items,
    payments: pays,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
  };
}

function buildPreviewInvoiceSummary(inv: StoredInvoiceRow): InvoiceSummary {
  const party = resolvePreviewPartyInfo(inv);
  return {
    id: inv.id,
    userId: inv.userId,
    invoiceNumber: inv.invoiceNumber,
    partyType: inv.partyType,
    partyId: inv.partyId,
    partyName: party.name,
    partyPhone: party.phone,
    invoiceDate: inv.invoiceDate,
    totalAmount: inv.totalAmount,
    paidAmount: inv.paidAmount,
    remainingAmount: inv.remainingAmount,
    notes: inv.notes,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
  };
}

export const dbService = {
  async getStatus(): Promise<DbStatusInfo> {
    if (isTauriRuntime()) {
      return invoke<DbStatusInfo>('db_get_status');
    }
    return {
      dbPath: 'in-memory-preview',
      appliedMigrations: [1, 2],
      foreignKeysEnabled: true,
    };
  },

  async getProfile(userId: string): Promise<ShopProfile> {
    if (isTauriRuntime()) {
      return invoke<ShopProfile>('db_get_profile', { userId });
    }
    const existing = previewState.profiles.get(userId);
    if (existing) return existing;
    const now = nowIso();
    const created: ShopProfile = {
      id: userId,
      name: null,
      email: null,
      phone: null,
      shopName: 'Shayona Enterprise',
      address: null,
      language: 'en',
      createdAt: now,
      updatedAt: now,
    };
    previewState.profiles.set(userId, created);
    return created;
  },

  async updateProfile(userId: string, input: UpdateShopProfileInput): Promise<ShopProfile> {
    if (isTauriRuntime()) {
      return invoke<ShopProfile>('db_update_profile', { userId, input });
    }
    const existing = await this.getProfile(userId);
    const shopName = input.shopName.trim();
    if (shopName.length < 2) {
      throw new Error('Shop name must be at least 2 characters.');
    }
    const updated: ShopProfile = {
      ...existing,
      shopName,
      phone: cleanOpt(input.phone),
      address: cleanOpt(input.address),
      language: input.language === 'gu' ? 'gu' : 'en',
      updatedAt: nowIso(),
    };
    previewState.profiles.set(userId, updated);
    return updated;
  },

  async listCustomers(userId: string, searchQuery?: string): Promise<CustomerSummary[]> {
    if (isTauriRuntime()) {
      return invoke<CustomerSummary[]>('db_list_customers', {
        userId,
        searchQuery: searchQuery ?? null,
      });
    }
    const q = (searchQuery ?? '').trim().toLowerCase();
    return Array.from(previewState.customers.values())
      .filter((c) => c.userId === userId)
      .filter((c) => {
        if (!q) return true;
        return c.name.toLowerCase().includes(q) || (c.phone ?? '').toLowerCase().includes(q);
      })
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(buildPreviewCustomerSummary);
  },

  async getCustomerDetail(userId: string, customerId: string): Promise<CustomerDetail> {
    if (isTauriRuntime()) {
      return invoke<CustomerDetail>('db_get_customer_detail', { userId, customerId });
    }
    const cust = previewState.customers.get(customerId);
    if (!cust || cust.userId !== userId) {
      throw new Error('Customer not found.');
    }
    const invoices: CustomerInvoiceRow[] = Array.from(previewState.invoices.values())
      .filter(
        (inv) =>
          inv.userId === userId && inv.partyType === 'CUSTOMER' && inv.partyId === customerId,
      )
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate))
      .map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        totalAmount: inv.totalAmount,
        paidAmount: inv.paidAmount,
        remainingAmount: inv.remainingAmount,
        notes: inv.notes,
        createdAt: inv.createdAt,
      }));
    const invIds = new Set(invoices.map((i) => i.id));
    const payments = Array.from(previewState.payments.values())
      .filter((p) => p.userId === userId && invIds.has(p.invoiceId))
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
    return {
      customer: buildPreviewCustomerSummary(cust),
      invoices,
      payments,
    };
  },

  async createCustomer(userId: string, input: CustomerInput): Promise<CustomerSummary> {
    if (isTauriRuntime()) {
      return invoke<CustomerSummary>('db_create_customer', { userId, input });
    }
    const name = input.name.trim();
    if (name.length < 2) {
      throw new Error('Customer name must be at least 2 characters.');
    }
    const now = nowIso();
    const row: StoredCustomerRow = {
      id: makeUuid(),
      userId,
      name,
      phone: cleanOpt(input.phone),
      address: cleanOpt(input.address),
      createdAt: now,
      updatedAt: now,
    };
    previewState.customers.set(row.id, row);
    return buildPreviewCustomerSummary(row);
  },

  async updateCustomer(
    userId: string,
    customerId: string,
    input: CustomerInput,
  ): Promise<CustomerSummary> {
    if (isTauriRuntime()) {
      return invoke<CustomerSummary>('db_update_customer', { userId, customerId, input });
    }
    const existing = previewState.customers.get(customerId);
    if (!existing || existing.userId !== userId) {
      throw new Error('Customer not found.');
    }
    const name = input.name.trim();
    if (name.length < 2) {
      throw new Error('Customer name must be at least 2 characters.');
    }
    const updated: StoredCustomerRow = {
      ...existing,
      name,
      phone: cleanOpt(input.phone),
      address: cleanOpt(input.address),
      updatedAt: nowIso(),
    };
    previewState.customers.set(customerId, updated);
    return buildPreviewCustomerSummary(updated);
  },

  async deleteCustomer(userId: string, customerId: string): Promise<void> {
    if (isTauriRuntime()) {
      return invoke<void>('db_delete_customer', { userId, customerId });
    }
    const existing = previewState.customers.get(customerId);
    if (!existing || existing.userId !== userId) {
      throw new Error('Customer not found.');
    }
    const invoiceCount = Array.from(previewState.invoices.values()).filter(
      (i) => i.userId === userId && i.partyType === 'CUSTOMER' && i.partyId === customerId,
    ).length;
    if (invoiceCount > 0) {
      throw new Error(
        `Cannot delete customer because they have ${invoiceCount} existing invoice(s). Customer records must be preserved for invoice history.`,
      );
    }
    previewState.customers.delete(customerId);
  },

  async listProducts(userId: string, searchQuery?: string): Promise<ProductRecord[]> {
    if (isTauriRuntime()) {
      return invoke<ProductRecord[]>('db_list_products', {
        userId,
        searchQuery: searchQuery ?? null,
      });
    }
    const q = (searchQuery ?? '').trim().toLowerCase();
    return Array.from(previewState.products.values())
      .filter((p) => p.userId === userId)
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.unit.toLowerCase().includes(q) ||
          (p.description ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async createProduct(userId: string, input: ProductInput): Promise<ProductRecord> {
    if (isTauriRuntime()) {
      return invoke<ProductRecord>('db_create_product', { userId, input });
    }
    const name = input.name.trim();
    const unit = input.unit.trim();
    if (!name) throw new Error('Product name is required.');
    if (!unit) throw new Error('Unit of measurement is required.');
    if (input.sellingRate < 0) throw new Error('Selling rate cannot be negative.');

    const dup = Array.from(previewState.products.values()).some(
      (p) => p.userId === userId && p.name.toLowerCase() === name.toLowerCase(),
    );
    if (dup) throw new Error(`Product "${name}" already exists.`);

    const now = nowIso();
    const record: ProductRecord = {
      id: makeUuid(),
      userId,
      name,
      unit,
      sellingRate: Math.round(input.sellingRate),
      description: cleanOpt(input.description),
      createdAt: now,
      updatedAt: now,
    };
    previewState.products.set(record.id, record);
    return record;
  },

  async updateProduct(
    userId: string,
    productId: string,
    input: ProductInput,
  ): Promise<ProductRecord> {
    if (isTauriRuntime()) {
      return invoke<ProductRecord>('db_update_product', { userId, productId, input });
    }
    const existing = previewState.products.get(productId);
    if (!existing || existing.userId !== userId) {
      throw new Error('Product not found.');
    }
    const name = input.name.trim();
    const unit = input.unit.trim();
    if (!name) throw new Error('Product name is required.');
    if (!unit) throw new Error('Unit of measurement is required.');
    if (input.sellingRate < 0) throw new Error('Selling rate cannot be negative.');

    const dup = Array.from(previewState.products.values()).some(
      (p) =>
        p.userId === userId && p.id !== productId && p.name.toLowerCase() === name.toLowerCase(),
    );
    if (dup) throw new Error(`Product "${name}" already exists.`);

    const updated: ProductRecord = {
      ...existing,
      name,
      unit,
      sellingRate: Math.round(input.sellingRate),
      description: cleanOpt(input.description),
      updatedAt: nowIso(),
    };
    previewState.products.set(productId, updated);
    return updated;
  },

  async deleteProduct(userId: string, productId: string): Promise<void> {
    if (isTauriRuntime()) {
      return invoke<void>('db_delete_product', { userId, productId });
    }
    const existing = previewState.products.get(productId);
    if (!existing || existing.userId !== userId) {
      throw new Error('Product not found.');
    }
    previewState.products.delete(productId);
  },

  async getNextInvoiceNumber(userId: string): Promise<string> {
    if (isTauriRuntime()) {
      return invoke<string>('db_get_next_invoice_number', { userId });
    }
    let maxNum = 0;
    for (const inv of previewState.invoices.values()) {
      if (inv.userId !== userId) continue;
      const match = inv.invoiceNumber.match(/INV-(\d+)/i);
      if (match?.[1]) {
        const parsed = parseInt(match[1], 10);
        if (!Number.isNaN(parsed) && parsed > maxNum) {
          maxNum = parsed;
        }
      }
    }
    return `INV-${String(maxNum + 1).padStart(4, '0')}`;
  },

  async createInvoice(userId: string, input: CreateInvoiceInput): Promise<InvoiceDetailRecord> {
    if (isTauriRuntime()) {
      return invoke<InvoiceDetailRecord>('db_create_invoice', { userId, input });
    }
    const invoiceNumber = input.invoiceNumber.trim();
    if (!invoiceNumber) throw new Error('Invoice number is required.');
    if (!input.invoiceDate.trim()) throw new Error('Invoice date is required.');
    if (input.items.length === 0) throw new Error('At least one line item is required.');
    if (input.paidAmount < 0) throw new Error('Initial payment cannot be negative.');

    if (input.id) {
      const existing = previewState.invoices.get(input.id);
      if (existing && existing.userId === userId) {
        return buildPreviewInvoiceDetail(existing);
      }
    }

    const dupNum = Array.from(previewState.invoices.values()).some(
      (i) => i.userId === userId && i.invoiceNumber === invoiceNumber,
    );
    if (dupNum) {
      throw new Error(`Invoice number "${invoiceNumber}" already exists.`);
    }

    const now = nowIso();
    const invoiceId = input.id?.trim() || makeUuid();
    let totalAmount = 0;
    const builtItems = input.items.map((item) => {
      const name = item.itemName.trim();
      if (!name) throw new Error('Item name cannot be empty.');
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        throw new Error('Item quantity must be greater than zero.');
      }
      if (item.rate < 0) throw new Error('Item rate cannot be negative.');
      const amount = computeLineAmountPaise(item.quantity, item.rate);
      totalAmount += amount;
      return {
        id: makeUuid(),
        invoiceId,
        itemName: name,
        quantity: item.quantity,
        rate: Math.round(item.rate),
        amount,
        createdAt: now,
      };
    });

    if (input.paidAmount > totalAmount) {
      throw new Error('Paid amount (Jama) cannot exceed Grand Total.');
    }

    const requestedPartyType = input.partyType === 'BUYER' ? 'BUYER' : 'CUSTOMER';
    let resolvedPartyId = cleanOpt(input.partyId) ?? cleanOpt(input.customerId);

    if (requestedPartyType === 'BUYER') {
      if (!resolvedPartyId) {
        throw new Error('Please select a buyer for a buyer invoice.');
      }
      const buyer = previewState.buyers.get(resolvedPartyId);
      if (!buyer || buyer.userId !== userId) {
        throw new Error('Selected buyer does not belong to the active account.');
      }
    } else if (resolvedPartyId) {
      const cust = previewState.customers.get(resolvedPartyId);
      if (!cust || cust.userId !== userId) {
        throw new Error('Selected customer does not belong to the active account.');
      }
    } else {
      const walkInName = cleanOpt(input.walkInCustomerName);
      if (!walkInName) {
        throw new Error('Please select a customer or enter a walk-in customer name.');
      }
      const walkInPhone = cleanOpt(input.walkInCustomerPhone);
      const existingWalkIn = Array.from(previewState.customers.values()).find(
        (c) =>
          c.userId === userId &&
          c.name.trim().toLowerCase() === walkInName.toLowerCase() &&
          c.phone === walkInPhone,
      );
      if (existingWalkIn) {
        resolvedPartyId = existingWalkIn.id;
      } else {
        const createdCust = await this.createCustomer(userId, {
          name: walkInName,
          phone: walkInPhone,
          address: null,
        });
        resolvedPartyId = createdCust.id;
      }
    }

    const storedInvoice: StoredInvoiceRow = {
      id: invoiceId,
      userId,
      invoiceNumber,
      partyType: requestedPartyType,
      partyId: resolvedPartyId,
      invoiceDate: input.invoiceDate.trim(),
      totalAmount,
      paidAmount: Math.round(input.paidAmount),
      remainingAmount: totalAmount - Math.round(input.paidAmount),
      notes: cleanOpt(input.notes),
      items: builtItems,
      createdAt: now,
      updatedAt: now,
    };
    previewState.invoices.set(invoiceId, storedInvoice);

    if (input.paidAmount > 0) {
      const paymentId = makeUuid();
      previewState.payments.set(paymentId, {
        id: paymentId,
        userId,
        invoiceId,
        invoiceNumber,
        amount: Math.round(input.paidAmount),
        paymentDate: input.invoiceDate.trim(),
        notes: 'Initial payment at billing',
        createdAt: now,
      });
    }

    return buildPreviewInvoiceDetail(storedInvoice);
  },

  async getInvoiceDetail(userId: string, invoiceId: string): Promise<InvoiceDetailRecord> {
    if (isTauriRuntime()) {
      return invoke<InvoiceDetailRecord>('db_get_invoice_detail', { userId, invoiceId });
    }
    const inv = previewState.invoices.get(invoiceId);
    if (!inv || inv.userId !== userId) {
      throw new Error('Invoice not found.');
    }
    return buildPreviewInvoiceDetail(inv);
  },

  async listInvoices(userId: string, filters?: InvoiceFilters): Promise<InvoiceSummary[]> {
    if (isTauriRuntime()) {
      return invoke<InvoiceSummary[]>('db_list_invoices', {
        userId,
        filters: filters ?? null,
      });
    }
    const q = (filters?.searchQuery ?? '').trim().toLowerCase();
    return Array.from(previewState.invoices.values())
      .filter((inv) => inv.userId === userId)
      .filter((inv) => {
        if (filters?.partyType && filters.partyType !== 'ALL') {
          if (inv.partyType !== filters.partyType) return false;
        }
        if (filters?.paymentStatus === 'PAID' && inv.remainingAmount !== 0) return false;
        if (filters?.paymentStatus === 'BAKI' && inv.remainingAmount <= 0) return false;
        if (filters?.startDate && inv.invoiceDate < filters.startDate) return false;
        if (filters?.endDate && inv.invoiceDate > filters.endDate) return false;
        if (q) {
          const party = resolvePreviewPartyInfo(inv);
          const match =
            inv.invoiceNumber.toLowerCase().includes(q) ||
            party.name.toLowerCase().includes(q) ||
            (party.phone ?? '').toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateCmp = b.invoiceDate.localeCompare(a.invoiceDate);
        return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
      })
      .map(buildPreviewInvoiceSummary);
  },

  async listBuyers(userId: string, searchQuery?: string): Promise<BuyerSummary[]> {
    if (isTauriRuntime()) {
      return invoke<BuyerSummary[]>('db_list_buyers', {
        userId,
        searchQuery: searchQuery ?? null,
      });
    }
    const q = (searchQuery ?? '').trim().toLowerCase();
    return Array.from(previewState.buyers.values())
      .filter((b) => b.userId === userId)
      .filter((b) => {
        if (!q) return true;
        return b.name.toLowerCase().includes(q) || (b.phone ?? '').toLowerCase().includes(q);
      })
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(buildPreviewBuyerSummary);
  },

  async getBuyerDetail(userId: string, buyerId: string): Promise<BuyerDetail> {
    if (isTauriRuntime()) {
      return invoke<BuyerDetail>('db_get_buyer_detail', { userId, buyerId });
    }
    const buyer = previewState.buyers.get(buyerId);
    if (!buyer || buyer.userId !== userId) {
      throw new Error('Buyer not found.');
    }
    const invoices: CustomerInvoiceRow[] = Array.from(previewState.invoices.values())
      .filter(
        (inv) => inv.userId === userId && inv.partyType === 'BUYER' && inv.partyId === buyerId,
      )
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate))
      .map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        totalAmount: inv.totalAmount,
        paidAmount: inv.paidAmount,
        remainingAmount: inv.remainingAmount,
        notes: inv.notes,
        createdAt: inv.createdAt,
      }));
    const invIds = new Set(invoices.map((i) => i.id));
    const payments = Array.from(previewState.payments.values())
      .filter((p) => p.userId === userId && invIds.has(p.invoiceId))
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
    return {
      buyer: buildPreviewBuyerSummary(buyer),
      invoices,
      payments,
    };
  },

  async createBuyer(userId: string, input: BuyerInput): Promise<BuyerSummary> {
    if (isTauriRuntime()) {
      return invoke<BuyerSummary>('db_create_buyer', { userId, input });
    }
    const name = input.name.trim();
    if (name.length < 2) {
      throw new Error('Buyer name must be at least 2 characters.');
    }
    const now = nowIso();
    const row: StoredCustomerRow = {
      id: makeUuid(),
      userId,
      name,
      phone: cleanOpt(input.phone),
      address: cleanOpt(input.address),
      createdAt: now,
      updatedAt: now,
    };
    previewState.buyers.set(row.id, row);
    return buildPreviewBuyerSummary(row);
  },

  async updateBuyer(userId: string, buyerId: string, input: BuyerInput): Promise<BuyerSummary> {
    if (isTauriRuntime()) {
      return invoke<BuyerSummary>('db_update_buyer', { userId, buyerId, input });
    }
    const existing = previewState.buyers.get(buyerId);
    if (!existing || existing.userId !== userId) {
      throw new Error('Buyer not found.');
    }
    const name = input.name.trim();
    if (name.length < 2) {
      throw new Error('Buyer name must be at least 2 characters.');
    }
    const updated: StoredCustomerRow = {
      ...existing,
      name,
      phone: cleanOpt(input.phone),
      address: cleanOpt(input.address),
      updatedAt: nowIso(),
    };
    previewState.buyers.set(buyerId, updated);
    return buildPreviewBuyerSummary(updated);
  },

  async deleteBuyer(userId: string, buyerId: string): Promise<void> {
    if (isTauriRuntime()) {
      return invoke<void>('db_delete_buyer', { userId, buyerId });
    }
    const existing = previewState.buyers.get(buyerId);
    if (!existing || existing.userId !== userId) {
      throw new Error('Buyer not found.');
    }
    const invoiceCount = Array.from(previewState.invoices.values()).filter(
      (i) => i.userId === userId && i.partyType === 'BUYER' && i.partyId === buyerId,
    ).length;
    if (invoiceCount > 0) {
      throw new Error(
        `Cannot delete buyer because they have ${invoiceCount} existing invoice(s). Buyer records must be preserved for invoice history.`,
      );
    }
    previewState.buyers.delete(buyerId);
  },

  async recordPayment(userId: string, input: RecordPaymentInput): Promise<InvoiceDetailRecord> {
    if (isTauriRuntime()) {
      return invoke<InvoiceDetailRecord>('db_record_payment', { userId, input });
    }
    const invoiceId = input.invoiceId.trim();
    if (!invoiceId) throw new Error('Invoice ID is required.');
    const amount = Math.round(input.amount);
    if (amount <= 0) throw new Error('Payment amount must be greater than zero.');
    const paymentDate = input.paymentDate.trim();
    if (!paymentDate) throw new Error('Payment date is required.');

    if (input.id?.trim()) {
      const existingPay = previewState.payments.get(input.id.trim());
      if (existingPay && existingPay.userId === userId) {
        if (existingPay.invoiceId !== invoiceId) {
          throw new Error('Payment ID already belongs to a different invoice.');
        }
        const inv = previewState.invoices.get(invoiceId);
        if (!inv || inv.userId !== userId) throw new Error('Invoice not found.');
        return buildPreviewInvoiceDetail(inv);
      }
    }

    const inv = previewState.invoices.get(invoiceId);
    if (!inv || inv.userId !== userId) {
      throw new Error('Invoice not found.');
    }
    if (inv.remainingAmount <= 0) {
      throw new Error('This invoice is already fully paid.');
    }
    if (amount > inv.remainingAmount) {
      throw new Error('Payment amount cannot exceed the remaining balance due (Baki).');
    }

    const now = nowIso();
    const paymentId = input.id?.trim() || makeUuid();
    const newPaid = inv.paidAmount + amount;
    const newRemaining = inv.totalAmount - newPaid;

    previewState.payments.set(paymentId, {
      id: paymentId,
      userId,
      invoiceId,
      invoiceNumber: inv.invoiceNumber,
      amount,
      paymentDate,
      notes: cleanOpt(input.notes),
      createdAt: now,
    });
    previewState.invoices.set(invoiceId, {
      ...inv,
      paidAmount: newPaid,
      remainingAmount: newRemaining,
      updatedAt: now,
    });

    return buildPreviewInvoiceDetail(previewState.invoices.get(invoiceId)!);
  },

  async listExpenses(
    userId: string,
    startDate?: string,
    endDate?: string,
  ): Promise<ExpenseRecord[]> {
    if (isTauriRuntime()) {
      return invoke<ExpenseRecord[]>('db_list_expenses', {
        userId,
        startDate: startDate ?? null,
        endDate: endDate ?? null,
      });
    }
    return Array.from(previewState.expenses.values())
      .filter((e) => e.userId === userId)
      .filter((e) => (!startDate || e.expenseDate >= startDate) && (!endDate || e.expenseDate <= endDate))
      .sort((a, b) => {
        const dCmp = b.expenseDate.localeCompare(a.expenseDate);
        return dCmp !== 0 ? dCmp : b.createdAt.localeCompare(a.createdAt);
      });
  },

  async createExpense(userId: string, input: ExpenseInput): Promise<ExpenseRecord> {
    if (isTauriRuntime()) {
      return invoke<ExpenseRecord>('db_create_expense', { userId, input });
    }
    const expenseDate = input.expenseDate.trim();
    if (!expenseDate) throw new Error('Expense date is required.');
    const amount = Math.round(input.amount);
    if (amount <= 0) throw new Error('Expense amount must be greater than zero.');
    const now = nowIso();
    const row: ExpenseRecord = {
      id: makeUuid(),
      userId,
      expenseDate,
      amount,
      createdAt: now,
      updatedAt: now,
    };
    previewState.expenses.set(row.id, row);
    return row;
  },

  async updateExpense(
    userId: string,
    expenseId: string,
    input: ExpenseInput,
  ): Promise<ExpenseRecord> {
    if (isTauriRuntime()) {
      return invoke<ExpenseRecord>('db_update_expense', { userId, expenseId, input });
    }
    const existing = previewState.expenses.get(expenseId);
    if (!existing || existing.userId !== userId) {
      throw new Error('Expense not found.');
    }
    const expenseDate = input.expenseDate.trim();
    if (!expenseDate) throw new Error('Expense date is required.');
    const amount = Math.round(input.amount);
    if (amount <= 0) throw new Error('Expense amount must be greater than zero.');
    const updated: ExpenseRecord = {
      ...existing,
      expenseDate,
      amount,
      updatedAt: nowIso(),
    };
    previewState.expenses.set(expenseId, updated);
    return updated;
  },

  async deleteExpense(userId: string, expenseId: string): Promise<void> {
    if (isTauriRuntime()) {
      return invoke<void>('db_delete_expense', { userId, expenseId });
    }
    const existing = previewState.expenses.get(expenseId);
    if (!existing || existing.userId !== userId) {
      throw new Error('Expense not found.');
    }
    previewState.expenses.delete(expenseId);
  },

  async getDashboardSummary(
    userId: string,
    startDate?: string,
    endDate?: string,
  ): Promise<DashboardSummary> {
    if (isTauriRuntime()) {
      return invoke<DashboardSummary>('db_get_dashboard_summary', {
        userId,
        startDate: startDate ?? null,
        endDate: endDate ?? null,
      });
    }
    const invoices = await this.listInvoices(userId, { startDate, endDate });
    const expenses = await this.listExpenses(userId, startDate, endDate);
    let totalBilledPaise = 0;
    let totalJamaPaise = 0;
    let totalBakiPaise = 0;
    let paidTransactionsCount = 0;
    let pendingInvoicesCount = 0;
    for (const inv of invoices) {
      totalBilledPaise += inv.totalAmount;
      totalJamaPaise += inv.paidAmount;
      totalBakiPaise += inv.remainingAmount;
      if (inv.paidAmount > 0) paidTransactionsCount += 1;
      if (inv.remainingAmount > 0) pendingInvoicesCount += 1;
    }
    const totalExpensesPaise = expenses.reduce((s, e) => s + e.amount, 0);
    const recentPayments: RecentPaymentRow[] = Array.from(previewState.payments.values())
      .filter((p) => p.userId === userId)
      .filter((p) => (!startDate || p.paymentDate >= startDate) && (!endDate || p.paymentDate <= endDate))
      .map((p) => {
        const inv = previewState.invoices.get(p.invoiceId);
        if (!inv) return null;
        const party = resolvePreviewPartyInfo(inv);
        return {
          id: p.id,
          invoiceId: p.invoiceId,
          invoiceNumber: p.invoiceNumber,
          partyType: inv.partyType,
          partyName: party.name,
          amount: p.amount,
          paymentDate: p.paymentDate,
          notes: p.notes,
          createdAt: p.createdAt,
        };
      })
      .filter((x): x is RecentPaymentRow => x !== null)
      .sort((a, b) => {
        const dCmp = b.paymentDate.localeCompare(a.paymentDate);
        return dCmp !== 0 ? dCmp : b.createdAt.localeCompare(a.createdAt);
      })
      .slice(0, 10);

    return {
      totalBilledPaise,
      totalJamaPaise,
      totalBakiPaise,
      totalExpensesPaise,
      totalInvoicesCount: invoices.length,
      paidTransactionsCount,
      pendingInvoicesCount,
      recentInvoices: invoices.slice(0, 10),
      recentPayments,
    };
  },

  async getPreference(key: string): Promise<string | null> {
    if (isTauriRuntime()) {
      return invoke<string | null>('db_get_preference', { key });
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      const v = window.localStorage.getItem(`shayona_pref_${key}`);
      if (v !== null) return v;
    }
    return previewState.preferences.get(key) ?? null;
  },

  async setPreference(key: string, value: string): Promise<void> {
    if (isTauriRuntime()) {
      return invoke<void>('db_set_preference', { key, value });
    }
    previewState.preferences.set(key, value);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(`shayona_pref_${key}`, value);
    }
  },
};

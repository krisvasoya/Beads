import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from './runtime';
import { computeLineAmountPaise } from '@/domain/currency';
import {
  CreateInvoiceInput,
  CustomerDetail,
  CustomerInput,
  CustomerInvoiceRow,
  CustomerSummary,
  DbStatusInfo,
  InvoiceDetailRecord,
  PaymentRecord,
  ProductInput,
  ProductRecord,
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
  products: Map<string, ProductRecord>;
  invoices: Map<string, StoredInvoiceRow>;
  payments: Map<string, PaymentRecord>;
  preferences: Map<string, string>;
}

const previewState: PreviewState = {
  profiles: new Map(),
  customers: new Map(),
  products: new Map(),
  invoices: new Map(),
  payments: new Map(),
  preferences: new Map(),
};

export function resetPreviewStoreForTests(): void {
  previewState.profiles.clear();
  previewState.customers.clear();
  previewState.products.clear();
  previewState.invoices.clear();
  previewState.payments.clear();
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

function buildPreviewInvoiceDetail(inv: StoredInvoiceRow): InvoiceDetailRecord {
  const cust = previewState.customers.get(inv.partyId);
  const pays = Array.from(previewState.payments.values())
    .filter((p) => p.userId === inv.userId && p.invoiceId === inv.id)
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  return {
    id: inv.id,
    userId: inv.userId,
    invoiceNumber: inv.invoiceNumber,
    partyType: inv.partyType,
    partyId: inv.partyId,
    partyName: cust?.name ?? 'Customer',
    partyPhone: cust?.phone ?? null,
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
      .filter((inv) => inv.userId === userId && inv.partyId === customerId)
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
      (i) => i.userId === userId && i.partyId === customerId,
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

    let customerId = cleanOpt(input.customerId);
    if (customerId) {
      const cust = previewState.customers.get(customerId);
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
        customerId = existingWalkIn.id;
      } else {
        const createdCust = await this.createCustomer(userId, {
          name: walkInName,
          phone: walkInPhone,
          address: null,
        });
        customerId = createdCust.id;
      }
    }

    const storedInvoice: StoredInvoiceRow = {
      id: invoiceId,
      userId,
      invoiceNumber,
      partyType: 'CUSTOMER',
      partyId: customerId,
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

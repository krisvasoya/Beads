import { computeLineAmountPaise, formatCurrency } from '../domain/currency';
import {
  MAX_SYNC_OPERATIONS,
  outboxEntriesToSyncOperations,
  syncOperationPriority,
} from '../domain/outboxMerge';
import { isValidIndianMobile } from '../domain/phone';
import { generateUuid } from '../domain/uuid';
import type {
  ConflictComparison,
  CreateOfflineInvoiceInput,
  DiscardImpact,
  ExpenseFormInput,
  InvoiceDetailData,
  OutboxAction,
  OutboxEntity,
  OutboxEntryRow,
  OutboxStatus,
  PartyFormInput,
  PartyType,
  ProductFormInput,
  RecordOfflinePaymentInput,
  SnapshotExpenseRow,
  SnapshotProductRow,
  SyncOperationInput,
  SyncResponse,
  SyncSnapshot,
} from '../types/sync';
import type { SqlDatabase, SqlExecutor } from './driver';
import { getAppMeta, getInvoiceDetail, replaceSnapshotTablesOnExecutor, setAppMeta } from './snapshotStore';

function cleanOpt(val?: string | null): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function assertValidDateStr(value: string, label: string): string {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error(`${label} must be in YYYY-MM-DD format.`);
  }
  return trimmed;
}

function validatePartyFields(label: 'Customer' | 'Buyer', input: PartyFormInput): {
  name: string;
  phone: string | null;
  address: string | null;
} {
  const name = input.name.trim();
  if (name.length < 2) {
    throw new Error(`${label} name must be at least 2 characters.`);
  }
  if (name.length > 100) {
    throw new Error(`${label} name cannot exceed 100 characters.`);
  }
  const phone = cleanOpt(input.phone);
  if (phone && !isValidIndianMobile(phone)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  const address = cleanOpt(input.address);
  if (address && address.length > 250) {
    throw new Error('Address cannot exceed 250 characters.');
  }
  return { name, phone, address };
}

function validateProductFields(input: ProductFormInput): {
  name: string;
  unit: string;
  sellingRate: number;
  description: string | null;
} {
  const name = input.name.trim();
  if (!name || name.length > 150) {
    throw new Error('Product name is required (max 150 characters).');
  }
  const unit = input.unit.trim();
  if (!unit || unit.length > 30) {
    throw new Error('Unit of measurement is required (max 30 characters).');
  }
  if (!Number.isInteger(input.sellingRate) || input.sellingRate < 0) {
    throw new Error('Selling rate cannot be negative.');
  }
  const description = cleanOpt(input.description);
  if (description && description.length > 250) {
    throw new Error('Description cannot exceed 250 characters.');
  }
  return { name, unit, sellingRate: input.sellingRate, description };
}

function mapOutboxRow(r: {
  id: string;
  entity: string;
  action: string;
  entity_id: string;
  base_updated_at: string | null;
  payload_json: string;
  status: string;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}): OutboxEntryRow {
  return {
    id: r.id,
    entity: r.entity as OutboxEntity,
    action: r.action as OutboxAction,
    entityId: r.entity_id,
    baseUpdatedAt: r.base_updated_at,
    payloadJson: r.payload_json,
    status: r.status as OutboxStatus,
    errorMessage: r.error_message,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/**
 * Compacts/merges pending outbox operations per `(entity, entityId)` inside `txn`:
 * - create + update -> one create
 * - update + update -> one update keeping first `baseUpdatedAt`
 * - create + delete -> removes outbox entry (nothing to sync)
 * - update + delete -> one delete keeping first `baseUpdatedAt`
 */
async function upsertPendingOutboxOnTxn(
  txn: SqlExecutor,
  entity: OutboxEntity,
  action: OutboxAction,
  entityId: string,
  baseUpdatedAt: string | null,
  payload: Record<string, unknown>,
  timestamp: string,
): Promise<void> {
  const existing = await txn.getFirstAsync<{
    id: string;
    action: string;
    base_updated_at: string | null;
  }>(
    `SELECT id, action, base_updated_at
     FROM sync_outbox
     WHERE entity = ? AND entity_id = ? AND status = 'PENDING'
     LIMIT 1`,
    [entity, entityId],
  );

  const payloadJson = JSON.stringify(payload);

  if (!existing) {
    await txn.runAsync(
      `INSERT INTO sync_outbox (
        id, entity, action, entity_id, base_updated_at, payload_json,
        status, error_message, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', NULL, ?, ?)`,
      [
        generateUuid(),
        entity,
        action,
        entityId,
        action === 'create' ? null : baseUpdatedAt,
        payloadJson,
        timestamp,
        timestamp,
      ],
    );
    return;
  }

  if (existing.action === 'create' && action === 'update') {
    await txn.runAsync(
      `UPDATE sync_outbox
       SET payload_json = ?, updated_at = ?
       WHERE id = ?`,
      [payloadJson, timestamp, existing.id],
    );
    return;
  }

  if (existing.action === 'create' && action === 'delete') {
    await txn.runAsync('DELETE FROM sync_outbox WHERE id = ?', [existing.id]);
    return;
  }

  if (existing.action === 'update' && action === 'update') {
    await txn.runAsync(
      `UPDATE sync_outbox
       SET payload_json = ?, updated_at = ?
       WHERE id = ?`,
      [payloadJson, timestamp, existing.id],
    );
    return;
  }

  if (existing.action === 'update' && action === 'delete') {
    await txn.runAsync(
      `UPDATE sync_outbox
       SET action = 'delete', payload_json = '{}', updated_at = ?
       WHERE id = ?`,
      [timestamp, existing.id],
    );
    return;
  }

  await txn.runAsync(
    `UPDATE sync_outbox
     SET action = ?, payload_json = ?, updated_at = ?
     WHERE id = ?`,
    [action, payloadJson, timestamp, existing.id],
  );
}

// ============================================================================
// Monotonic Mobile Bill Numbering (Prefix-scoped, Never Reused)
// ============================================================================

function parsePrefixSuffix(invoiceNumber: string, prefix: string): number {
  const expectedStart = `${prefix.toUpperCase()}-`;
  const upper = invoiceNumber.trim().toUpperCase();
  if (!upper.startsWith(expectedStart)) return 0;
  const parsed = Number(upper.slice(expectedStart.length));
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function billSeqKey(prefix: string): string {
  return `bill_seq_${prefix.trim().toUpperCase()}`;
}

export async function allocateNextMobileBillNumber(
  txn: SqlExecutor,
  rawPrefix: string,
): Promise<string> {
  const prefix = rawPrefix.trim().toUpperCase();
  if (!prefix || prefix.includes('INV-')) {
    throw new Error('Phone must be paired with a valid non-INV mobile prefix before billing.');
  }

  const key = billSeqKey(prefix);
  const storedRaw = await getAppMeta(txn, key);
  const storedNext = storedRaw ? Math.max(1, Number.parseInt(storedRaw, 10) || 1) : 1;

  const existingInvoices = await txn.getAllAsync<{ invoice_number: string }>(
    'SELECT invoice_number FROM invoices WHERE invoice_number LIKE ?',
    [`${prefix}-%`],
  );
  let maxSeen = 0;
  for (const row of existingInvoices) {
    maxSeen = Math.max(maxSeen, parsePrefixSuffix(row.invoice_number, prefix));
  }

  const nextNum = Math.max(storedNext, maxSeen + 1);
  await setAppMeta(txn, key, String(nextNum + 1));

  return `${prefix}-${String(nextNum).padStart(4, '0')}`;
}

export async function syncBillSequenceFloorFromSnapshot(
  txn: SqlExecutor,
  rawPrefix: string,
  snapshot: SyncSnapshot,
): Promise<void> {
  const prefix = rawPrefix.trim().toUpperCase();
  if (!prefix || prefix.includes('INV-')) return;

  const key = billSeqKey(prefix);
  const storedRaw = await getAppMeta(txn, key);
  const storedNext = storedRaw ? Math.max(1, Number.parseInt(storedRaw, 10) || 1) : 1;

  let maxSeen = 0;
  for (const inv of snapshot.invoices) {
    maxSeen = Math.max(maxSeen, parsePrefixSuffix(inv.invoiceNumber, prefix));
  }

  const floorNext = Math.max(storedNext, maxSeen + 1);
  if (floorNext > storedNext || !storedRaw) {
    await setAppMeta(txn, key, String(floorNext));
  }
}

// ============================================================================
// Offline Customer & Buyer CRUD
// ============================================================================

export async function createPartyOffline(
  db: SqlDatabase,
  partyType: PartyType,
  input: PartyFormInput,
): Promise<string> {
  const label = partyType === 'CUSTOMER' ? 'Customer' : 'Buyer';
  const entity: OutboxEntity = partyType === 'CUSTOMER' ? 'customer' : 'buyer';
  const table = partyType === 'CUSTOMER' ? 'customers' : 'buyers';
  const clean = validatePartyFields(label, input);
  const id = generateUuid();
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    await txn.runAsync(
      `INSERT INTO ${table} (id, name, phone, address, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, clean.name, clean.phone, clean.address, now, now],
    );
    await upsertPendingOutboxOnTxn(
      txn,
      entity,
      'create',
      id,
      null,
      { name: clean.name, phone: clean.phone, address: clean.address },
      now,
    );
  });

  return id;
}

export async function updatePartyOffline(
  db: SqlDatabase,
  partyType: PartyType,
  partyId: string,
  input: PartyFormInput,
): Promise<void> {
  const label = partyType === 'CUSTOMER' ? 'Customer' : 'Buyer';
  const entity: OutboxEntity = partyType === 'CUSTOMER' ? 'customer' : 'buyer';
  const table = partyType === 'CUSTOMER' ? 'customers' : 'buyers';
  const clean = validatePartyFields(label, input);
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{ updated_at: string }>(
      `SELECT updated_at FROM ${table} WHERE id = ?`,
      [partyId],
    );
    if (!row) {
      throw new Error(`${label} not found.`);
    }

    await txn.runAsync(
      `UPDATE ${table} SET name = ?, phone = ?, address = ?, updated_at = ? WHERE id = ?`,
      [clean.name, clean.phone, clean.address, now, partyId],
    );

    await upsertPendingOutboxOnTxn(
      txn,
      entity,
      'update',
      partyId,
      row.updated_at,
      { name: clean.name, phone: clean.phone, address: clean.address },
      now,
    );
  });
}

export async function deletePartyOffline(
  db: SqlDatabase,
  partyType: PartyType,
  partyId: string,
): Promise<void> {
  const label = partyType === 'CUSTOMER' ? 'Customer' : 'Buyer';
  const entity: OutboxEntity = partyType === 'CUSTOMER' ? 'customer' : 'buyer';
  const table = partyType === 'CUSTOMER' ? 'customers' : 'buyers';
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{ updated_at: string }>(
      `SELECT updated_at FROM ${table} WHERE id = ?`,
      [partyId],
    );
    if (!row) {
      throw new Error(`${label} not found.`);
    }

    const invCountRow = await txn.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM invoices WHERE party_type = ? AND party_id = ?',
      [partyType, partyId],
    );
    const invCount = invCountRow?.cnt ?? 0;
    if (invCount > 0) {
      throw new Error(
        `Cannot delete ${label.toLowerCase()} because they have ${invCount} existing invoice(s).`,
      );
    }

    await txn.runAsync(`DELETE FROM ${table} WHERE id = ?`, [partyId]);
    await upsertPendingOutboxOnTxn(txn, entity, 'delete', partyId, row.updated_at, {}, now);
  });
}

// ============================================================================
// Offline Product CRUD
// ============================================================================

export async function createProductOffline(
  db: SqlDatabase,
  input: ProductFormInput,
): Promise<SnapshotProductRow> {
  const clean = validateProductFields(input);
  const id = generateUuid();
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    await txn.runAsync(
      `INSERT INTO products (id, name, unit, selling_rate, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, clean.name, clean.unit, clean.sellingRate, clean.description, now, now],
    );
    await upsertPendingOutboxOnTxn(
      txn,
      'product',
      'create',
      id,
      null,
      {
        name: clean.name,
        unit: clean.unit,
        sellingRate: clean.sellingRate,
        description: clean.description,
      },
      now,
    );
  });

  return {
    id,
    name: clean.name,
    unit: clean.unit,
    sellingRate: clean.sellingRate,
    description: clean.description,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateProductOffline(
  db: SqlDatabase,
  productId: string,
  input: ProductFormInput,
): Promise<void> {
  const clean = validateProductFields(input);
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{ updated_at: string }>(
      'SELECT updated_at FROM products WHERE id = ?',
      [productId],
    );
    if (!row) {
      throw new Error('Product not found.');
    }

    await txn.runAsync(
      `UPDATE products
       SET name = ?, unit = ?, selling_rate = ?, description = ?, updated_at = ?
       WHERE id = ?`,
      [clean.name, clean.unit, clean.sellingRate, clean.description, now, productId],
    );

    await upsertPendingOutboxOnTxn(
      txn,
      'product',
      'update',
      productId,
      row.updated_at,
      {
        name: clean.name,
        unit: clean.unit,
        sellingRate: clean.sellingRate,
        description: clean.description,
      },
      now,
    );
  });
}

export async function deleteProductOffline(db: SqlDatabase, productId: string): Promise<void> {
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{ updated_at: string }>(
      'SELECT updated_at FROM products WHERE id = ?',
      [productId],
    );
    if (!row) {
      throw new Error('Product not found.');
    }

    await txn.runAsync('DELETE FROM products WHERE id = ?', [productId]);
    await upsertPendingOutboxOnTxn(txn, 'product', 'delete', productId, row.updated_at, {}, now);
  });
}

// ============================================================================
// Offline Expense CRUD
// ============================================================================

export async function createExpenseOffline(
  db: SqlDatabase,
  input: ExpenseFormInput,
): Promise<SnapshotExpenseRow> {
  const expenseDate = assertValidDateStr(input.expenseDate, 'Expense date');
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }
  const id = generateUuid();
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    await txn.runAsync(
      `INSERT INTO expenses (id, expense_date, amount, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [id, expenseDate, input.amount, now, now],
    );
    await upsertPendingOutboxOnTxn(
      txn,
      'expense',
      'create',
      id,
      null,
      { expenseDate, amount: input.amount },
      now,
    );
  });

  return { id, expenseDate, amount: input.amount, createdAt: now, updatedAt: now };
}

export async function updateExpenseOffline(
  db: SqlDatabase,
  expenseId: string,
  input: ExpenseFormInput,
): Promise<void> {
  const expenseDate = assertValidDateStr(input.expenseDate, 'Expense date');
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{ updated_at: string }>(
      'SELECT updated_at FROM expenses WHERE id = ?',
      [expenseId],
    );
    if (!row) {
      throw new Error('Expense not found.');
    }

    await txn.runAsync(
      'UPDATE expenses SET expense_date = ?, amount = ?, updated_at = ? WHERE id = ?',
      [expenseDate, input.amount, now, expenseId],
    );

    await upsertPendingOutboxOnTxn(
      txn,
      'expense',
      'update',
      expenseId,
      row.updated_at,
      { expenseDate, amount: input.amount },
      now,
    );
  });
}

export async function deleteExpenseOffline(db: SqlDatabase, expenseId: string): Promise<void> {
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{ updated_at: string }>(
      'SELECT updated_at FROM expenses WHERE id = ?',
      [expenseId],
    );
    if (!row) {
      throw new Error('Expense not found.');
    }

    await txn.runAsync('DELETE FROM expenses WHERE id = ?', [expenseId]);
    await upsertPendingOutboxOnTxn(txn, 'expense', 'delete', expenseId, row.updated_at, {}, now);
  });
}

// ============================================================================
// Offline Counter Billing & Payments
// ============================================================================

export async function createInvoiceOffline(
  db: SqlDatabase,
  prefix: string,
  input: CreateOfflineInvoiceInput,
): Promise<InvoiceDetailData> {
  const invoiceDate = assertValidDateStr(input.invoiceDate, 'Invoice date');
  if (input.items.length === 0) {
    throw new Error('At least one line item is required on the bill.');
  }
  if (!Number.isInteger(input.paidAmount) || input.paidAmount < 0) {
    throw new Error('Initial payment (Jama) cannot be negative.');
  }

  const computedItems = input.items.map((item) => {
    const itemName = item.itemName.trim();
    if (!itemName || itemName.length > 150) {
      throw new Error('Item description is required.');
    }
    if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 100000) {
      throw new Error('Item quantity must be greater than zero.');
    }
    if (!Number.isInteger(item.rate) || item.rate < 0) {
      throw new Error('Item rate cannot be negative.');
    }
    const amount = computeLineAmountPaise(item.quantity, item.rate);
    return { id: generateUuid(), itemName, quantity: item.quantity, rate: item.rate, amount };
  });

  const totalAmount = computedItems.reduce((sum, it) => sum + it.amount, 0);
  if (totalAmount <= 0) {
    throw new Error('Invoice total must be greater than zero.');
  }
  if (input.paidAmount > totalAmount) {
    throw new Error('Initial payment (Jama) cannot exceed Grand Total.');
  }

  const notes = cleanOpt(input.notes);
  const invoiceId = generateUuid();
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    let partyType: PartyType = 'CUSTOMER';
    let resolvedPartyId = '';

    if (input.partyMode === 'WALK_IN_CUSTOMER') {
      const cleanWalkIn = validatePartyFields('Customer', {
        name: input.walkInCustomerName ?? '',
        phone: input.walkInCustomerPhone ?? null,
        address: null,
      });
      const walkInId = generateUuid();
      await txn.runAsync(
        `INSERT INTO customers (id, name, phone, address, created_at, updated_at)
         VALUES (?, ?, ?, NULL, ?, ?)`,
        [walkInId, cleanWalkIn.name, cleanWalkIn.phone, now, now],
      );
      // Enqueue walk-in customer creation BEFORE invoice creation
      await upsertPendingOutboxOnTxn(
        txn,
        'customer',
        'create',
        walkInId,
        null,
        { name: cleanWalkIn.name, phone: cleanWalkIn.phone, address: null },
        now,
      );
      partyType = 'CUSTOMER';
      resolvedPartyId = walkInId;
    } else if (input.partyMode === 'EXISTING_BUYER') {
      const id = (input.partyId ?? '').trim();
      const buyer = id
        ? await txn.getFirstAsync<{ id: string }>('SELECT id FROM buyers WHERE id = ?', [id])
        : null;
      if (!buyer) {
        throw new Error('Please select a valid buyer.');
      }
      partyType = 'BUYER';
      resolvedPartyId = buyer.id;
    } else {
      const id = (input.partyId ?? '').trim();
      const cust = id
        ? await txn.getFirstAsync<{ id: string }>('SELECT id FROM customers WHERE id = ?', [id])
        : null;
      if (!cust) {
        throw new Error('Please select a valid customer.');
      }
      partyType = 'CUSTOMER';
      resolvedPartyId = cust.id;
    }

    const invoiceNumber = await allocateNextMobileBillNumber(txn, prefix);
    const remainingAmount = totalAmount - input.paidAmount;

    await txn.runAsync(
      `INSERT INTO invoices (
        id, invoice_number, party_type, party_id, invoice_date,
        total_amount, paid_amount, remaining_amount, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        invoiceId,
        invoiceNumber,
        partyType,
        resolvedPartyId,
        invoiceDate,
        totalAmount,
        input.paidAmount,
        remainingAmount,
        notes,
        now,
        now,
      ],
    );

    for (const item of computedItems) {
      await txn.runAsync(
        `INSERT INTO invoice_items (id, invoice_id, item_name, quantity, rate, amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [item.id, invoiceId, item.itemName, item.quantity, item.rate, item.amount, now],
      );
    }

    if (input.paidAmount > 0) {
      await txn.runAsync(
        `INSERT INTO payments (id, invoice_id, amount, payment_date, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [generateUuid(), invoiceId, input.paidAmount, invoiceDate, 'Initial Payment (Jama)', now, now],
      );
    }

    // First payment is sent INSIDE invoice.create (`paidAmount`), NEVER as a separate payment op.
    await upsertPendingOutboxOnTxn(
      txn,
      'invoice',
      'create',
      invoiceId,
      null,
      {
        invoiceNumber,
        partyType,
        partyId: resolvedPartyId,
        invoiceDate,
        paidAmount: input.paidAmount,
        notes,
        items: computedItems.map((it) => ({
          itemName: it.itemName,
          quantity: it.quantity,
          rate: it.rate,
        })),
      },
      now,
    );
  });

  const detail = await getInvoiceDetail(db, invoiceId);
  if (!detail) {
    throw new Error('Failed to load created invoice.');
  }
  return detail;
}

export async function recordPaymentOffline(
  db: SqlDatabase,
  input: RecordOfflinePaymentInput,
): Promise<InvoiceDetailData> {
  const invoiceId = input.invoiceId.trim();
  if (!invoiceId) {
    throw new Error('Invoice ID is required.');
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }
  const paymentDate = assertValidDateStr(input.paymentDate, 'Payment date');
  const notes = cleanOpt(input.notes);
  const paymentId = generateUuid();
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    const inv = await txn.getFirstAsync<{
      total_amount: number;
      paid_amount: number;
      remaining_amount: number;
    }>('SELECT total_amount, paid_amount, remaining_amount FROM invoices WHERE id = ?', [
      invoiceId,
    ]);
    if (!inv) {
      throw new Error('Invoice not found.');
    }
    if (inv.remaining_amount <= 0) {
      throw new Error('This invoice is already fully paid.');
    }
    if (input.amount > inv.remaining_amount) {
      throw new Error('Payment amount cannot exceed Remaining Balance Due (Baki).');
    }

    const newPaid = inv.paid_amount + input.amount;
    const newRemaining = inv.total_amount - newPaid;

    await txn.runAsync(
      `INSERT INTO payments (id, invoice_id, amount, payment_date, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [paymentId, invoiceId, input.amount, paymentDate, notes, now, now],
    );

    await txn.runAsync(
      'UPDATE invoices SET paid_amount = ?, remaining_amount = ?, updated_at = ? WHERE id = ?',
      [newPaid, newRemaining, now, invoiceId],
    );

    await upsertPendingOutboxOnTxn(
      txn,
      'payment',
      'create',
      paymentId,
      null,
      { invoiceId, amount: input.amount, paymentDate, notes },
      now,
    );
  });

  const detail = await getInvoiceDetail(db, invoiceId);
  if (!detail) {
    throw new Error('Failed to load updated invoice.');
  }
  return detail;
}

// ============================================================================
// Outbox Inspection, Sync Reconciliation & Reapply
// ============================================================================

export async function listOutboxEntries(
  db: SqlExecutor,
  statusFilter?: OutboxStatus,
): Promise<OutboxEntryRow[]> {
  const rows = statusFilter
    ? await db.getAllAsync<{
        id: string;
        entity: string;
        action: string;
        entity_id: string;
        base_updated_at: string | null;
        payload_json: string;
        status: string;
        error_message: string | null;
        created_at: string;
        updated_at: string;
      }>(
        'SELECT * FROM sync_outbox WHERE status = ? ORDER BY created_at ASC, rowid ASC',
        [statusFilter],
      )
    : await db.getAllAsync<{
        id: string;
        entity: string;
        action: string;
        entity_id: string;
        base_updated_at: string | null;
        payload_json: string;
        status: string;
        error_message: string | null;
        created_at: string;
        updated_at: string;
      }>('SELECT * FROM sync_outbox ORDER BY created_at ASC, rowid ASC');

  return rows.map(mapOutboxRow);
}

export async function preparePendingSyncOperations(db: SqlExecutor): Promise<SyncOperationInput[]> {
  const pending = await listOutboxEntries(db, 'PENDING');
  return outboxEntriesToSyncOperations(pending, MAX_SYNC_OPERATIONS);
}

/**
 * Recovers any interrupted `IN_FLIGHT` entries back to `PENDING`, merges any pending
 * entries, picks up to `limit` operations (default 500) in strict dependency order,
 * and atomically marks only those selected entries `IN_FLIGHT` so edits/deletes made
 * while the HTTP sync request is running create separate `PENDING` entries instead of
 * being overwritten and lost when the old batch returns `"applied"`.
 */
export async function prepareNextSyncBatch(
  db: SqlDatabase,
  limit: number = MAX_SYNC_OPERATIONS,
): Promise<SyncOperationInput[]> {
  const now = nowIso();
  const operations: SyncOperationInput[] = [];

  await db.withTransactionAsync(async (txn) => {
    await txn.runAsync(
      "UPDATE sync_outbox SET status = 'PENDING', updated_at = ? WHERE status = 'IN_FLIGHT'",
      [now],
    );

    const pending = await listOutboxEntries(txn, 'PENDING');
    const selectedOps = outboxEntriesToSyncOperations(pending, limit);

    for (const op of selectedOps) {
      await txn.runAsync(
        "UPDATE sync_outbox SET status = 'IN_FLIGHT', updated_at = ? WHERE id = ?",
        [now, op.opId],
      );
      operations.push(op);
    }
  });

  return operations;
}

export async function recoverInFlightOutbox(db: SqlDatabase): Promise<void> {
  const now = nowIso();
  await db.withTransactionAsync(async (txn) => {
    await txn.runAsync(
      "UPDATE sync_outbox SET status = 'PENDING', updated_at = ? WHERE status = 'IN_FLIGHT'",
      [now],
    );
  });
}

export async function getOutboxCounts(
  db: SqlExecutor,
): Promise<{ pending: number; attention: number }> {
  const row = await db.getFirstAsync<{ pending_cnt: number; attention_cnt: number }>(
    `SELECT
       COALESCE(SUM(CASE WHEN status IN ('PENDING', 'IN_FLIGHT') THEN 1 ELSE 0 END), 0) AS pending_cnt,
       COALESCE(SUM(CASE WHEN status IN ('CONFLICT', 'REJECTED') THEN 1 ELSE 0 END), 0) AS attention_cnt
     FROM sync_outbox`,
  );
  return {
    pending: row?.pending_cnt ?? 0,
    attention: row?.attention_cnt ?? 0,
  };
}

export async function retryOutboxEntry(db: SqlDatabase, outboxId: string): Promise<void> {
  const now = nowIso();
  await db.runAsync(
    `UPDATE sync_outbox
     SET status = 'PENDING', error_message = NULL, updated_at = ?
     WHERE id = ?`,
    [now, outboxId],
  );
}

function summarizeOutboxAction(entry: OutboxEntryRow): string {
  const payload = JSON.parse(entry.payloadJson) as Record<string, unknown>;
  if (entry.action === 'delete') {
    return 'Delete record';
  }
  if (entry.entity === 'customer' || entry.entity === 'buyer') {
    const parts = [String(payload.name ?? '')];
    if (payload.phone) parts.push(String(payload.phone));
    if (payload.address) parts.push(String(payload.address));
    return parts.filter(Boolean).join(' · ');
  }
  if (entry.entity === 'product') {
    const rate = formatCurrency(Math.trunc(Number(payload.sellingRate ?? 0)));
    return `${String(payload.name ?? '')} · ${rate} / ${String(payload.unit ?? '')}`;
  }
  if (entry.entity === 'expense') {
    const amt = formatCurrency(Math.trunc(Number(payload.amount ?? 0)));
    return `${String(payload.expenseDate ?? '')} · ${amt}`;
  }
  if (entry.entity === 'invoice') {
    return `#${String(payload.invoiceNumber ?? '')} (${String(payload.invoiceDate ?? '')})`;
  }
  if (entry.entity === 'payment') {
    return `${formatCurrency(Math.trunc(Number(payload.amount ?? 0)))} (${String(payload.paymentDate ?? '')})`;
  }
  return `${entry.entity}.${entry.action}`;
}

async function fetchLaptopRecordVersion(
  db: SqlExecutor,
  entity: OutboxEntity,
  entityId: string,
): Promise<{ summary: string; updatedAt: string } | null> {
  if (entity === 'customer' || entity === 'buyer') {
    const table = entity === 'customer' ? 'customers' : 'buyers';
    const row = await db.getFirstAsync<{
      name: string;
      phone: string | null;
      address: string | null;
      updated_at: string;
    }>(`SELECT name, phone, address, updated_at FROM ${table} WHERE id = ?`, [entityId]);
    if (!row) return null;
    return {
      summary: [row.name, row.phone, row.address].filter(Boolean).join(' · '),
      updatedAt: row.updated_at,
    };
  }
  if (entity === 'product') {
    const row = await db.getFirstAsync<{
      name: string;
      unit: string;
      selling_rate: number;
      updated_at: string;
    }>('SELECT name, unit, selling_rate, updated_at FROM products WHERE id = ?', [entityId]);
    if (!row) return null;
    return {
      summary: `${row.name} · ${formatCurrency(row.selling_rate)} / ${row.unit}`,
      updatedAt: row.updated_at,
    };
  }
  if (entity === 'expense') {
    const row = await db.getFirstAsync<{
      expense_date: string;
      amount: number;
      updated_at: string;
    }>('SELECT expense_date, amount, updated_at FROM expenses WHERE id = ?', [entityId]);
    if (!row) return null;
    return {
      summary: `${row.expense_date} · ${formatCurrency(row.amount)}`,
      updatedAt: row.updated_at,
    };
  }
  return null;
}

export async function getConflictComparison(
  db: SqlExecutor,
  entry: OutboxEntryRow,
): Promise<ConflictComparison> {
  const laptop = await fetchLaptopRecordVersion(db, entry.entity, entry.entityId);
  return {
    outboxId: entry.id,
    entity: entry.entity,
    action: entry.action,
    mineSummary: summarizeOutboxAction(entry),
    laptopSummary: laptop?.summary ?? null,
    laptopUpdatedAt: laptop?.updatedAt ?? null,
  };
}

export async function resolveConflictKeepMine(db: SqlDatabase, outboxId: string): Promise<void> {
  const now = nowIso();
  await db.withTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{
      id: string;
      entity: string;
      action: string;
      entity_id: string;
      base_updated_at: string | null;
      payload_json: string;
      status: string;
      error_message: string | null;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM sync_outbox WHERE id = ?', [outboxId]);
    if (!row) return;

    const entry = mapOutboxRow(row);
    const laptop = await fetchLaptopRecordVersion(txn, entry.entity, entry.entityId);

    if (!laptop && entry.action === 'delete') {
      // Already deleted on laptop -> no-op, safe to remove conflict entry.
      await txn.runAsync('DELETE FROM sync_outbox WHERE id = ?', [outboxId]);
      return;
    }

    if (!laptop && entry.action === 'update') {
      // Laptop deleted the record -> resend mine as a fresh create.
      await txn.runAsync(
        `UPDATE sync_outbox
         SET action = 'create', base_updated_at = NULL, status = 'PENDING', error_message = NULL, updated_at = ?
         WHERE id = ?`,
        [now, outboxId],
      );
      await applySingleUnsyncedEntryOnExecutor(txn, {
        ...entry,
        action: 'create',
        baseUpdatedAt: null,
        status: 'PENDING',
        updatedAt: now,
      });
      return;
    }

    // Resend mine using the current laptop `updatedAt` as `baseUpdatedAt`
    await txn.runAsync(
      `UPDATE sync_outbox
       SET base_updated_at = ?, status = 'PENDING', error_message = NULL, updated_at = ?
       WHERE id = ?`,
      [laptop?.updatedAt ?? entry.baseUpdatedAt, now, outboxId],
    );
    await applySingleUnsyncedEntryOnExecutor(txn, {
      ...entry,
      baseUpdatedAt: laptop?.updatedAt ?? entry.baseUpdatedAt,
      status: 'PENDING',
      updatedAt: now,
    });
  });
}

export async function resolveConflictKeepLaptop(db: SqlDatabase, outboxId: string): Promise<void> {
  await db.runAsync('DELETE FROM sync_outbox WHERE id = ?', [outboxId]);
}

async function findDependentInvoiceIds(
  txn: SqlExecutor,
  partyType: PartyType,
  partyId: string,
): Promise<Array<{ id: string; invoiceNumber: string; totalAmount: number }>> {
  const byId = new Map<string, { id: string; invoiceNumber: string; totalAmount: number }>();

  const localInvoices = await txn.getAllAsync<{
    id: string;
    invoice_number: string;
    total_amount: number;
  }>('SELECT id, invoice_number, total_amount FROM invoices WHERE party_type = ? AND party_id = ?', [
    partyType,
    partyId,
  ]);
  for (const inv of localInvoices) {
    byId.set(inv.id, {
      id: inv.id,
      invoiceNumber: inv.invoice_number,
      totalAmount: inv.total_amount,
    });
  }

  const outboxInvs = await txn.getAllAsync<{ entity_id: string; payload_json: string }>(
    "SELECT entity_id, payload_json FROM sync_outbox WHERE entity = 'invoice' AND action = 'create'",
  );
  for (const ob of outboxInvs) {
    const payload = JSON.parse(ob.payload_json) as {
      partyType?: string;
      partyId?: string;
      invoiceNumber?: string;
      items?: Array<{ quantity: number; rate: number }>;
    };
    if ((payload.partyType ?? 'CUSTOMER') === partyType && payload.partyId === partyId) {
      if (!byId.has(ob.entity_id)) {
        const total = (payload.items ?? []).reduce(
          (sum, it) => sum + computeLineAmountPaise(it.quantity, it.rate),
          0,
        );
        byId.set(ob.entity_id, {
          id: ob.entity_id,
          invoiceNumber: payload.invoiceNumber ?? ob.entity_id,
          totalAmount: total,
        });
      }
    }
  }

  return Array.from(byId.values());
}

export async function inspectDiscardImpact(
  db: SqlExecutor,
  outboxId: string,
): Promise<DiscardImpact> {
  const row = await db.getFirstAsync<{
    id: string;
    entity: string;
    action: string;
    entity_id: string;
    base_updated_at: string | null;
    payload_json: string;
    status: string;
    error_message: string | null;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM sync_outbox WHERE id = ?', [outboxId]);
  if (!row) {
    return {
      outboxId,
      dependentInvoicesCount: 0,
      dependentPaymentsCount: 0,
      summary: 'Nothing to discard.',
    };
  }
  const entry = mapOutboxRow(row);
  const baseDesc = `${entry.entity.toUpperCase()} (${entry.action}): ${summarizeOutboxAction(entry)}`;

  if ((entry.entity === 'customer' || entry.entity === 'buyer') && entry.action === 'create') {
    const partyType: PartyType = entry.entity === 'customer' ? 'CUSTOMER' : 'BUYER';
    const depInvs = await findDependentInvoiceIds(txnAlias(db), partyType, entry.entityId);
    if (depInvs.length > 0) {
      const billLabels = depInvs
        .map((i) => `#${i.invoiceNumber} (${formatCurrency(i.totalAmount)})`)
        .join(', ');
      return {
        outboxId,
        dependentInvoicesCount: depInvs.length,
        dependentPaymentsCount: 0,
        summary: `${baseDesc}. Also removes ${depInvs.length} dependent unsynced bill(s): ${billLabels}.`,
      };
    }
  }

  if (entry.entity === 'invoice' && entry.action === 'create') {
    const depPays = await db.getAllAsync<{ entity_id: string }>(
      "SELECT entity_id, payload_json FROM sync_outbox WHERE entity = 'payment' AND action = 'create'",
    );
    let payCount = 0;
    for (const p of depPays) {
      const payload = JSON.parse((p as unknown as { payload_json: string }).payload_json) as {
        invoiceId?: string;
      };
      if (payload.invoiceId === entry.entityId) payCount += 1;
    }
    return {
      outboxId,
      dependentInvoicesCount: 0,
      dependentPaymentsCount: payCount,
      summary:
        payCount > 0
          ? `${baseDesc}. Also discards ${payCount} linked payment(s).`
          : `${baseDesc} will be permanently lost from this phone.`,
    };
  }

  return {
    outboxId,
    dependentInvoicesCount: 0,
    dependentPaymentsCount: 0,
    summary: `${baseDesc} will be permanently lost from this phone.`,
  };
}

function txnAlias(db: SqlExecutor): SqlExecutor {
  return db;
}

export async function dismissOutboxEntry(db: SqlDatabase, outboxId: string): Promise<void> {
  await db.withTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{
      id: string;
      entity: string;
      action: string;
      entity_id: string;
      base_updated_at: string | null;
      payload_json: string;
      status: string;
      error_message: string | null;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM sync_outbox WHERE id = ?', [outboxId]);
    if (!row) return;
    const entry = mapOutboxRow(row);

    if ((entry.entity === 'customer' || entry.entity === 'buyer') && entry.action === 'create') {
      const partyType: PartyType = entry.entity === 'customer' ? 'CUSTOMER' : 'BUYER';
      const table = entry.entity === 'customer' ? 'customers' : 'buyers';
      const depInvs = await findDependentInvoiceIds(txn, partyType, entry.entityId);
      const depInvIds = new Set(depInvs.map((i) => i.id));

      // Delete any payments belonging to those dependent bills
      const payOutboxRows = await txn.getAllAsync<{ id: string; payload_json: string }>(
        "SELECT id, payload_json FROM sync_outbox WHERE entity = 'payment' AND action = 'create'",
      );
      for (const p of payOutboxRows) {
        const parsed = JSON.parse(p.payload_json) as { invoiceId?: string };
        if (parsed.invoiceId && depInvIds.has(parsed.invoiceId)) {
          await txn.runAsync('DELETE FROM sync_outbox WHERE id = ?', [p.id]);
        }
      }
      for (const inv of depInvs) {
        await txn.runAsync('DELETE FROM payments WHERE invoice_id = ?', [inv.id]);
        await txn.runAsync('DELETE FROM invoice_items WHERE invoice_id = ?', [inv.id]);
        await txn.runAsync('DELETE FROM invoices WHERE id = ?', [inv.id]);
        await txn.runAsync(
          "DELETE FROM sync_outbox WHERE entity = 'invoice' AND entity_id = ?",
          [inv.id],
        );
      }
      await txn.runAsync(`DELETE FROM ${table} WHERE id = ?`, [entry.entityId]);
    } else if (entry.entity === 'invoice' && entry.action === 'create') {
      const payOutboxRows = await txn.getAllAsync<{ id: string; payload_json: string }>(
        "SELECT id, payload_json FROM sync_outbox WHERE entity = 'payment' AND action = 'create'",
      );
      for (const p of payOutboxRows) {
        const parsed = JSON.parse(p.payload_json) as { invoiceId?: string };
        if (parsed.invoiceId === entry.entityId) {
          await txn.runAsync('DELETE FROM sync_outbox WHERE id = ?', [p.id]);
        }
      }
      await txn.runAsync('DELETE FROM payments WHERE invoice_id = ?', [entry.entityId]);
      await txn.runAsync('DELETE FROM invoice_items WHERE invoice_id = ?', [entry.entityId]);
      await txn.runAsync('DELETE FROM invoices WHERE id = ?', [entry.entityId]);
    } else if (entry.entity === 'payment' && entry.action === 'create') {
      const payload = JSON.parse(entry.payloadJson) as { invoiceId?: string; amount?: number };
      await txn.runAsync('DELETE FROM payments WHERE id = ?', [entry.entityId]);
      if (
        (entry.status === 'PENDING' || entry.status === 'IN_FLIGHT') &&
        payload.invoiceId &&
        typeof payload.amount === 'number'
      ) {
        const inv = await txn.getFirstAsync<{ total_amount: number; paid_amount: number }>(
          'SELECT total_amount, paid_amount FROM invoices WHERE id = ?',
          [payload.invoiceId],
        );
        if (inv) {
          const nextPaid = Math.max(0, inv.paid_amount - Math.trunc(payload.amount));
          const nextRem = Math.max(0, inv.total_amount - nextPaid);
          await txn.runAsync(
            'UPDATE invoices SET paid_amount = ?, remaining_amount = ? WHERE id = ?',
            [nextPaid, nextRem, payload.invoiceId],
          );
        }
      }
    } else if (entry.entity === 'product' && entry.action === 'create') {
      await txn.runAsync('DELETE FROM products WHERE id = ?', [entry.entityId]);
    } else if (entry.entity === 'expense' && entry.action === 'create') {
      await txn.runAsync('DELETE FROM expenses WHERE id = ?', [entry.entityId]);
    }

    await txn.runAsync('DELETE FROM sync_outbox WHERE id = ?', [outboxId]);
  });
}

async function applySingleUnsyncedEntryOnExecutor(
  txn: SqlExecutor,
  entry: OutboxEntryRow,
): Promise<void> {
  const payload = JSON.parse(entry.payloadJson) as Record<string, unknown>;
  const now = entry.updatedAt || nowIso();

  if (entry.entity === 'customer' || entry.entity === 'buyer') {
    const table = entry.entity === 'customer' ? 'customers' : 'buyers';
    if (entry.action === 'create') {
      await txn.runAsync(
        `INSERT INTO ${table} (id, name, phone, address, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           phone = excluded.phone,
           address = excluded.address,
           updated_at = excluded.updated_at`,
        [
          entry.entityId,
          String(payload.name ?? ''),
          (payload.phone as string | null) ?? null,
          (payload.address as string | null) ?? null,
          entry.createdAt,
          now,
        ],
      );
    } else if (entry.action === 'update') {
      await txn.runAsync(
        `UPDATE ${table} SET name = ?, phone = ?, address = ?, updated_at = ? WHERE id = ?`,
        [
          String(payload.name ?? ''),
          (payload.phone as string | null) ?? null,
          (payload.address as string | null) ?? null,
          now,
          entry.entityId,
        ],
      );
    } else if (entry.action === 'delete') {
      await txn.runAsync(`DELETE FROM ${table} WHERE id = ?`, [entry.entityId]);
    }
    return;
  }

  if (entry.entity === 'product') {
    if (entry.action === 'create') {
      await txn.runAsync(
        `INSERT INTO products (id, name, unit, selling_rate, description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           unit = excluded.unit,
           selling_rate = excluded.selling_rate,
           description = excluded.description,
           updated_at = excluded.updated_at`,
        [
          entry.entityId,
          String(payload.name ?? ''),
          String(payload.unit ?? ''),
          Math.trunc(Number(payload.sellingRate ?? 0)),
          (payload.description as string | null) ?? null,
          entry.createdAt,
          now,
        ],
      );
    } else if (entry.action === 'update') {
      await txn.runAsync(
        `UPDATE products
         SET name = ?, unit = ?, selling_rate = ?, description = ?, updated_at = ?
         WHERE id = ?`,
        [
          String(payload.name ?? ''),
          String(payload.unit ?? ''),
          Math.trunc(Number(payload.sellingRate ?? 0)),
          (payload.description as string | null) ?? null,
          now,
          entry.entityId,
        ],
      );
    } else if (entry.action === 'delete') {
      await txn.runAsync('DELETE FROM products WHERE id = ?', [entry.entityId]);
    }
    return;
  }

  if (entry.entity === 'expense') {
    if (entry.action === 'create') {
      await txn.runAsync(
        `INSERT INTO expenses (id, expense_date, amount, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           expense_date = excluded.expense_date,
           amount = excluded.amount,
           updated_at = excluded.updated_at`,
        [
          entry.entityId,
          String(payload.expenseDate ?? ''),
          Math.trunc(Number(payload.amount ?? 0)),
          entry.createdAt,
          now,
        ],
      );
    } else if (entry.action === 'update') {
      await txn.runAsync(
        'UPDATE expenses SET expense_date = ?, amount = ?, updated_at = ? WHERE id = ?',
        [
          String(payload.expenseDate ?? ''),
          Math.trunc(Number(payload.amount ?? 0)),
          now,
          entry.entityId,
        ],
      );
    } else if (entry.action === 'delete') {
      await txn.runAsync('DELETE FROM expenses WHERE id = ?', [entry.entityId]);
    }
    return;
  }

  if (entry.entity === 'invoice' && entry.action === 'create') {
    const existing = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM invoices WHERE id = ?',
      [entry.entityId],
    );
    if (existing) return;

    const itemsRaw = Array.isArray(payload.items)
      ? (payload.items as Array<{ itemName: string; quantity: number; rate: number }>)
      : [];
    const computed = itemsRaw.map((it) => ({
      id: generateUuid(),
      itemName: it.itemName,
      quantity: it.quantity,
      rate: Math.trunc(it.rate),
      amount: computeLineAmountPaise(it.quantity, it.rate),
    }));
    const totalAmount = computed.reduce((s, it) => s + it.amount, 0);
    const paidAmount = Math.trunc(Number(payload.paidAmount ?? 0));
    const remainingAmount = Math.max(0, totalAmount - paidAmount);
    const invDate = String(payload.invoiceDate ?? '');

    await txn.runAsync(
      `INSERT INTO invoices (
        id, invoice_number, party_type, party_id, invoice_date,
        total_amount, paid_amount, remaining_amount, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.entityId,
        String(payload.invoiceNumber ?? ''),
        String(payload.partyType ?? 'CUSTOMER'),
        String(payload.partyId ?? ''),
        invDate,
        totalAmount,
        paidAmount,
        remainingAmount,
        (payload.notes as string | null) ?? null,
        entry.createdAt,
        now,
      ],
    );

    for (const it of computed) {
      await txn.runAsync(
        `INSERT INTO invoice_items (id, invoice_id, item_name, quantity, rate, amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [it.id, entry.entityId, it.itemName, it.quantity, it.rate, it.amount, entry.createdAt],
      );
    }

    if (paidAmount > 0) {
      await txn.runAsync(
        `INSERT INTO payments (id, invoice_id, amount, payment_date, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [generateUuid(), entry.entityId, paidAmount, invDate, 'Initial Payment (Jama)', entry.createdAt, now],
      );
    }
    return;
  }

  if (entry.entity === 'payment' && entry.action === 'create') {
    const existingPay = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM payments WHERE id = ?',
      [entry.entityId],
    );
    if (existingPay) return;

    const invoiceId = String(payload.invoiceId ?? '');
    const amount = Math.trunc(Number(payload.amount ?? 0));
    const inv = await txn.getFirstAsync<{
      total_amount: number;
      paid_amount: number;
    }>('SELECT total_amount, paid_amount FROM invoices WHERE id = ?', [invoiceId]);
    if (!inv) return;

    await txn.runAsync(
      `INSERT INTO payments (id, invoice_id, amount, payment_date, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.entityId,
        invoiceId,
        amount,
        String(payload.paymentDate ?? ''),
        (payload.notes as string | null) ?? null,
        entry.createdAt,
        now,
      ],
    );

    const isPending = entry.status === 'PENDING' || entry.status === 'IN_FLIGHT';
    if (isPending) {
      const nextPaid = inv.paid_amount + amount;
      const nextRemaining = Math.max(0, inv.total_amount - nextPaid);
      await txn.runAsync(
        'UPDATE invoices SET paid_amount = ?, remaining_amount = ?, updated_at = ? WHERE id = ?',
        [nextPaid, nextRemaining, now, invoiceId],
      );
    }
  }
}

export async function reapplyPendingOutboxOnExecutor(txn: SqlExecutor): Promise<void> {
  const allEntries = await listOutboxEntries(txn);
  const toReapply = allEntries.filter((entry) => {
    if (entry.status === 'PENDING' || entry.status === 'IN_FLIGHT') return true;
    // Conflicted / rejected bills & payments (and unsynced created parties for those bills) stay visible on phone!
    if (entry.entity === 'invoice' && entry.action === 'create') return true;
    if (entry.entity === 'payment' && entry.action === 'create') return true;
    if ((entry.entity === 'customer' || entry.entity === 'buyer') && entry.action === 'create') {
      return true;
    }
    return false;
  });

  const sorted = [...toReapply].sort(
    (a, b) => syncOperationPriority(a) - syncOperationPriority(b) || a.createdAt.localeCompare(b.createdAt),
  );
  for (const entry of sorted) {
    await applySingleUnsyncedEntryOnExecutor(txn, entry);
  }
}

function findSnapshotUpdatedAt(
  snapshot: SyncSnapshot,
  entity: OutboxEntity,
  entityId: string,
): string | null {
  if (entity === 'customer') {
    return snapshot.customers.find((c) => c.id === entityId)?.updatedAt ?? null;
  }
  if (entity === 'buyer') {
    return snapshot.buyers.find((b) => b.id === entityId)?.updatedAt ?? null;
  }
  if (entity === 'product') {
    return snapshot.products.find((p) => p.id === entityId)?.updatedAt ?? null;
  }
  if (entity === 'expense') {
    return snapshot.expenses.find((e) => e.id === entityId)?.updatedAt ?? null;
  }
  return null;
}

/**
 * Atomically:
 * 1. Deletes outbox rows ONLY for `"applied"` results; marks `"conflict"` / `"rejected"` in Needs Attention.
 * 2. Recovers any unreturned `IN_FLIGHT` rows back to `PENDING`.
 * 3. Updates `baseUpdatedAt` for any `PENDING` edits/deletes made while the old version was in-flight.
 * 4. Replaces local business tables with the authoritative desktop snapshot.
 * 5. Advances monotonic mobile bill number floor (`bill_seq_<PREFIX>`).
 * 6. Reapplies `PENDING` changes and visible conflicted/rejected bills & payments.
 */
export async function applySyncResponseAtomically(
  db: SqlDatabase,
  response: SyncResponse,
  prefix?: string,
): Promise<{ appliedCount: number; attentionCount: number }> {
  let appliedCount = 0;
  let attentionCount = 0;
  const now = nowIso();

  await db.withTransactionAsync(async (txn) => {
    const appliedEntities = new Set<string>();

    for (const res of response.results) {
      const targetRow = await txn.getFirstAsync<{ entity: string; entity_id: string }>(
        'SELECT entity, entity_id FROM sync_outbox WHERE id = ?',
        [res.opId],
      );
      if (res.status === 'applied') {
        if (targetRow) {
          appliedEntities.add(`${targetRow.entity}:${targetRow.entity_id}`);
        }
        await txn.runAsync('DELETE FROM sync_outbox WHERE id = ?', [res.opId]);
        appliedCount += 1;
      } else {
        const nextStatus: OutboxStatus = res.status === 'conflict' ? 'CONFLICT' : 'REJECTED';
        await txn.runAsync(
          `UPDATE sync_outbox
           SET status = ?, error_message = ?, updated_at = ?
           WHERE id = ?`,
          [nextStatus, res.message, now, res.opId],
        );
        attentionCount += 1;
      }
    }

    await txn.runAsync(
      "UPDATE sync_outbox SET status = 'PENDING', updated_at = ? WHERE status = 'IN_FLIGHT'",
      [now],
    );

    // If an in-flight op applied on server while a newer edit/delete was queued offline,
    // advance the queued op's `baseUpdatedAt` to the newly returned server `updatedAt`.
    if (appliedEntities.size > 0) {
      const remainingPending = await listOutboxEntries(txn, 'PENDING');
      for (const pending of remainingPending) {
        if (
          (pending.action === 'update' || pending.action === 'delete') &&
          appliedEntities.has(`${pending.entity}:${pending.entityId}`)
        ) {
          const freshUpdatedAt = findSnapshotUpdatedAt(
            response.snapshot,
            pending.entity,
            pending.entityId,
          );
          if (freshUpdatedAt) {
            await txn.runAsync(
              'UPDATE sync_outbox SET base_updated_at = ?, updated_at = ? WHERE id = ?',
              [freshUpdatedAt, now, pending.id],
            );
          }
        }
      }
    }

    await replaceSnapshotTablesOnExecutor(txn, response.snapshot);
    if (prefix) {
      await syncBillSequenceFloorFromSnapshot(txn, prefix, response.snapshot);
    }
    await reapplyPendingOutboxOnExecutor(txn);
  });

  return { appliedCount, attentionCount };
}

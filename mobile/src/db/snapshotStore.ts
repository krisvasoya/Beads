import type {
  DashboardSummaryData,
  InvoiceDetailData,
  InvoiceListRow,
  OutboxStatus,
  PartyDetailData,
  PartyPaymentRow,
  PartySummaryRow,
  PartyType,
  RecentPaymentView,
  ShopProfileRow,
  SnapshotExpenseRow,
  SnapshotInvoiceItemRow,
  SnapshotInvoiceRow,
  SnapshotPaymentRow,
  SnapshotProductRow,
  SyncSnapshot,
} from '../types/sync';
import type { SqlDatabase, SqlExecutor } from './driver';

export interface InvoiceFilterOptions {
  search?: string;
  partyType?: 'ALL' | PartyType;
  paymentStatus?: 'ALL' | 'PAID' | 'BAKI';
}

export async function getAppMeta(db: SqlExecutor, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_meta WHERE key = ?',
    [key],
  );
  return row?.value ?? null;
}

export async function setAppMeta(db: SqlExecutor, key: string, value: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO app_meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

export async function deleteAppMeta(db: SqlExecutor, key: string): Promise<void> {
  await db.runAsync('DELETE FROM app_meta WHERE key = ?', [key]);
}

async function clearBusinessTables(db: SqlExecutor): Promise<void> {
  await db.runAsync('DELETE FROM payments');
  await db.runAsync('DELETE FROM invoice_items');
  await db.runAsync('DELETE FROM invoices');
  await db.runAsync('DELETE FROM expenses');
  await db.runAsync('DELETE FROM products');
  await db.runAsync('DELETE FROM buyers');
  await db.runAsync('DELETE FROM customers');
  await db.runAsync('DELETE FROM shop_profile');
}

/**
 * Replaces cached business tables inside an active transaction `txn` (never touches `sync_outbox` or `bill_seq_*`).
 */
export async function replaceSnapshotTablesOnExecutor(
  txn: SqlExecutor,
  snapshot: SyncSnapshot,
): Promise<void> {
  await clearBusinessTables(txn);

  const p = snapshot.profile;
  await txn.runAsync(
    `INSERT INTO shop_profile (id, name, email, phone, shop_name, address, language, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      p.id,
      p.name ?? null,
      p.email ?? null,
      p.phone ?? null,
      p.shopName,
      p.address ?? null,
      p.language || 'en',
      p.createdAt,
      p.updatedAt,
    ],
  );

  for (const c of snapshot.customers) {
    await txn.runAsync(
      `INSERT INTO customers (id, name, phone, address, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [c.id, c.name, c.phone ?? null, c.address ?? null, c.createdAt, c.updatedAt],
    );
  }

  for (const b of snapshot.buyers) {
    await txn.runAsync(
      `INSERT INTO buyers (id, name, phone, address, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [b.id, b.name, b.phone ?? null, b.address ?? null, b.createdAt, b.updatedAt],
    );
  }

  for (const prod of snapshot.products) {
    await txn.runAsync(
      `INSERT INTO products (id, name, unit, selling_rate, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        prod.id,
        prod.name,
        prod.unit,
        Math.trunc(prod.sellingRate),
        prod.description ?? null,
        prod.createdAt,
        prod.updatedAt,
      ],
    );
  }

  for (const inv of snapshot.invoices) {
    await txn.runAsync(
      `INSERT INTO invoices (
        id, invoice_number, party_type, party_id, invoice_date,
        total_amount, paid_amount, remaining_amount, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        inv.id,
        inv.invoiceNumber,
        inv.partyType,
        inv.partyId,
        inv.invoiceDate,
        Math.trunc(inv.totalAmount),
        Math.trunc(inv.paidAmount),
        Math.trunc(inv.remainingAmount),
        inv.notes ?? null,
        inv.createdAt,
        inv.updatedAt,
      ],
    );
  }

  for (const item of snapshot.invoiceItems) {
    await txn.runAsync(
      `INSERT INTO invoice_items (id, invoice_id, item_name, quantity, rate, amount, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.invoiceId,
        item.itemName,
        item.quantity,
        Math.trunc(item.rate),
        Math.trunc(item.amount),
        item.createdAt,
      ],
    );
  }

  for (const pay of snapshot.payments) {
    await txn.runAsync(
      `INSERT INTO payments (id, invoice_id, amount, payment_date, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        pay.id,
        pay.invoiceId,
        Math.trunc(pay.amount),
        pay.paymentDate,
        pay.notes ?? null,
        pay.createdAt,
        pay.updatedAt,
      ],
    );
  }

  for (const exp of snapshot.expenses) {
    await txn.runAsync(
      `INSERT INTO expenses (id, expense_date, amount, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [exp.id, exp.expenseDate, Math.trunc(exp.amount), exp.createdAt, exp.updatedAt],
    );
  }

  await setAppMeta(txn, 'snapshot_generated_at', snapshot.generatedAt);
}

/**
 * Replaces the full cached snapshot in ONE atomic SQLite transaction, preserving
 * and reapplying any pending outbox operations so offline changes are never lost.
 */
export async function replaceSnapshotInTransaction(
  db: SqlDatabase,
  snapshot: SyncSnapshot,
): Promise<void> {
  const { reapplyPendingOutboxOnExecutor } = await import('./offlineMutations');
  await db.withTransactionAsync(async (txn) => {
    await replaceSnapshotTablesOnExecutor(txn, snapshot);
    await reapplyPendingOutboxOnExecutor(txn);
  });
}

export async function clearBusinessSnapshot(db: SqlDatabase): Promise<void> {
  await db.withTransactionAsync(async (txn) => {
    await clearBusinessTables(txn);
    await deleteAppMeta(txn, 'snapshot_generated_at');
  });
}

export async function getShopProfile(db: SqlDatabase): Promise<ShopProfileRow | null> {
  const row = await db.getFirstAsync<{
    id: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    shop_name: string;
    address: string | null;
    language: string;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM shop_profile LIMIT 1');

  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    shopName: row.shop_name,
    address: row.address,
    language: row.language,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listInvoices(
  db: SqlDatabase,
  options: InvoiceFilterOptions = {},
): Promise<InvoiceListRow[]> {
  const clauses: string[] = ['1=1'];
  const params: (string | number)[] = [];

  if (options.partyType && options.partyType !== 'ALL') {
    clauses.push('i.party_type = ?');
    params.push(options.partyType);
  }
  if (options.paymentStatus === 'PAID') {
    clauses.push('i.remaining_amount = 0');
  } else if (options.paymentStatus === 'BAKI') {
    clauses.push('i.remaining_amount > 0');
  }

  const q = (options.search ?? '').trim();
  if (q.length > 0) {
    const like = `%${q}%`;
    clauses.push(
      `(i.invoice_number LIKE ? OR COALESCE(c.name, b.name, '') LIKE ? OR COALESCE(c.phone, b.phone, '') LIKE ?)`,
    );
    params.push(like, like, like);
  }

  const rows = await db.getAllAsync<{
    id: string;
    invoice_number: string;
    party_type: string;
    party_id: string;
    invoice_date: string;
    total_amount: number;
    paid_amount: number;
    remaining_amount: number;
    notes: string | null;
    created_at: string;
    updated_at: string;
    party_name: string;
    party_phone: string | null;
    outbox_status: OutboxStatus | null;
  }>(
    `SELECT
       i.id, i.invoice_number, i.party_type, i.party_id, i.invoice_date,
       i.total_amount, i.paid_amount, i.remaining_amount, i.notes, i.created_at, i.updated_at,
       CASE
         WHEN i.party_type = 'CUSTOMER' THEN COALESCE(c.name, 'Customer')
         ELSE COALESCE(b.name, 'Buyer')
       END AS party_name,
       CASE
         WHEN i.party_type = 'CUSTOMER' THEN c.phone
         ELSE b.phone
       END AS party_phone,
       (SELECT o.status FROM sync_outbox o WHERE o.entity = 'invoice' AND o.entity_id = i.id AND o.action = 'create' LIMIT 1) AS outbox_status
     FROM invoices i
     LEFT JOIN customers c ON i.party_type = 'CUSTOMER' AND c.id = i.party_id
     LEFT JOIN buyers b ON i.party_type = 'BUYER' AND b.id = i.party_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY i.invoice_date DESC, i.created_at DESC`,
    params,
  );

  return rows.map((r) => ({
    id: r.id,
    invoiceNumber: r.invoice_number,
    partyType: r.party_type,
    partyId: r.party_id,
    invoiceDate: r.invoice_date,
    totalAmount: r.total_amount,
    paidAmount: r.paid_amount,
    remainingAmount: r.remaining_amount,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    partyName: r.party_name,
    partyPhone: r.party_phone,
    outboxStatus: r.outbox_status,
    notOnLaptop: Boolean(r.outbox_status),
  }));
}

export async function getInvoiceDetail(
  db: SqlDatabase,
  invoiceId: string,
): Promise<InvoiceDetailData | null> {
  const row = await db.getFirstAsync<{
    id: string;
    invoice_number: string;
    party_type: string;
    party_id: string;
    invoice_date: string;
    total_amount: number;
    paid_amount: number;
    remaining_amount: number;
    notes: string | null;
    created_at: string;
    updated_at: string;
    party_name: string;
    party_phone: string | null;
    outbox_status: OutboxStatus | null;
  }>(
    `SELECT
       i.id, i.invoice_number, i.party_type, i.party_id, i.invoice_date,
       i.total_amount, i.paid_amount, i.remaining_amount, i.notes, i.created_at, i.updated_at,
       CASE
         WHEN i.party_type = 'CUSTOMER' THEN COALESCE(c.name, 'Customer')
         ELSE COALESCE(b.name, 'Buyer')
       END AS party_name,
       CASE
         WHEN i.party_type = 'CUSTOMER' THEN c.phone
         ELSE b.phone
       END AS party_phone,
       (SELECT o.status FROM sync_outbox o WHERE o.entity = 'invoice' AND o.entity_id = i.id AND o.action = 'create' LIMIT 1) AS outbox_status
     FROM invoices i
     LEFT JOIN customers c ON i.party_type = 'CUSTOMER' AND c.id = i.party_id
     LEFT JOIN buyers b ON i.party_type = 'BUYER' AND b.id = i.party_id
     WHERE i.id = ?`,
    [invoiceId],
  );

  if (!row) return null;

  const itemRows = await db.getAllAsync<{
    id: string;
    invoice_id: string;
    item_name: string;
    quantity: number;
    rate: number;
    amount: number;
    created_at: string;
  }>(
    `SELECT id, invoice_id, item_name, quantity, rate, amount, created_at
     FROM invoice_items
     WHERE invoice_id = ?
     ORDER BY rowid ASC`,
    [invoiceId],
  );

  const paymentRows = await db.getAllAsync<{
    id: string;
    invoice_id: string;
    amount: number;
    payment_date: string;
    notes: string | null;
    created_at: string;
    updated_at: string;
    outbox_status: OutboxStatus | null;
  }>(
    `SELECT p.id, p.invoice_id, p.amount, p.payment_date, p.notes, p.created_at, p.updated_at,
            (SELECT o.status FROM sync_outbox o WHERE o.entity = 'payment' AND o.entity_id = p.id AND o.action = 'create' LIMIT 1) AS outbox_status
     FROM payments p
     WHERE p.invoice_id = ?
     ORDER BY p.payment_date DESC, p.created_at DESC`,
    [invoiceId],
  );

  return {
    invoice: {
      id: row.id,
      invoiceNumber: row.invoice_number,
      partyType: row.party_type,
      partyId: row.party_id,
      invoiceDate: row.invoice_date,
      totalAmount: row.total_amount,
      paidAmount: row.paid_amount,
      remainingAmount: row.remaining_amount,
      notes: row.notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      partyName: row.party_name,
      partyPhone: row.party_phone,
      outboxStatus: row.outbox_status,
      notOnLaptop: Boolean(row.outbox_status),
    },
    items: itemRows.map(
      (it): SnapshotInvoiceItemRow => ({
        id: it.id,
        invoiceId: it.invoice_id,
        itemName: it.item_name,
        quantity: it.quantity,
        rate: it.rate,
        amount: it.amount,
        createdAt: it.created_at,
      }),
    ),
    payments: paymentRows.map(
      (pay): SnapshotPaymentRow => ({
        id: pay.id,
        invoiceId: pay.invoice_id,
        amount: pay.amount,
        paymentDate: pay.payment_date,
        notes: pay.notes,
        createdAt: pay.created_at,
        updatedAt: pay.updated_at,
        outboxStatus: pay.outbox_status,
        notOnLaptop: Boolean(pay.outbox_status),
      }),
    ),
  };
}

export async function listParties(
  db: SqlDatabase,
  partyType: PartyType,
  search?: string,
): Promise<PartySummaryRow[]> {
  const table = partyType === 'CUSTOMER' ? 'customers' : 'buyers';
  const q = (search ?? '').trim();
  const params: string[] = [partyType];
  let filterSql = '';
  if (q.length > 0) {
    filterSql = 'WHERE (p.name LIKE ? OR COALESCE(p.phone, \'\') LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like);
  }

  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    phone: string | null;
    address: string | null;
    created_at: string;
    updated_at: string;
    total_bills: number;
    total_amount: number;
    total_jama: number;
    total_baki: number;
  }>(
    `SELECT
       p.id, p.name, p.phone, p.address, p.created_at, p.updated_at,
       COUNT(i.id) AS total_bills,
       COALESCE(SUM(i.total_amount), 0) AS total_amount,
       COALESCE(SUM(i.paid_amount), 0) AS total_jama,
       COALESCE(SUM(i.remaining_amount), 0) AS total_baki
     FROM ${table} p
     LEFT JOIN invoices i ON i.party_type = ? AND i.party_id = p.id
     ${filterSql}
     GROUP BY p.id
     ORDER BY p.name COLLATE NOCASE ASC`,
    params,
  );

  return rows.map((r) => ({
    id: r.id,
    partyType,
    name: r.name,
    phone: r.phone,
    address: r.address,
    totalBills: r.total_bills,
    totalAmount: r.total_amount,
    totalJama: r.total_jama,
    totalBaki: r.total_baki,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function getPartyDetail(
  db: SqlDatabase,
  partyType: PartyType,
  partyId: string,
): Promise<PartyDetailData | null> {
  const table = partyType === 'CUSTOMER' ? 'customers' : 'buyers';
  const row = await db.getFirstAsync<{
    id: string;
    name: string;
    phone: string | null;
    address: string | null;
    created_at: string;
    updated_at: string;
    total_bills: number;
    total_amount: number;
    total_jama: number;
    total_baki: number;
  }>(
    `SELECT
       p.id, p.name, p.phone, p.address, p.created_at, p.updated_at,
       COUNT(i.id) AS total_bills,
       COALESCE(SUM(i.total_amount), 0) AS total_amount,
       COALESCE(SUM(i.paid_amount), 0) AS total_jama,
       COALESCE(SUM(i.remaining_amount), 0) AS total_baki
     FROM ${table} p
     LEFT JOIN invoices i ON i.party_type = ? AND i.party_id = p.id
     WHERE p.id = ?
     GROUP BY p.id`,
    [partyType, partyId],
  );

  if (!row) return null;

  const invRows = await db.getAllAsync<{
    id: string;
    invoice_number: string;
    party_type: string;
    party_id: string;
    invoice_date: string;
    total_amount: number;
    paid_amount: number;
    remaining_amount: number;
    notes: string | null;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, invoice_number, party_type, party_id, invoice_date,
            total_amount, paid_amount, remaining_amount, notes, created_at, updated_at
     FROM invoices
     WHERE party_type = ? AND party_id = ?
     ORDER BY invoice_date DESC, created_at DESC`,
    [partyType, partyId],
  );

  const payRows = await db.getAllAsync<{
    id: string;
    invoice_id: string;
    invoice_number: string;
    amount: number;
    payment_date: string;
    notes: string | null;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT pay.id, pay.invoice_id, i.invoice_number, pay.amount,
            pay.payment_date, pay.notes, pay.created_at, pay.updated_at
     FROM payments pay
     INNER JOIN invoices i ON i.id = pay.invoice_id
     WHERE i.party_type = ? AND i.party_id = ?
     ORDER BY pay.payment_date DESC, pay.created_at DESC`,
    [partyType, partyId],
  );

  return {
    party: {
      id: row.id,
      partyType,
      name: row.name,
      phone: row.phone,
      address: row.address,
      totalBills: row.total_bills,
      totalAmount: row.total_amount,
      totalJama: row.total_jama,
      totalBaki: row.total_baki,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    invoices: invRows.map(
      (i): SnapshotInvoiceRow => ({
        id: i.id,
        invoiceNumber: i.invoice_number,
        partyType: i.party_type,
        partyId: i.party_id,
        invoiceDate: i.invoice_date,
        totalAmount: i.total_amount,
        paidAmount: i.paid_amount,
        remainingAmount: i.remaining_amount,
        notes: i.notes,
        createdAt: i.created_at,
        updatedAt: i.updated_at,
      }),
    ),
    payments: payRows.map(
      (p): PartyPaymentRow => ({
        id: p.id,
        invoiceId: p.invoice_id,
        invoiceNumber: p.invoice_number,
        amount: p.amount,
        paymentDate: p.payment_date,
        notes: p.notes,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      }),
    ),
  };
}

export async function listProducts(
  db: SqlDatabase,
  search?: string,
): Promise<SnapshotProductRow[]> {
  const q = (search ?? '').trim();
  const params: string[] = [];
  const whereSql = q.length > 0 ? 'WHERE (name LIKE ? OR COALESCE(description, \'\') LIKE ?)' : '';
  if (q.length > 0) {
    const like = `%${q}%`;
    params.push(like, like);
  }

  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    unit: string;
    selling_rate: number;
    description: string | null;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, name, unit, selling_rate, description, created_at, updated_at
     FROM products
     ${whereSql}
     ORDER BY name COLLATE NOCASE ASC`,
    params,
  );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    unit: r.unit,
    sellingRate: r.selling_rate,
    description: r.description,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function listExpenses(
  db: SqlDatabase,
  startDate?: string,
  endDate?: string,
): Promise<SnapshotExpenseRow[]> {
  const clauses: string[] = ['1=1'];
  const params: string[] = [];
  if (startDate) {
    clauses.push('expense_date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    clauses.push('expense_date <= ?');
    params.push(endDate);
  }

  const rows = await db.getAllAsync<{
    id: string;
    expense_date: string;
    amount: number;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, expense_date, amount, created_at, updated_at
     FROM expenses
     WHERE ${clauses.join(' AND ')}
     ORDER BY expense_date DESC, created_at DESC`,
    params,
  );

  return rows.map((r) => ({
    id: r.id,
    expenseDate: r.expense_date,
    amount: r.amount,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function getDashboardSummary(
  db: SqlDatabase,
  startDate?: string,
  endDate?: string,
): Promise<DashboardSummaryData> {
  const invClauses: string[] = ['1=1'];
  const invParams: string[] = [];
  if (startDate) {
    invClauses.push('invoice_date >= ?');
    invParams.push(startDate);
  }
  if (endDate) {
    invClauses.push('invoice_date <= ?');
    invParams.push(endDate);
  }

  const agg = await db.getFirstAsync<{
    total_billed: number;
    total_jama: number;
    total_baki: number;
    total_count: number;
    paid_count: number;
    pending_count: number;
  }>(
    `SELECT
       COALESCE(SUM(total_amount), 0) AS total_billed,
       COALESCE(SUM(paid_amount), 0) AS total_jama,
       COALESCE(SUM(remaining_amount), 0) AS total_baki,
       COUNT(*) AS total_count,
       COALESCE(SUM(CASE WHEN paid_amount > 0 THEN 1 ELSE 0 END), 0) AS paid_count,
       COALESCE(SUM(CASE WHEN remaining_amount > 0 THEN 1 ELSE 0 END), 0) AS pending_count
     FROM invoices
     WHERE ${invClauses.join(' AND ')}`,
    invParams,
  );

  const expClauses: string[] = ['1=1'];
  const expParams: string[] = [];
  if (startDate) {
    expClauses.push('expense_date >= ?');
    expParams.push(startDate);
  }
  if (endDate) {
    expClauses.push('expense_date <= ?');
    expParams.push(endDate);
  }
  const expAgg = await db.getFirstAsync<{ total_expenses: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS total_expenses FROM expenses WHERE ${expClauses.join(' AND ')}`,
    expParams,
  );

  const counts = await db.getFirstAsync<{
    customers_count: number;
    buyers_count: number;
    products_count: number;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM customers) AS customers_count,
       (SELECT COUNT(*) FROM buyers) AS buyers_count,
       (SELECT COUNT(*) FROM products) AS products_count`,
  );

  const recentInvRows = await db.getAllAsync<{
    id: string;
    invoice_number: string;
    party_type: string;
    party_id: string;
    invoice_date: string;
    total_amount: number;
    paid_amount: number;
    remaining_amount: number;
    notes: string | null;
    created_at: string;
    updated_at: string;
    party_name: string;
    party_phone: string | null;
    outbox_status: OutboxStatus | null;
  }>(
    `SELECT
       i.id, i.invoice_number, i.party_type, i.party_id, i.invoice_date,
       i.total_amount, i.paid_amount, i.remaining_amount, i.notes, i.created_at, i.updated_at,
       CASE
         WHEN i.party_type = 'CUSTOMER' THEN COALESCE(c.name, 'Customer')
         ELSE COALESCE(b.name, 'Buyer')
       END AS party_name,
       CASE
         WHEN i.party_type = 'CUSTOMER' THEN c.phone
         ELSE b.phone
       END AS party_phone,
       (SELECT o.status FROM sync_outbox o WHERE o.entity = 'invoice' AND o.entity_id = i.id AND o.action = 'create' LIMIT 1) AS outbox_status
     FROM invoices i
     LEFT JOIN customers c ON i.party_type = 'CUSTOMER' AND c.id = i.party_id
     LEFT JOIN buyers b ON i.party_type = 'BUYER' AND b.id = i.party_id
     WHERE ${invClauses.map((c) => (c === '1=1' ? '1=1' : `i.${c}`)).join(' AND ')}
     ORDER BY i.invoice_date DESC, i.created_at DESC
     LIMIT 10`,
    invParams,
  );

  const payClauses: string[] = ['1=1'];
  const payParams: string[] = [];
  if (startDate) {
    payClauses.push('p.payment_date >= ?');
    payParams.push(startDate);
  }
  if (endDate) {
    payClauses.push('p.payment_date <= ?');
    payParams.push(endDate);
  }
  const recentPayRows = await db.getAllAsync<{
    id: string;
    invoice_id: string;
    invoice_number: string;
    party_type: PartyType;
    party_name: string;
    amount: number;
    payment_date: string;
    notes: string | null;
    created_at: string;
    outbox_status: OutboxStatus | null;
  }>(
    `SELECT
       p.id, p.invoice_id, i.invoice_number, i.party_type,
       CASE
         WHEN i.party_type = 'CUSTOMER' THEN COALESCE(c.name, 'Customer')
         ELSE COALESCE(b.name, 'Buyer')
       END AS party_name,
       p.amount, p.payment_date, p.notes, p.created_at,
       (SELECT o.status FROM sync_outbox o WHERE o.entity = 'payment' AND o.entity_id = p.id AND o.action = 'create' LIMIT 1) AS outbox_status
     FROM payments p
     INNER JOIN invoices i ON i.id = p.invoice_id
     LEFT JOIN customers c ON i.party_type = 'CUSTOMER' AND c.id = i.party_id
     LEFT JOIN buyers b ON i.party_type = 'BUYER' AND b.id = i.party_id
     WHERE ${payClauses.join(' AND ')}
     ORDER BY p.payment_date DESC, p.created_at DESC
     LIMIT 10`,
    payParams,
  );

  return {
    totalBilledPaise: agg?.total_billed ?? 0,
    totalJamaPaise: agg?.total_jama ?? 0,
    totalBakiPaise: agg?.total_baki ?? 0,
    totalExpensesPaise: expAgg?.total_expenses ?? 0,
    totalInvoicesCount: agg?.total_count ?? 0,
    paidBillsCount: agg?.paid_count ?? 0,
    pendingBillsCount: agg?.pending_count ?? 0,
    customersCount: counts?.customers_count ?? 0,
    buyersCount: counts?.buyers_count ?? 0,
    productsCount: counts?.products_count ?? 0,
    recentInvoices: recentInvRows.map((r) => ({
      id: r.id,
      invoiceNumber: r.invoice_number,
      partyType: r.party_type,
      partyId: r.party_id,
      invoiceDate: r.invoice_date,
      totalAmount: r.total_amount,
      paidAmount: r.paid_amount,
      remainingAmount: r.remaining_amount,
      notes: r.notes,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      partyName: r.party_name,
      partyPhone: r.party_phone,
      outboxStatus: r.outbox_status,
      notOnLaptop: Boolean(r.outbox_status),
    })),
    recentPayments: recentPayRows.map((r) => ({
      id: r.id,
      invoiceId: r.invoice_id,
      invoiceNumber: r.invoice_number,
      partyType: r.party_type,
      partyName: r.party_name,
      amount: r.amount,
      paymentDate: r.payment_date,
      notes: r.notes,
      createdAt: r.created_at,
      outboxStatus: r.outbox_status,
      notOnLaptop: Boolean(r.outbox_status),
    })),
  };
}

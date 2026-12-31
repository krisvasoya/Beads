import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const secureMemory = new Map<string, string>();
vi.mock('expo-secure-store', () => ({
  setItemAsync: vi.fn(async (k: string, v: string) => {
    secureMemory.set(k, v);
  }),
  getItemAsync: vi.fn(async (k: string) => secureMemory.get(k) ?? null),
  deleteItemAsync: vi.fn(async (k: string) => {
    secureMemory.delete(k);
  }),
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: vi.fn(),
}));

import type { SqlBindValue, SqlDatabase } from '../src/db/driver';
import {
  applySyncResponseAtomically,
  createExpenseOffline,
  createInvoiceOffline,
  createPartyOffline,
  createProductOffline,
  deleteExpenseOffline,
  deletePartyOffline,
  deleteProductOffline,
  dismissOutboxEntry,
  getOutboxCounts,
  listOutboxEntries,
  preparePendingSyncOperations,
  recordPaymentOffline,
  retryOutboxEntry,
  updateExpenseOffline,
  updatePartyOffline,
  updateProductOffline,
} from '../src/db/offlineMutations';
import { initializeDatabase } from '../src/db/schema';
import {
  getDashboardSummary,
  getInvoiceDetail,
  listExpenses,
  listInvoices,
  listParties,
  listProducts,
  replaceSnapshotInTransaction,
} from '../src/db/snapshotStore';
import { computeLineAmountPaise } from '../src/domain/currency';
import { mergePendingOutboxEntries } from '../src/domain/outboxMerge';
import {
  loadPairingConfig,
  loadPairingToken,
  savePairingConfig,
  savePairingToken,
  unpairPreservingPendingChanges,
} from '../src/services/pairingStore';
import { pingDesktop, syncWithDesktop, type FetchLike } from '../src/services/syncClient';
import type { OutboxEntryRow, SyncResponse, SyncSnapshot } from '../src/types/sync';

function createTempSqliteDb(): { db: SqlDatabase; cleanup: () => void } {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shayona_p3_test_'));
  const dbPath = path.join(tempDir, 'test.db');
  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA foreign_keys = ON;');

  const wrapConn = (conn: DatabaseSync) => ({
    execAsync: async (sql: string) => {
      conn.exec(sql);
    },
    runAsync: async (sql: string, params: SqlBindValue[] = []) => {
      conn.prepare(sql).run(...params);
    },
    getAllAsync: async <T>(sql: string, params: SqlBindValue[] = []) => {
      return conn.prepare(sql).all(...params) as T[];
    },
    getFirstAsync: async <T>(sql: string, params: SqlBindValue[] = []) => {
      const row = conn.prepare(sql).get(...params);
      return (row as T | undefined) ?? null;
    },
  });

  const db: SqlDatabase = {
    ...wrapConn(raw),
    withTransactionAsync: async (task) => {
      const txConn = new DatabaseSync(dbPath);
      txConn.exec('PRAGMA foreign_keys = ON;');
      txConn.exec('BEGIN');
      try {
        await task(wrapConn(txConn));
        txConn.exec('COMMIT');
      } catch (err) {
        txConn.exec('ROLLBACK');
        throw err;
      } finally {
        txConn.close();
      }
    },
  };

  return {
    db,
    cleanup: () => {
      raw.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    },
  };
}

function baseSnapshot(overrides: Partial<SyncSnapshot> = {}): SyncSnapshot {
  return {
    generatedAt: '2026-12-31T10:00:00Z',
    profile: {
      id: 'prof-1',
      name: 'Owner',
      email: null,
      phone: '9825000001',
      shopName: 'SHAYONA BEADS',
      address: 'Rajkot',
      language: 'en',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-12-31T00:00:00Z',
    },
    customers: [
      {
        id: 'cust-desk-1',
        name: 'Piyush Bhai',
        phone: '9825098250',
        address: 'Jetpur',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
    ],
    buyers: [
      {
        id: 'buy-desk-1',
        name: 'Mahavir Traders',
        phone: '9712345678',
        address: 'Ahmedabad',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
    ],
    products: [
      {
        id: 'prod-desk-1',
        name: 'Rose Gold Beads',
        unit: 'KG',
        sellingRate: 74960,
        description: null,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
    ],
    invoices: [
      {
        id: 'inv-desk-1',
        invoiceNumber: 'INV-0001',
        partyType: 'CUSTOMER',
        partyId: 'cust-desk-1',
        invoiceDate: '2026-12-31',
        totalAmount: 100000, // ₹1,000.00
        paidAmount: 0,
        remainingAmount: 100000,
        notes: null,
        createdAt: '2026-12-31T08:30:00Z',
        updatedAt: '2026-12-31T08:30:00Z',
      },
    ],
    invoiceItems: [
      {
        id: 'item-desk-1',
        invoiceId: 'inv-desk-1',
        itemName: 'Rose Gold Beads',
        quantity: 1,
        rate: 100000,
        amount: 100000,
        createdAt: '2026-12-31T08:30:00Z',
      },
    ],
    payments: [],
    expenses: [
      {
        id: 'exp-desk-1',
        expenseDate: '2026-12-31',
        amount: 50000,
        createdAt: '2026-12-31T08:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
    ],
    ...overrides,
  };
}

describe('Phase 3 Mobile Offline Billing, CRUD, Outbox Merging & Sync Conflicts', () => {
  const cleanups: Array<() => void> = [];

  const openDb = async () => {
    const handle = createTempSqliteDb();
    cleanups.push(handle.cleanup);
    await initializeDatabase(handle.db);
    return handle.db;
  };

  beforeEach(() => {
    secureMemory.clear();
  });

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it('creates walk-in customer before its bill, keeps initial payment inside bill, uses monotonic M1-NNNN numbers, and matches desktop rounding', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, baseSnapshot());

    // Desktop half-up rounding parity: 2.555 * 74960 = 191522.8 -> 191523 paise
    expect(computeLineAmountPaise(2.555, 74960)).toBe(191523);

    const detail = await createInvoiceOffline(db, 'M1', {
      partyMode: 'WALK_IN_CUSTOMER',
      walkInCustomerName: 'Ramesh Bhai',
      walkInCustomerPhone: '9876543210',
      invoiceDate: '2026-12-31',
      items: [{ itemName: '3.8 rose gold', quantity: 2.555, rate: 74960 }],
      paidAmount: 100000, // ₹1,000.00 initial Jama
      notes: 'Counter walk-in',
    });

    expect(detail.invoice.invoiceNumber).toBe('M1-0001');
    expect(detail.invoice.totalAmount).toBe(191523);
    expect(detail.invoice.paidAmount).toBe(100000);
    expect(detail.invoice.remainingAmount).toBe(91523);
    expect(detail.payments).toHaveLength(1);

    // Outbox must contain customer.create first, then invoice.create (NO separate payment.create for initial payment!)
    const outbox = await listOutboxEntries(db, 'PENDING');
    expect(outbox).toHaveLength(2);
    expect(outbox[0]?.entity).toBe('customer');
    expect(outbox[0]?.action).toBe('create');
    expect(outbox[0]?.entityId).toBe(detail.invoice.partyId);
    expect(outbox[1]?.entity).toBe('invoice');
    expect(outbox[1]?.action).toBe('create');
    expect(outbox[1]?.entityId).toBe(detail.invoice.id);
    const invPayload = JSON.parse(outbox[1]!.payloadJson) as { paidAmount: number; invoiceNumber: string };
    expect(invPayload.paidAmount).toBe(100000);
    expect(invPayload.invoiceNumber).toBe('M1-0001');

    // Deleting a customer with an invoice is blocked cleanly
    await expect(deletePartyOffline(db, 'CUSTOMER', detail.invoice.partyId)).rejects.toThrow(
      /existing invoice/i,
    );

    // Create a second bill -> M1-0002; even after snapshot replacement, M1-0001/M1-0002 are never reused
    const second = await createInvoiceOffline(db, 'M1', {
      partyMode: 'EXISTING_BUYER',
      partyId: 'buy-desk-1',
      invoiceDate: '2026-12-31',
      items: [{ itemName: 'Beads', quantity: 1, rate: 50000 }],
      paidAmount: 0,
    });
    expect(second.invoice.invoiceNumber).toBe('M1-0002');

    await replaceSnapshotInTransaction(db, baseSnapshot());
    const third = await createInvoiceOffline(db, 'M1', {
      partyMode: 'EXISTING_CUSTOMER',
      partyId: 'cust-desk-1',
      invoiceDate: '2026-12-31',
      items: [{ itemName: 'Beads', quantity: 1, rate: 50000 }],
      paidAmount: 0,
    });
    expect(third.invoice.invoiceNumber).toBe('M1-0003');
  });

  it('merges pending CRUD edits & deletes per record (including preserving first baseUpdatedAt)', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, baseSnapshot());

    // 1. Offline create + edit -> merged into one create with latest payload
    const newProd = await createProductOffline(db, {
      name: 'Temp Bead',
      unit: 'PCS',
      sellingRate: 1000,
    });
    await updateProductOffline(db, newProd.id, {
      name: 'Temp Bead XL',
      unit: 'KG',
      sellingRate: 2500,
      description: 'Updated',
    });

    // 2. Offline create + edit + delete -> cancels out completely (sends nothing!)
    const tempCustId = await createPartyOffline(db, 'CUSTOMER', { name: 'Short Lived' });
    await updatePartyOffline(db, 'CUSTOMER', tempCustId, { name: 'Edited Once' });
    await deletePartyOffline(db, 'CUSTOMER', tempCustId);

    // 3. Server buyer edited twice offline -> one update keeping FIRST server updatedAt ('2026-12-31T08:00:00Z')
    await updatePartyOffline(db, 'BUYER', 'buy-desk-1', { name: 'Mahavir V1', phone: '9712345678' });
    await updatePartyOffline(db, 'BUYER', 'buy-desk-1', { name: 'Mahavir V2', phone: '9712345678' });

    // 4. Server expense edited then deleted -> one delete keeping FIRST server updatedAt ('2026-12-31T08:00:00Z')
    await updateExpenseOffline(db, 'exp-desk-1', { expenseDate: '2026-12-31', amount: 75000 });
    await deleteExpenseOffline(db, 'exp-desk-1');

    // 5. Pure offline create + delete for product -> cancels out
    const prod2 = await createProductOffline(db, { name: 'Gone', unit: 'KG', sellingRate: 500 });
    await deleteProductOffline(db, prod2.id);

    const ops = await preparePendingSyncOperations(db);
    expect(ops).toHaveLength(3);

    const prodOp = ops.find((o) => o.entity === 'product' && o.entityId === newProd.id);
    expect(prodOp?.action).toBe('create');
    expect(prodOp?.baseUpdatedAt).toBeNull();
    expect(prodOp?.payload).toMatchObject({ name: 'Temp Bead XL', unit: 'KG', sellingRate: 2500 });

    const buyerOp = ops.find((o) => o.entity === 'buyer' && o.entityId === 'buy-desk-1');
    expect(buyerOp?.action).toBe('update');
    expect(buyerOp?.baseUpdatedAt).toBe('2026-12-31T08:00:00Z');
    expect(buyerOp?.payload).toMatchObject({ name: 'Mahavir V2' });

    const expOp = ops.find((o) => o.entity === 'expense' && o.entityId === 'exp-desk-1');
    expect(expOp?.action).toBe('delete');
    expect(expOp?.baseUpdatedAt).toBe('2026-12-31T08:00:00Z');

    // Also verify pure merger function directly when given uncompacted sequential entries
    const synthetic: OutboxEntryRow[] = [
      {
        id: '1',
        entity: 'customer',
        action: 'update',
        entityId: 'c1',
        baseUpdatedAt: 'T0',
        payloadJson: '{"name":"A"}',
        status: 'PENDING',
        errorMessage: null,
        createdAt: '2026-01-01T00:00:01Z',
        updatedAt: '2026-01-01T00:00:01Z',
      },
      {
        id: '2',
        entity: 'customer',
        action: 'update',
        entityId: 'c1',
        baseUpdatedAt: 'T1_LOCAL',
        payloadJson: '{"name":"B"}',
        status: 'PENDING',
        errorMessage: null,
        createdAt: '2026-01-01T00:00:02Z',
        updatedAt: '2026-01-01T00:00:02Z',
      },
      {
        id: '3',
        entity: 'product',
        action: 'create',
        entityId: 'p1',
        baseUpdatedAt: null,
        payloadJson: '{"name":"X"}',
        status: 'PENDING',
        errorMessage: null,
        createdAt: '2026-01-01T00:00:03Z',
        updatedAt: '2026-01-01T00:00:03Z',
      },
      {
        id: '4',
        entity: 'product',
        action: 'delete',
        entityId: 'p1',
        baseUpdatedAt: 'T2_LOCAL',
        payloadJson: '{}',
        status: 'PENDING',
        errorMessage: null,
        createdAt: '2026-01-01T00:00:04Z',
        updatedAt: '2026-01-01T00:00:04Z',
      },
    ];
    const merged = mergePendingOutboxEntries(synthetic);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.baseUpdatedAt).toBe('T0');
    expect(merged[0]?.payloadJson).toBe('{"name":"B"}');
  });

  it('handles lost response + retry with zero duplicates and survives app closing mid-sync', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, baseSnapshot());

    const bill = await createInvoiceOffline(db, 'M1', {
      partyMode: 'EXISTING_CUSTOMER',
      partyId: 'cust-desk-1',
      invoiceDate: '2026-12-31',
      items: [{ itemName: 'Rose Gold Beads', quantity: 2, rate: 50000 }],
      paidAmount: 20000,
    });
    const payAfter = await recordPaymentOffline(db, {
      invoiceId: bill.invoice.id,
      amount: 30000,
      paymentDate: '2026-12-31',
      notes: 'Cash second pay',
    });
    expect(payAfter.invoice.paidAmount).toBe(50000);
    expect(payAfter.invoice.remainingAmount).toBe(50000);

    const opsAttempt1 = await preparePendingSyncOperations(db);
    expect(opsAttempt1).toHaveLength(2); // invoice.create + subsequent payment.create

    // Simulate desktop applying ops on Attempt 1, then network drops BEFORE response reaches phone (or app closes mid-sync!)
    const serverInvoices = [...baseSnapshot().invoices];
    const serverPayments = [...baseSnapshot().payments];
    let networkCalls = 0;

    const flakyFetch: FetchLike = async (_url, init) => {
      networkCalls += 1;
      const body = JSON.parse(String(init?.body)) as { operations: typeof opsAttempt1 };
      const results = body.operations.map((op) => {
        if (op.entity === 'invoice' && !serverInvoices.some((i) => i.id === op.entityId)) {
          serverInvoices.push({
            id: op.entityId,
            invoiceNumber: String(op.payload.invoiceNumber),
            partyType: String(op.payload.partyType),
            partyId: String(op.payload.partyId),
            invoiceDate: String(op.payload.invoiceDate),
            totalAmount: 100000,
            paidAmount: 20000,
            remainingAmount: 80000,
            notes: null,
            createdAt: '2026-12-31T10:05:00Z',
            updatedAt: '2026-12-31T10:05:00Z',
          });
          serverPayments.push({
            id: 'srv-init-pay',
            invoiceId: op.entityId,
            amount: 20000,
            paymentDate: String(op.payload.invoiceDate),
            notes: 'Initial',
            createdAt: '2026-12-31T10:05:00Z',
            updatedAt: '2026-12-31T10:05:00Z',
          });
        } else if (op.entity === 'payment' && !serverPayments.some((p) => p.id === op.entityId)) {
          serverPayments.push({
            id: op.entityId,
            invoiceId: String(op.payload.invoiceId),
            amount: Number(op.payload.amount),
            paymentDate: String(op.payload.paymentDate),
            notes: (op.payload.notes as string | null) ?? null,
            createdAt: '2026-12-31T10:06:00Z',
            updatedAt: '2026-12-31T10:06:00Z',
          });
          const inv = serverInvoices.find((i) => i.id === String(op.payload.invoiceId))!;
          inv.paidAmount += Number(op.payload.amount);
          inv.remainingAmount -= Number(op.payload.amount);
        }
        return { opId: op.opId, status: 'applied' as const, message: 'Applied' };
      });

      if (networkCalls === 1) {
        // Response lost / app closed mid-sync!
        throw new TypeError('Connection reset before response received');
      }

      const resp: SyncResponse = {
        results,
        mutated: networkCalls === 1,
        snapshot: baseSnapshot({ invoices: serverInvoices, payments: serverPayments }),
      };
      return new Response(JSON.stringify(resp), { status: 200 });
    };

    await expect(syncWithDesktop('192.168.1.5', 8787, 'tok', opsAttempt1, flakyFetch)).rejects.toThrow();

    // App restarts after mid-sync crash: pending outbox entries & local invoice MUST still be present!
    expect((await getOutboxCounts(db)).pending).toBe(2);
    expect((await getInvoiceDetail(db, bill.invoice.id))?.invoice.paidAmount).toBe(50000);

    // Retry sync -> succeeds cleanly, server has zero duplicates, outbox is now empty
    const opsAttempt2 = await preparePendingSyncOperations(db);
    const resp2 = await syncWithDesktop('192.168.1.5', 8787, 'tok', opsAttempt2, flakyFetch);
    const reconciled = await applySyncResponseAtomically(db, resp2, 'M1');
    expect(reconciled.appliedCount).toBe(2);
    expect((await getOutboxCounts(db)).pending).toBe(0);
    expect(serverInvoices.filter((i) => i.id === bill.invoice.id)).toHaveLength(1);
    expect(serverPayments.filter((p) => p.invoiceId === bill.invoice.id)).toHaveLength(2);
  });

  it('surfaces edits on both sides as CONFLICT and concurrent overpayment on same Baki as REJECTED in Needs attention', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, baseSnapshot());

    // Edit customer C1 on phone (while desktop concurrently modified C1)
    await updatePartyOffline(db, 'CUSTOMER', 'cust-desk-1', {
      name: 'Phone Renamed Cust',
      phone: '9825098250',
    });

    // Record ₹800.00 payment on inv-desk-1 (phone thinks Baki is ₹1,000.00)
    await recordPaymentOffline(db, {
      invoiceId: 'inv-desk-1',
      amount: 80000,
      paymentDate: '2026-12-31',
      notes: 'Offline ₹800 collection',
    });

    const ops = await preparePendingSyncOperations(db);
    expect(ops).toHaveLength(2);
    const editOp = ops.find((o) => o.entity === 'customer')!;
    const payOp = ops.find((o) => o.entity === 'payment')!;

    // Desktop concurrently edited C1 and recorded a ₹500.00 payment on inv-desk-1 (leaving ₹500.00 Baki)
    const desktopUpdatedSnapshot = baseSnapshot({
      customers: [
        {
          id: 'cust-desk-1',
          name: 'Desktop Renamed Cust',
          phone: '9825098250',
          address: 'Rajkot New',
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-31T09:50:00Z',
        },
      ],
      invoices: [
        {
          id: 'inv-desk-1',
          invoiceNumber: 'INV-0001',
          partyType: 'CUSTOMER',
          partyId: 'cust-desk-1',
          invoiceDate: '2026-12-31',
          totalAmount: 100000,
          paidAmount: 50000,
          remainingAmount: 50000,
          notes: null,
          createdAt: '2026-12-31T08:30:00Z',
          updatedAt: '2026-12-31T09:50:00Z',
        },
      ],
    });

    const mockResp: SyncResponse = {
      results: [
        {
          opId: editOp.opId,
          status: 'conflict',
          message: 'Customer was modified on desktop since last sync.',
        },
        {
          opId: payOp.opId,
          status: 'rejected',
          message: 'Payment amount cannot exceed the remaining balance due (Baki).',
        },
      ],
      mutated: false,
      snapshot: desktopUpdatedSnapshot,
    };

    const outcome = await applySyncResponseAtomically(db, mockResp, 'M1');
    expect(outcome.appliedCount).toBe(0);
    expect(outcome.attentionCount).toBe(2);

    // Neither conflict nor rejected payment is discarded! Both sit in Needs Attention.
    const conflicts = await listOutboxEntries(db, 'CONFLICT');
    const rejected = await listOutboxEntries(db, 'REJECTED');
    expect(conflicts).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(conflicts[0]?.errorMessage).toContain('modified on desktop');
    expect(rejected[0]?.errorMessage).toContain('exceed');

    // Local view reflects authoritative desktop state (no corrupted negative Baki)
    const inv1 = await getInvoiceDetail(db, 'inv-desk-1');
    expect(inv1?.invoice.remainingAmount).toBe(50000);
    const custs = await listParties(db, 'CUSTOMER');
    expect(custs[0]?.name).toBe('Desktop Renamed Cust');

    // Retry resets to PENDING; Dismiss deletes explicitly
    await retryOutboxEntry(db, conflicts[0]!.id);
    expect((await getOutboxCounts(db)).pending).toBe(1);
    await dismissOutboxEntry(db, rejected[0]!.id);
    expect((await getOutboxCounts(db)).attention).toBe(0);
  });

  it('never erases pending changes on snapshot download, revoked token, or unpair', async () => {
    const db = await openDb();
    await savePairingToken('tok-valid');
    await savePairingConfig(db, {
      ip: '192.168.1.5',
      port: 8787,
      prefix: 'M1',
      shopName: 'SHAYONA BEADS',
      lastSyncAt: null,
    });
    await replaceSnapshotInTransaction(db, baseSnapshot());

    // Create offline product & expense & invoice
    const p = await createProductOffline(db, { name: 'Offline Pearl', unit: 'KG', sellingRate: 45000 });
    await createExpenseOffline(db, { expenseDate: '2026-12-31', amount: 12000 });
    const inv = await createInvoiceOffline(db, 'M1', {
      partyMode: 'EXISTING_CUSTOMER',
      partyId: 'cust-desk-1',
      invoiceDate: '2026-12-31',
      items: [{ itemName: 'Offline Pearl', quantity: 1, rate: 45000 }],
      paidAmount: 0,
    });

    // 1. Downloading a snapshot without those offline items still reapplies them cleanly!
    await replaceSnapshotInTransaction(db, baseSnapshot());
    expect((await listProducts(db)).some((row) => row.id === p.id)).toBe(true);
    expect((await listExpenses(db)).some((row) => row.amount === 12000)).toBe(true);
    expect((await listInvoices(db)).some((row) => row.id === inv.invoice.id)).toBe(true);
    expect((await getDashboardSummary(db)).totalInvoicesCount).toBe(2);

    // 2. Revoked token error (401) leaves pending outbox completely intact
    const revokedFetch: FetchLike = async () =>
      new Response(JSON.stringify({ error: 'Invalid or revoked device token.' }), { status: 401 });
    await expect(pingDesktop('192.168.1.5', 8787, 'tok-valid', revokedFetch)).rejects.toMatchObject({
      code: 'TOKEN_REVOKED',
    });
    expect((await getOutboxCounts(db)).pending).toBe(3);

    // 3. Unpairing while pending changes exist removes token/config ONLY and preserves pending changes + offline records!
    const { preservedOutboxCount } = await unpairPreservingPendingChanges(db);
    expect(preservedOutboxCount).toBe(3);
    expect(await loadPairingToken()).toBeNull();
    expect(await loadPairingConfig(db)).toBeNull();
    expect((await getOutboxCounts(db)).pending).toBe(3);
    expect((await listInvoices(db)).some((row) => row.id === inv.invoice.id)).toBe(true);
  });
});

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
  dismissOutboxEntry,
  listOutboxEntries,
  preparePendingSyncOperations,
  recordPaymentOffline,
  updatePartyOffline,
} from '../src/db/offlineMutations';
import { initializeDatabase } from '../src/db/schema';
import {
  getInvoiceDetail,
  listInvoices,
  listParties,
  replaceSnapshotInTransaction,
} from '../src/db/snapshotStore';
import { outboxEntriesToSyncOperations } from '../src/domain/outboxMerge';
import type { OutboxEntryRow, SyncResponse, SyncSnapshot } from '../src/types/sync';

function createTempSqliteDb(): { db: SqlDatabase; cleanup: () => void } {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shayona_p3_edge_'));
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

function sampleSnapshot(overrides: Partial<SyncSnapshot> = {}): SyncSnapshot {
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
        id: 'cust-1',
        name: 'Piyush Original',
        phone: '9825098250',
        address: 'Jetpur',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
    ],
    buyers: [],
    products: [],
    invoices: [
      {
        id: 'inv-1',
        invoiceNumber: 'INV-0001',
        partyType: 'CUSTOMER',
        partyId: 'cust-1',
        invoiceDate: '2026-12-31',
        totalAmount: 100000,
        paidAmount: 0,
        remainingAmount: 100000,
        notes: null,
        createdAt: '2026-12-31T08:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
    ],
    invoiceItems: [
      {
        id: 'item-1',
        invoiceId: 'inv-1',
        itemName: 'Beads',
        quantity: 1,
        rate: 100000,
        amount: 100000,
        createdAt: '2026-12-31T08:00:00Z',
      },
    ],
    payments: [],
    expenses: [],
    ...overrides,
  };
}

describe('Phase 3 Hardening — 6 Critical Sync Edge Cases', () => {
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

  it('1. preserves edit made while sync is in flight and updates its baseUpdatedAt from returned snapshot', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, sampleSnapshot());

    // User makes Edit V1 offline
    await updatePartyOffline(db, 'CUSTOMER', 'cust-1', {
      name: 'Piyush V1',
      phone: '9825098250',
    });

    // Begin sync batch (simulates taking V1 in-flight right before network call)
    const mod = (await import('../src/db/offlineMutations')) as Record<string, unknown>;
    expect(typeof mod.prepareNextSyncBatch).toBe('function');
    const prepareNextSyncBatch = mod.prepareNextSyncBatch as (
      d: SqlDatabase,
    ) => Promise<ReturnType<typeof outboxEntriesToSyncOperations>>;

    const batch = await prepareNextSyncBatch(db);
    expect(batch).toHaveLength(1);
    expect(batch[0]?.payload).toMatchObject({ name: 'Piyush V1' });

    // WHILE sync is in flight, user edits the same customer to V2!
    await updatePartyOffline(db, 'CUSTOMER', 'cust-1', {
      name: 'Piyush V2',
      phone: '9825098250',
    });

    // Old sync (V1) returns applied with server's new updatedAt ('2026-12-31T10:15:00Z')
    const serverResp: SyncResponse = {
      results: [{ opId: batch[0]!.opId, status: 'applied', message: 'Customer updated.' }],
      mutated: true,
      snapshot: sampleSnapshot({
        customers: [
          {
            id: 'cust-1',
            name: 'Piyush V1',
            phone: '9825098250',
            address: 'Jetpur',
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-31T10:15:00Z',
          },
        ],
      }),
    };
    await applySyncResponseAtomically(db, serverResp, 'M1');

    // V2 MUST still be PENDING in outbox with baseUpdatedAt = '2026-12-31T10:15:00Z'!
    const nextOps = await preparePendingSyncOperations(db);
    expect(nextOps).toHaveLength(1);
    expect(nextOps[0]?.payload).toMatchObject({ name: 'Piyush V2' });
    expect(nextOps[0]?.baseUpdatedAt).toBe('2026-12-31T10:15:00Z');
    const custs = await listParties(db, 'CUSTOMER');
    expect(custs[0]?.name).toBe('Piyush V2');
  });

  it('2. exposes both conflict versions and resolves Keep Mine (current baseUpdatedAt) vs Keep Laptop', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, sampleSnapshot());

    await updatePartyOffline(db, 'CUSTOMER', 'cust-1', {
      name: 'Phone Edit',
      phone: '9825098250',
    });
    const [op] = await preparePendingSyncOperations(db);

    const serverT1 = '2026-12-31T11:00:00Z';
    await applySyncResponseAtomically(
      db,
      {
        results: [
          {
            opId: op!.opId,
            status: 'conflict',
            message: 'Customer was modified on desktop since last sync.',
          },
        ],
        mutated: false,
        snapshot: sampleSnapshot({
          customers: [
            {
              id: 'cust-1',
              name: 'Laptop Edit',
              phone: '9825098250',
              address: 'Surat',
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: serverT1,
            },
          ],
        }),
      },
      'M1',
    );

    const [conflict] = await listOutboxEntries(db, 'CONFLICT');
    expect(conflict).toBeDefined();

    const mod = (await import('../src/db/offlineMutations')) as Record<string, unknown>;
    expect(typeof mod.getConflictComparison).toBe('function');
    expect(typeof mod.resolveConflictKeepMine).toBe('function');
    expect(typeof mod.resolveConflictKeepLaptop).toBe('function');

    const getConflictComparison = mod.getConflictComparison as (
      d: SqlDatabase,
      entry: OutboxEntryRow,
    ) => Promise<{ mineSummary: string; laptopSummary: string | null }>;
    const resolveConflictKeepMine = mod.resolveConflictKeepMine as (
      d: SqlDatabase,
      id: string,
    ) => Promise<void>;

    const resolveConflictKeepLaptop = mod.resolveConflictKeepLaptop as (
      d: SqlDatabase,
      id: string,
    ) => Promise<void>;

    const cmp = await getConflictComparison(db, conflict!);
    expect(cmp.mineSummary).toContain('Phone Edit');
    expect(cmp.laptopSummary).toContain('Laptop Edit');

    // Option A: Keep Mine updates baseUpdatedAt to current serverT1 and reapplies Phone Edit locally
    await resolveConflictKeepMine(db, conflict!.id);
    const pending = await preparePendingSyncOperations(db);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.baseUpdatedAt).toBe(serverT1);
    expect((await listParties(db, 'CUSTOMER'))[0]?.name).toBe('Phone Edit');

    // Option B: On a fresh conflict (phone vs Laptop Final), Keep Laptop's drops the conflict & keeps Laptop Final
    const conflict2Id = conflict!.id;
    await applySyncResponseAtomically(
      db,
      {
        results: [{ opId: conflict2Id, status: 'conflict', message: 'Concurrent edit on desktop.' }],
        mutated: false,
        snapshot: sampleSnapshot({
          customers: [
            {
              id: 'cust-1',
              name: 'Laptop Final',
              phone: '9825098250',
              address: 'Surat',
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-31T12:00:00Z',
            },
          ],
        }),
      },
      'M1',
    );
    await resolveConflictKeepLaptop(db, conflict2Id);
    expect(await listOutboxEntries(db)).toHaveLength(0);
    expect((await listParties(db, 'CUSTOMER'))[0]?.name).toBe('Laptop Final');
  });

  it('3. keeps conflicted or rejected bill and payment visible on phone marked Not on laptop', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, sampleSnapshot());

    const bill = await createInvoiceOffline(db, 'M1', {
      partyMode: 'EXISTING_CUSTOMER',
      partyId: 'cust-1',
      invoiceDate: '2026-12-31',
      items: [{ itemName: 'Glass Beads', quantity: 1, rate: 50000 }],
      paidAmount: 10000,
    });
    const pay = await recordPaymentOffline(db, {
      invoiceId: 'inv-1',
      amount: 80000,
      paymentDate: '2026-12-31',
      notes: 'Cash collected',
    });

    const ops = await preparePendingSyncOperations(db);
    const invOp = ops.find((o) => o.entity === 'invoice')!;
    const payOp = ops.find((o) => o.entity === 'payment')!;

    await applySyncResponseAtomically(
      db,
      {
        results: [
          { opId: invOp.opId, status: 'rejected', message: 'Duplicate bill number.' },
          { opId: payOp.opId, status: 'rejected', message: 'Exceeds remaining Baki.' },
        ],
        mutated: false,
        snapshot: sampleSnapshot(),
      },
      'M1',
    );

    const allInvs = await listInvoices(db);
    const rejectedInv = allInvs.find((i) => i.id === bill.invoice.id) as unknown as {
      notOnLaptop?: boolean;
    };
    expect(rejectedInv).toBeDefined();
    expect(rejectedInv.notOnLaptop).toBe(true);

    const inv1Detail = await getInvoiceDetail(db, 'inv-1');
    const rejectedPay = inv1Detail?.payments.find((p) => p.id === pay.payments[0]?.id) as unknown as {
      notOnLaptop?: boolean;
    };
    expect(rejectedPay).toBeDefined();
    expect(rejectedPay.notOnLaptop).toBe(true);
  });

  it('4. reports discard impact and handles dependent bills when discarding a customer', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, sampleSnapshot());

    const bill = await createInvoiceOffline(db, 'M1', {
      partyMode: 'WALK_IN_CUSTOMER',
      walkInCustomerName: 'WalkIn Dependent',
      invoiceDate: '2026-12-31',
      items: [{ itemName: 'Item', quantity: 1, rate: 25000 }],
      paidAmount: 0,
    });
    const outbox = await listOutboxEntries(db, 'PENDING');
    const custOutbox = outbox.find((o) => o.entity === 'customer')!;

    const mod = (await import('../src/db/offlineMutations')) as Record<string, unknown>;
    expect(typeof mod.inspectDiscardImpact).toBe('function');
    const inspectDiscardImpact = mod.inspectDiscardImpact as (
      d: SqlDatabase,
      id: string,
    ) => Promise<{ dependentInvoicesCount: number; summary: string }>;

    const impact = await inspectDiscardImpact(db, custOutbox.id);
    expect(impact.dependentInvoicesCount).toBe(1);
    expect(impact.summary).toContain('M1-0001');

    // Discarding the walk-in customer must also clean up its dependent bill so no orphan invoice stays in outbox
    await dismissOutboxEntry(db, custOutbox.id);
    const remainingOutbox = await listOutboxEntries(db);
    expect(remainingOutbox).toHaveLength(0);
    expect(await getInvoiceDetail(db, bill.invoice.id)).toBeNull();
  });

  it('5. sends at most 500 operations per request strictly in dependency order', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, sampleSnapshot());

    // Create 502 expenses + 1 invoice (total 503 pending ops)
    for (let i = 0; i < 502; i += 1) {
      await createExpenseOffline(db, { expenseDate: '2026-12-31', amount: 1000 + i });
    }
    await createPartyOffline(db, 'BUYER', { name: 'Buyer Late' });
    await createInvoiceOffline(db, 'M1', {
      partyMode: 'EXISTING_CUSTOMER',
      partyId: 'cust-1',
      invoiceDate: '2026-12-31',
      items: [{ itemName: 'Beads', quantity: 1, rate: 10000 }],
      paidAmount: 0,
    });

    const mod = (await import('../src/db/offlineMutations')) as Record<string, unknown>;
    expect(typeof mod.prepareNextSyncBatch).toBe('function');
    const prepareNextSyncBatch = mod.prepareNextSyncBatch as (
      d: SqlDatabase,
    ) => Promise<ReturnType<typeof outboxEntriesToSyncOperations>>;

    const batch1 = await prepareNextSyncBatch(db);
    expect(batch1).toHaveLength(500);
    // Priority-1 items must all come before invoice (priority 2); thus 0 invoices in batch1 of 500 when 503 priority-1 ops exist
    expect(batch1.every((o) => o.entity !== 'invoice' && o.entity !== 'payment')).toBe(true);
  });

  it('6. prevents two sync runs from running at the same time', async () => {
    const db = await openDb();
    await replaceSnapshotInTransaction(db, sampleSnapshot());

    const coordMod = (await import('../src/services/syncCoordinator').catch(() => null)) as
      | Record<string, unknown>
      | null;
    expect(coordMod).not.toBeNull();
    expect(typeof coordMod?.createSyncCoordinator).toBe('function');

    const createSyncCoordinator = coordMod!.createSyncCoordinator as () => {
      runSync: (
        d: SqlDatabase,
        cfg: { ip: string; port: number; prefix: string; shopName: string; lastSyncAt: string | null },
        tok: string,
        fetchFn: (url: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
      ) => Promise<{ skippedAlreadyRunning: boolean }>;
    };

    let fetchCount = 0;
    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });

    const slowFetch = async () => {
      fetchCount += 1;
      await gate;
      return new Response(
        JSON.stringify({ results: [], mutated: false, snapshot: sampleSnapshot() }),
        { status: 200 },
      );
    };

    const coordinator = createSyncCoordinator();
    const cfg = {
      ip: '192.168.1.5',
      port: 8787,
      prefix: 'M1',
      shopName: 'SHAYONA BEADS',
      lastSyncAt: null,
    };

    const p1 = coordinator.runSync(db, cfg, 'tok', slowFetch);
    await new Promise((r) => setTimeout(r, 20));
    const p2 = await coordinator.runSync(db, cfg, 'tok', slowFetch);
    expect(p2.skippedAlreadyRunning).toBe(true);

    releaseFetch();
    const res1 = await p1;
    expect(res1.skippedAlreadyRunning).toBe(false);
    expect(fetchCount).toBe(1);
  });
});

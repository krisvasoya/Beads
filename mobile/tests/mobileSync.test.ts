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
import { initializeDatabase } from '../src/db/schema';
import {
  clearBusinessSnapshot,
  getDashboardSummary,
  getInvoiceDetail,
  getPartyDetail,
  getShopProfile,
  listExpenses,
  listInvoices,
  listParties,
  listProducts,
  replaceSnapshotInTransaction,
} from '../src/db/snapshotStore';
import { formatCurrency } from '../src/domain/currency';
import { computeDashboardFromSnapshot, computePartySummariesFromSnapshot } from '../src/domain/summary';
import { getTranslations } from '../src/localization/translations';
import {
  clearPairingConfig,
  clearPairingToken,
  loadPairingConfig,
  loadPairingToken,
  parsePairingQrPayload,
  savePairingConfig,
  savePairingToken,
} from '../src/services/pairingStore';
import {
  fetchReadOnlySnapshot,
  pingDesktop,
  SyncClientError,
  type FetchLike,
} from '../src/services/syncClient';
import type { SyncSnapshot } from '../src/types/sync';

function createNodeSqliteAdapter(): { db: SqlDatabase; cleanup: () => void } {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shayona_mobile_test_'));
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
    // Matches expo-sqlite's withExclusiveTransactionAsync: opens a SEPARATE
    // SQLite connection for the transaction so queries mistakenly sent to the
    // outer connection run outside the transaction and do NOT roll back.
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

function makeSampleSnapshot(): SyncSnapshot {
  return {
    generatedAt: '2026-12-31T10:30:00Z',
    profile: {
      id: 'prof-1',
      name: 'Owner',
      email: null,
      phone: '9825000001',
      shopName: 'SHAYONA BEADS',
      address: 'Rajkot, Gujarat',
      language: 'gu',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-12-31T00:00:00Z',
    },
    customers: [
      {
        id: 'cust-1',
        name: 'Piyush Bhai',
        phone: '9825098250',
        address: 'Jetpur',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
      {
        id: 'cust-2',
        name: 'Kiran Beads',
        phone: '9898989898',
        address: 'Surat',
        createdAt: '2026-12-02T00:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
    ],
    buyers: [
      {
        id: 'buy-1',
        name: 'Mahavir Traders',
        phone: '9712345678',
        address: 'Ahmedabad',
        createdAt: '2026-12-05T00:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
    ],
    products: [
      {
        id: 'prod-1',
        name: '3.8 rose gold',
        unit: 'KG',
        sellingRate: 74960, // ₹749.60
        description: 'Premium glass beads',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
      {
        id: 'prod-2',
        name: '2.5 mm rose gold',
        unit: 'KG',
        sellingRate: 52966, // ₹529.66
        description: null,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-31T08:00:00Z',
      },
    ],
    invoices: [
      {
        id: 'inv-1',
        invoiceNumber: 'INV-0001',
        partyType: 'CUSTOMER',
        partyId: 'cust-1',
        invoiceDate: '2026-12-31',
        totalAmount: 8270300, // ₹82,703.00
        paidAmount: 5000000, // ₹50,000.00
        remainingAmount: 3270300, // ₹32,703.00
        notes: 'Partial cash',
        createdAt: '2026-12-31T09:00:00Z',
        updatedAt: '2026-12-31T09:00:00Z',
      },
      {
        id: 'inv-2',
        invoiceNumber: 'INV-0002',
        partyType: 'BUYER',
        partyId: 'buy-1',
        invoiceDate: '2026-12-30',
        totalAmount: 1500000, // ₹15,000.00
        paidAmount: 1500000, // ₹15,000.00
        remainingAmount: 0,
        notes: null,
        createdAt: '2026-12-30T11:00:00Z',
        updatedAt: '2026-12-30T11:00:00Z',
      },
    ],
    invoiceItems: [
      {
        id: 'item-1',
        invoiceId: 'inv-1',
        itemName: '3.8 rose gold',
        quantity: 75,
        rate: 74960,
        amount: 5622000,
        createdAt: '2026-12-31T09:00:00Z',
      },
      {
        id: 'item-2',
        invoiceId: 'inv-1',
        itemName: '2.5 mm rose gold',
        quantity: 50,
        rate: 52966,
        amount: 2648300,
        createdAt: '2026-12-31T09:00:00Z',
      },
      {
        id: 'item-3',
        invoiceId: 'inv-2',
        itemName: '3.8 rose gold',
        quantity: 20.011,
        rate: 74960,
        amount: 1500000,
        createdAt: '2026-12-30T11:00:00Z',
      },
    ],
    payments: [
      {
        id: 'pay-1',
        invoiceId: 'inv-1',
        amount: 5000000,
        paymentDate: '2026-12-31',
        notes: 'UPI deposit',
        createdAt: '2026-12-31T09:05:00Z',
        updatedAt: '2026-12-31T09:05:00Z',
      },
      {
        id: 'pay-2',
        invoiceId: 'inv-2',
        amount: 1500000,
        paymentDate: '2026-12-30',
        notes: 'Settled',
        createdAt: '2026-12-30T11:00:00Z',
        updatedAt: '2026-12-30T11:00:00Z',
      },
    ],
    expenses: [
      {
        id: 'exp-1',
        expenseDate: '2026-12-31',
        amount: 125050, // ₹1,250.50
        createdAt: '2026-12-31T10:00:00Z',
        updatedAt: '2026-12-31T10:00:00Z',
      },
    ],
  };
}

const cleanups: Array<() => void> = [];

function openTestDb(): SqlDatabase {
  const { db, cleanup } = createNodeSqliteAdapter();
  cleanups.push(cleanup);
  return db;
}

describe('Phase 2 Mobile Companion — Snapshot Sync, SQLite Totals & Error Handling', () => {
  beforeEach(() => {
    secureMemory.clear();
  });

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it('stores snapshot atomically in SQLite and matches desktop integer-paise totals & paid/pending counts (including part-paid bills)', async () => {
    const db = openTestDb();
    await initializeDatabase(db);

    const snapshot = makeSampleSnapshot();
    await replaceSnapshotInTransaction(db, snapshot);

    const expected = computeDashboardFromSnapshot(snapshot);
    const actual = await getDashboardSummary(db);

    // inv-1 is part-paid (paid=5000000 > 0 AND remaining=3270300 > 0) -> counted in BOTH Paid Bills and Pending Bills
    // inv-2 is fully paid (paid=1500000 > 0 AND remaining=0) -> counted in Paid Bills only
    expect(actual.totalBilledPaise).toBe(9770300);
    expect(actual.totalJamaPaise).toBe(6500000);
    expect(actual.totalBakiPaise).toBe(3270300);
    expect(actual.totalExpensesPaise).toBe(125050);
    expect(actual.totalInvoicesCount).toBe(2);
    expect(actual.paidBillsCount).toBe(2);
    expect(actual.pendingBillsCount).toBe(1);
    expect(actual).toEqual(expected);

    // Filtered dashboard (single day) matches desktop reference logic too
    const todayExpected = computeDashboardFromSnapshot(snapshot, '2026-12-31', '2026-12-31');
    const todayActual = await getDashboardSummary(db, '2026-12-31', '2026-12-31');
    expect(todayActual).toEqual(todayExpected);
    expect(todayActual.totalBilledPaise).toBe(8270300);
    expect(todayActual.totalBakiPaise).toBe(3270300);

    // Shop profile, parties, invoice detail, products, and expenses round-trip cleanly
    const prof = await getShopProfile(db);
    expect(prof?.shopName).toBe('SHAYONA BEADS');

    const customers = await listParties(db, 'CUSTOMER');
    expect(customers).toEqual(computePartySummariesFromSnapshot(snapshot, 'CUSTOMER'));
    expect(customers.find((c) => c.id === 'cust-1')?.totalBaki).toBe(3270300);

    const buyers = await listParties(db, 'BUYER');
    expect(buyers).toEqual(computePartySummariesFromSnapshot(snapshot, 'BUYER'));

    const buyerDetail = await getPartyDetail(db, 'BUYER', 'buy-1');
    expect(buyerDetail?.invoices).toHaveLength(1);
    expect(buyerDetail?.payments).toHaveLength(1);

    const bakiInvoices = await listInvoices(db, { paymentStatus: 'BAKI' });
    expect(bakiInvoices).toHaveLength(1);
    expect(bakiInvoices[0]?.invoiceNumber).toBe('INV-0001');

    const invDetail = await getInvoiceDetail(db, 'inv-1');
    expect(invDetail?.items).toHaveLength(2);
    expect(invDetail?.payments).toHaveLength(1);

    const products = await listProducts(db, 'rose gold');
    expect(products).toHaveLength(2);
    expect(products[0]?.sellingRate).toBe(52966);

    const expenses = await listExpenses(db);
    expect(expenses).toHaveLength(1);
    expect(expenses[0]?.amount).toBe(125050);

    // Replacing snapshot with updated data leaves zero stale records
    const nextSnapshot: SyncSnapshot = {
      ...snapshot,
      generatedAt: '2027-01-01T00:00:00Z',
      customers: [snapshot.customers[0]!],
      buyers: [],
      invoices: [],
      invoiceItems: [],
      payments: [],
      expenses: [],
    };
    await replaceSnapshotInTransaction(db, nextSnapshot);
    const afterSummary = await getDashboardSummary(db);
    expect(afterSummary.totalBilledPaise).toBe(0);
    expect(afterSummary.customersCount).toBe(1);
    expect(afterSummary.buyersCount).toBe(0);
  });

  it('rolls back failed snapshot import without corrupting existing offline data', async () => {
    const db = openTestDb();
    await initializeDatabase(db);
    const valid = makeSampleSnapshot();
    await replaceSnapshotInTransaction(db, valid);

    // Force an invalid FK (orphan invoice_item referencing missing invoice)
    const broken: SyncSnapshot = {
      ...valid,
      invoiceItems: [
        {
          id: 'bad-item',
          invoiceId: 'missing-invoice',
          itemName: 'Broken',
          quantity: 1,
          rate: 100,
          amount: 100,
          createdAt: '2026-12-31T00:00:00Z',
        },
      ],
    };

    await expect(replaceSnapshotInTransaction(db, broken)).rejects.toThrow();

    // Original snapshot (invoices, items, AND payments) must still be completely intact after rollback
    const summary = await getDashboardSummary(db);
    expect(summary.totalBilledPaise).toBe(9770300);
    expect(summary.totalInvoicesCount).toBe(2);
    expect(summary.recentPayments).toHaveLength(2);
    const inv1Detail = await getInvoiceDetail(db, 'inv-1');
    expect(inv1Detail?.items).toHaveLength(2);
    expect(inv1Detail?.payments).toHaveLength(1);
  });

  it('validates pairing QR, isolates token in SecureStore, and clears state on unpair', async () => {
    const db = openTestDb();
    await initializeDatabase(db);
    await replaceSnapshotInTransaction(db, makeSampleSnapshot());

    const rawQr = JSON.stringify({
      ip: '192.168.1.42',
      port: 8787,
      token: 'a'.repeat(64),
      prefix: 'M1',
      shopName: 'SHAYONA BEADS',
    });
    const parsed = parsePairingQrPayload(rawQr);
    expect(parsed.ip).toBe('192.168.1.42');
    expect(parsed.port).toBe(8787);
    expect(parsed.prefix).toBe('M1');

    expect(() => parsePairingQrPayload('not-json')).toThrow();
    expect(() =>
      parsePairingQrPayload(JSON.stringify({ ip: '', port: 8787, token: 'a'.repeat(64), prefix: 'M1' })),
    ).toThrow();
    expect(() =>
      parsePairingQrPayload(JSON.stringify({ ip: '1.2.3.4', port: 99999, token: 'a'.repeat(64), prefix: 'M1' })),
    ).toThrow();
    expect(() =>
      parsePairingQrPayload(JSON.stringify({ ip: '1.2.3.4', port: 8787, token: 'short', prefix: 'M1' })),
    ).toThrow();

    await savePairingToken(parsed.token);
    await savePairingConfig(db, {
      ip: parsed.ip,
      port: parsed.port,
      prefix: parsed.prefix,
      shopName: parsed.shopName,
      lastSyncAt: null,
    });
    expect(await loadPairingToken()).toBe(parsed.token);
    expect((await loadPairingConfig(db))?.prefix).toBe('M1');

    // Unpair wipes token and offline business tables cleanly
    await clearPairingToken();
    await clearPairingConfig(db);
    await clearBusinessSnapshot(db);
    expect(await loadPairingToken()).toBeNull();
    expect(await loadPairingConfig(db)).toBeNull();
    expect((await getDashboardSummary(db)).totalInvoicesCount).toBe(0);
  });

  it('classifies unreachable laptop, sync disabled (503), and revoked token (401)', async () => {
    const unreachableFetch: FetchLike = async () => {
      throw new TypeError('Network request failed');
    };
    await expect(pingDesktop('192.168.1.10', 8787, 'tok', unreachableFetch)).rejects.toMatchObject({
      code: 'UNREACHABLE',
    });

    const syncOffFetch: FetchLike = async () =>
      new Response(JSON.stringify({ error: 'Mobile sync is disabled on desktop.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    await expect(
      fetchReadOnlySnapshot('192.168.1.10', 8787, 'tok', syncOffFetch),
    ).rejects.toMatchObject({ code: 'SYNC_OFF' });

    const revokedFetch: FetchLike = async () =>
      new Response(JSON.stringify({ error: 'Invalid or revoked device token.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    try {
      await pingDesktop('192.168.1.10', 8787, 'tok', revokedFetch);
      throw new Error('should have failed');
    } catch (err) {
      expect(err).toBeInstanceOf(SyncClientError);
      expect((err as SyncClientError).code).toBe('TOKEN_REVOKED');
    }

    const okSnapshot = makeSampleSnapshot();
    const okFetch: FetchLike = async (url, init) => {
      expect(String(url)).toBe('http://192.168.1.10:8787/v1/sync');
      expect((init?.headers as Record<string, string>)?.Authorization).toBe('Bearer valid-token');
      expect(init?.body).toBe(JSON.stringify({ operations: [] }));
      return new Response(
        JSON.stringify({ results: [], mutated: false, snapshot: okSnapshot }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };
    const downloaded = await fetchReadOnlySnapshot('192.168.1.10', 8787, 'valid-token', okFetch);
    expect(downloaded.invoices).toHaveLength(2);
    expect(downloaded.profile.shopName).toBe('SHAYONA BEADS');
  });

  it('formats Indian integer paise accurately and provides EN & GU messages', () => {
    expect(formatCurrency(0)).toBe('₹0.00');
    expect(formatCurrency(8270300)).toBe('₹82,703.00');
    expect(formatCurrency(12500050)).toBe('₹1,25,000.50');
    expect(formatCurrency(-505)).toBe('-₹5.05');

    for (const lang of ['en', 'gu'] as const) {
      const tr = getTranslations(lang);
      expect(tr.sync.errors.UNREACHABLE.length).toBeGreaterThan(10);
      expect(tr.sync.errors.SYNC_OFF.length).toBeGreaterThan(10);
      expect(tr.sync.errors.TOKEN_REVOKED.length).toBeGreaterThan(10);
      expect(tr.tabs.dashboard.length).toBeGreaterThan(0);
      expect(tr.tabs.buyers.length).toBeGreaterThan(0);
    }
  });
});

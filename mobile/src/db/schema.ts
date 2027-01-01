import type { SqlDatabase } from './driver';

export const MOBILE_SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_profile (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT,
  email TEXT,
  phone TEXT,
  shop_name TEXT NOT NULL,
  address TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS buyers (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  selling_rate INTEGER NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY NOT NULL,
  invoice_number TEXT NOT NULL,
  party_type TEXT NOT NULL CHECK (party_type IN ('CUSTOMER', 'BUYER')),
  party_id TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  total_amount INTEGER NOT NULL,
  paid_amount INTEGER NOT NULL,
  remaining_amount INTEGER NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices (invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_party ON invoices (party_type, party_id);

CREATE TABLE IF NOT EXISTS invoice_items (
  id TEXT PRIMARY KEY NOT NULL,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  quantity REAL NOT NULL,
  rate INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_items_invoice ON invoice_items (invoice_id);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY NOT NULL,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  payment_date TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments (payment_date DESC);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY NOT NULL,
  expense_date TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses (expense_date DESC);

CREATE TABLE IF NOT EXISTS sync_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  entity TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  entity_id TEXT NOT NULL,
  base_updated_at TEXT,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_FLIGHT', 'CONFLICT', 'REJECTED')),
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_outbox_status ON sync_outbox (status, created_at);
CREATE INDEX IF NOT EXISTS idx_outbox_entity ON sync_outbox (entity, entity_id);
`;

export async function initializeDatabase(db: SqlDatabase): Promise<void> {
  await db.execAsync(MOBILE_SCHEMA_SQL);

  // Migrate legacy sync_outbox schema if it lacked 'IN_FLIGHT' in its CHECK constraint
  const tableDef = await db.getFirstAsync<{ sql: string }>(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sync_outbox'",
  );
  if (tableDef?.sql && !tableDef.sql.includes('IN_FLIGHT')) {
    await db.withTransactionAsync(async (txn) => {
      await txn.execAsync(`
        CREATE TABLE sync_outbox_v2 (
          id TEXT PRIMARY KEY NOT NULL,
          entity TEXT NOT NULL,
          action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
          entity_id TEXT NOT NULL,
          base_updated_at TEXT,
          payload_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_FLIGHT', 'CONFLICT', 'REJECTED')),
          error_message TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO sync_outbox_v2
          (id, entity, action, entity_id, base_updated_at, payload_json, status, error_message, created_at, updated_at)
        SELECT id, entity, action, entity_id, base_updated_at, payload_json, status, error_message, created_at, updated_at
        FROM sync_outbox;
        DROP TABLE sync_outbox;
        ALTER TABLE sync_outbox_v2 RENAME TO sync_outbox;
        CREATE INDEX IF NOT EXISTS idx_outbox_status ON sync_outbox (status, created_at);
        CREATE INDEX IF NOT EXISTS idx_outbox_entity ON sync_outbox (entity, entity_id);
      `);
    });
  }
}

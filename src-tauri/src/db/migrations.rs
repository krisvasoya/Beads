use rusqlite::Connection;

pub struct Migration {
    pub version: i64,
    pub name: &'static str,
    pub sql: &'static str,
}

pub const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        name: "001_initial_schema",
        sql: r#"
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  name TEXT,
  email TEXT,
  phone TEXT,
  shop_name TEXT NOT NULL DEFAULT 'Shayona Enterprise',
  address TEXT,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'gu')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  phone TEXT,
  address TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'PENDING_CREATE',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sqlite_customers_user
  ON customers(user_id, deleted_locally, name);
CREATE INDEX IF NOT EXISTS idx_sqlite_customers_phone
  ON customers(user_id, deleted_locally, phone);

CREATE TABLE IF NOT EXISTS buyers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  phone TEXT,
  address TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'PENDING_CREATE',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sqlite_buyers_user
  ON buyers(user_id, deleted_locally, name);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  invoice_number TEXT NOT NULL CHECK (length(trim(invoice_number)) > 0),
  party_type TEXT NOT NULL CHECK (party_type IN ('CUSTOMER', 'BUYER')),
  party_id TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  paid_amount INTEGER NOT NULL CHECK (paid_amount >= 0),
  remaining_amount INTEGER NOT NULL CHECK (remaining_amount >= 0),
  notes TEXT,
  pdf_path TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'PENDING_CREATE',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sqlite_invoices_active_number
  ON invoices(user_id, invoice_number)
  WHERE deleted_locally = 0;
CREATE INDEX IF NOT EXISTS idx_sqlite_invoices_user_date
  ON invoices(user_id, deleted_locally, invoice_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sqlite_invoices_party
  ON invoices(user_id, party_type, party_id);

CREATE TABLE IF NOT EXISTS invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  item_name TEXT NOT NULL CHECK (length(trim(item_name)) > 0),
  quantity REAL NOT NULL CHECK (quantity > 0),
  rate INTEGER NOT NULL CHECK (rate >= 0),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sqlite_items_invoice
  ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_sqlite_items_user
  ON invoice_items(user_id, invoice_id);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  payment_date TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'PENDING_CREATE',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sqlite_payments_invoice
  ON payments(user_id, invoice_id, payment_date DESC);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expense_date TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'PENDING_CREATE',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sqlite_expenses_user_date
  ON expenses(user_id, deleted_locally, expense_date DESC);

CREATE TABLE IF NOT EXISTS sync_outbox (
  operation_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  entity TEXT NOT NULL CHECK (entity IN ('PROFILE', 'CUSTOMER', 'BUYER', 'INVOICE', 'PAYMENT', 'EXPENSE')),
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('CREATE', 'UPDATE', 'DELETE')),
  payload_json TEXT,
  base_server_updated_at TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_FLIGHT', 'CONFLICT', 'DEAD_LETTER', 'FAILED')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sqlite_outbox_user_status
  ON sync_outbox(user_id, status, created_at ASC);

CREATE TABLE IF NOT EXISTS app_preferences (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
"#,
    },
    Migration {
        version: 2,
        name: "002_products_catalog",
        sql: r#"
-- Local-only product catalog for fast counter billing (does not alter Supabase schema)
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  unit TEXT NOT NULL DEFAULT 'pcs' CHECK (length(trim(unit)) > 0),
  selling_rate INTEGER NOT NULL CHECK (selling_rate >= 0),
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sqlite_products_active_name
  ON products(user_id, lower(trim(name)))
  WHERE deleted_locally = 0;
CREATE INDEX IF NOT EXISTS idx_sqlite_products_user_name
  ON products(user_id, deleted_locally, name);
"#,
    },
    Migration {
        version: 3,
        name: "003_local_first_auth_and_backups",
        sql: r#"
-- Permanent 100% local-first architecture:
-- 1) Drop unused cloud sync outbox queue table.
DROP TABLE IF EXISTS sync_outbox;

-- 2) Local application PIN/password operators (salted PBKDF2-HMAC-SHA256, never plaintext).
CREATE TABLE IF NOT EXISTS local_operators (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  role TEXT NOT NULL DEFAULT 'OWNER' CHECK (role IN ('OWNER', 'STAFF')),
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 3) Local backup verification and audit history.
CREATE TABLE IF NOT EXISTS backup_history (
  id TEXT PRIMARY KEY,
  backup_path TEXT NOT NULL,
  destination_type TEXT NOT NULL CHECK (destination_type IN ('DEFAULT_DOCUMENTS', 'CUSTOM_FOLDER', 'EXTERNAL_DRIVE')),
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('AUTO_PERIODIC', 'PRE_MIGRATION', 'PRE_RESTORE', 'MANUAL')),
  format_version TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256_hex TEXT NOT NULL DEFAULT '',
  schema_version INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('VERIFIED', 'FAILED')),
  error_message TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sqlite_backup_history_date
  ON backup_history(created_at DESC);
"#,
    },
];

pub const CURRENT_SCHEMA_VERSION: i64 = 3;

pub fn has_pending_migrations(conn: &Connection) -> Result<(bool, i64), String> {
    let table_exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to check schema_migrations: {e}"))?;

    if table_exists == 0 {
        return Ok((true, 0));
    }

    let current: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to read current schema version: {e}"))?;

    let has_pending = MIGRATIONS.iter().any(|m| m.version > current);
    Ok((has_pending, current))
}

pub fn apply_migrations(conn: &mut Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        PRAGMA foreign_keys = ON;
        PRAGMA busy_timeout = 5000;
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL
        );
        ",
    )
    .map_err(|e| format!("Failed to initialize schema_migrations: {e}"))?;

    for migration in MIGRATIONS {
        let already_applied: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM schema_migrations WHERE version = ?1",
                [migration.version],
                |row| row.get(0),
            )
            .map_err(|e| format!("Failed to query migration {}: {e}", migration.version))?;

        if already_applied > 0 {
            continue;
        }

        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to begin migration {} tx: {e}", migration.version))?;

        tx.execute_batch(migration.sql)
            .map_err(|e| format!("Migration {} ({}) failed: {e}", migration.version, migration.name))?;

        let now = chrono::Utc::now().to_rfc3339();
        tx.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?1, ?2, ?3)",
            rusqlite::params![migration.version, migration.name, now],
        )
        .map_err(|e| format!("Failed to record migration {}: {e}", migration.version))?;

        tx.commit()
            .map_err(|e| format!("Failed to commit migration {}: {e}", migration.version))?;
    }

    Ok(())
}

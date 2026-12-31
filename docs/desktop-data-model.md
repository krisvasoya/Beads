# Shayona Desktop — Data Model & Schema Specification

This document records the authoritative **Supabase PostgreSQL schema** observed in `shayona2/supabase/migrations/001`–`008` and defines the **SQLite local schema** for Shayona Desktop.

---

## 1. Authoritative Cloud Schema (Supabase PostgreSQL)

All money columns use `BIGINT` in **paise** (`1 INR = 100 paise`). No schema changes will be applied automatically to production.

### 1.1 `public.profiles` (`001`, `007`)
- `id`: `UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
- `name`: `TEXT` (nullable)
- `email`: `TEXT` (nullable)
- `phone`: `TEXT` (nullable)
- `shop_name`: `TEXT NOT NULL DEFAULT 'Shayona Enterprise'`
- `address`: `TEXT` (nullable, added in `007_profile_address.sql`)
- `language`: `TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'gu'))`
- `created_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()` (trigger `update_profiles_updated_at`)

### 1.2 `public.customers` (`001`, `003`)
- `id`: `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id`: `UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
- `name`: `TEXT NOT NULL` (`CHECK char_length(trim(name)) > 0`)
- `phone`: `TEXT` (nullable)
- `address`: `TEXT` (nullable)
- `created_at`, `updated_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()` (trigger `update_customers_updated_at`)
- Indexes: `(user_id)`, `(user_id, name)`, `(user_id, name, phone)`

### 1.3 `public.buyers` (`001`, `003`)
- Identical structure, constraints, trigger, and indexes to `public.customers`.

### 1.4 `public.invoices` (`001`, `003`, `004`, `008*`)
- `id`: `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id`: `UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
- `invoice_number`: `TEXT NOT NULL` (`UNIQUE (user_id, invoice_number)`)
- `party_type`: `TEXT NOT NULL CHECK (party_type IN ('CUSTOMER', 'BUYER'))`
- `party_id`: `UUID NOT NULL` (polymorphic FK verified by RLS in `004_security_hardening.sql`)
- `invoice_date`: `DATE NOT NULL DEFAULT CURRENT_DATE` (`YYYY-MM-DD`)
- `total_amount`: `BIGINT NOT NULL DEFAULT 0 CHECK (total_amount >= 0)`
- `paid_amount`: `BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount >= 0)`
- `remaining_amount`: `BIGINT NOT NULL DEFAULT 0 CHECK (remaining_amount >= 0)`
- `notes`: `TEXT` (nullable)
- `pdf_path`: `TEXT` (nullable)
- *Pending/Uncommitted `008_google_drive_pdf_storage.sql` columns* (`*` verify on cloud before writing):
  - `google_drive_file_id`: `TEXT DEFAULT NULL`
  - `pdf_storage`: `TEXT DEFAULT 'google_drive'`
  - `pdf_status`: `TEXT NOT NULL DEFAULT 'not_uploaded' CHECK (...)`
  - `pdf_error`: `TEXT DEFAULT NULL`
  - `pdf_updated_at`: `TIMESTAMPTZ DEFAULT NOW()`
- `created_at`, `updated_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()` (trigger `update_invoices_updated_at`)

### 1.5 `public.invoice_items` (`001`, `003`, `004`)
- `id`: `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `invoice_id`: `UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE`
- `item_name`: `TEXT NOT NULL` (`CHECK char_length(trim(item_name)) > 0`)
- `quantity`: `NUMERIC(12, 3) NOT NULL CHECK (quantity > 0)`
- `rate`: `BIGINT NOT NULL CHECK (rate >= 0)`
- `amount`: `BIGINT NOT NULL CHECK (amount >= 0)`
- `created_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### 1.6 `public.payments` (`005`)
- `id`: `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id`: `UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`
- `invoice_id`: `UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE`
- `amount`: `BIGINT NOT NULL CHECK (amount > 0)`
- `payment_date`: `DATE NOT NULL DEFAULT CURRENT_DATE`
- `notes`: `TEXT` (nullable)
- `created_at`, `updated_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- *Note*: `005` has no `BEFORE UPDATE` trigger; client must set `updated_at` on updates.

### 1.7 `public.expenses` (`006`)
- `id`: `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id`: `UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`
- `expense_date`: `DATE NOT NULL DEFAULT CURRENT_DATE`
- `amount`: `BIGINT NOT NULL CHECK (amount > 0)`
- `created_at`, `updated_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- *Note*: `006` has no `category` or `notes` columns and no `BEFORE UPDATE` trigger.

---

## 2. Desktop Local SQLite Schema (Versioned Migrations)

SQLite stores integers (`INTEGER` 64-bit signed, safely supporting paise up to $9 \times 10^{16}$), `REAL` for decimal `quantity` (validated to 3 decimal places), and ISO `TEXT` dates/UUIDs. Foreign keys are enforced (`PRAGMA foreign_keys = ON;`) and `WAL` mode enabled (`PRAGMA journal_mode = WAL;`).

### Migration `001_initial_sqlite.sql`
```sql
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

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
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'SYNCED',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sqlite_customers_user ON customers(user_id, deleted_locally, name);

CREATE TABLE IF NOT EXISTS buyers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'SYNCED',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sqlite_buyers_user ON buyers(user_id, deleted_locally, name);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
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
  sync_status TEXT NOT NULL DEFAULT 'SYNCED',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0,
  UNIQUE (user_id, invoice_number)
);
CREATE INDEX IF NOT EXISTS idx_sqlite_invoices_user_date ON invoices(user_id, deleted_locally, invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_sqlite_invoices_party ON invoices(user_id, party_type, party_id);

CREATE TABLE IF NOT EXISTS invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  rate INTEGER NOT NULL CHECK (rate >= 0),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sqlite_items_invoice ON invoice_items(invoice_id);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  payment_date TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'SYNCED',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sqlite_payments_invoice ON payments(user_id, invoice_id, payment_date DESC);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expense_date TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'SYNCED',
  server_updated_at TEXT,
  deleted_locally INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sqlite_expenses_user_date ON expenses(user_id, deleted_locally, expense_date DESC);

-- Durable Outbox Queue (append-only operations with unique operation_id)
CREATE TABLE IF NOT EXISTS sync_outbox (
  operation_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  entity TEXT NOT NULL CHECK (entity IN ('PROFILE', 'CUSTOMER', 'BUYER', 'INVOICE', 'PAYMENT', 'EXPENSE')),
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('CREATE', 'UPDATE', 'DELETE')),
  payload_json TEXT,
  base_server_updated_at TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_FLIGHT', 'CONFLICT', 'FAILED')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sqlite_outbox_user_status ON sync_outbox(user_id, status, created_at ASC);

-- Conflict log for manual review (never silent last-write-wins for financial conflicts)
CREATE TABLE IF NOT EXISTS sync_conflicts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  local_payload_json TEXT NOT NULL,
  server_payload_json TEXT NOT NULL,
  reason TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_preferences (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

### Key Differences from Mobile `localStore.ts`
- **Multi-user SQLite scoping**: Every query filters by `WHERE user_id = ? AND deleted_locally = 0`, and on sign-out / account switch, SQLite either wipes user-owned tables or enforces strict `user_id` isolation (with explicit user preference/policy documented in `desktop-security-plan.md`).
- **Transactional writes**: Creating an invoice writes `invoices`, `invoice_items`, and `sync_outbox` inside **one** SQLite `BEGIN IMMEDIATE` transaction—eliminating partial writes on crash or power loss.
- **No overwrite of `CREATE` by `UPDATE` in outbox**: `sync_outbox` is keyed by `operation_id` (UUID), preserving full causal order (`CREATE` -> `PAYMENT` -> `UPDATE`).

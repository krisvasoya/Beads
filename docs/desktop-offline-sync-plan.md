# Shayona Desktop — Offline-First & Synchronization Plan

## 1. Design Principles

1. **Local SQLite is the UI's immediate read/write source** for authenticated users, ensuring zero UI freezes and full offline capability.
2. **Transactional Integrity**: Every local business mutation (`createInvoice`, `updateInvoice`, `recordPayment`, `createExpense`, etc.) writes data tables + `sync_outbox` atomically inside a single SQLite transaction (`BEGIN IMMEDIATE ... COMMIT`).
3. **Never Call Network Auth Checks on Local Operations**:
   - Fixes mobile bug where services called `supabase.auth.getUser()` (network call) for local reads/writes. Desktop uses the active verified session `user.id` from `authStore` / `getSession()`, refreshing JWTs only when online.
4. **Never Overwrite `CREATE` with `UPDATE` in Outbox**:
   - Fixes mobile bug where `localStore.enqueueSyncItem` overwrote an `INVOICE` `CREATE` (containing `items`) with a subsequent `INVOICE` `UPDATE` (from `recordPayment`, lacking `items`).
   - Desktop's `sync_outbox` stores each mutation as an append-only row keyed by `operation_id` (UUID), processed strictly in causal order.

---

## 2. Offline Mutation Lifecycle

```
User Action (e.g. Create Invoice or Record Payment)
  │
  ▼
SQLite Transaction (BEGIN IMMEDIATE)
  ├─► 1. Write entity rows (invoices + invoice_items, or payments + updated invoice)
  └─► 2. Append operation to sync_outbox (operation_id, entity, entity_id, operation, payload_json, status='PENDING')
  │
  ▼ (Commit succeeds -> UI updates immediately via TanStack Query invalidation)
Sync Worker (triggered on startup, reconnect, periodic timer, or manual "Sync Now")
  │
  ├─► Is Online & Auth Session Valid? ──No──► Remain PENDING in SQLite; show pending count in Top Bar
  │
  ▼ Yes (Acquire single-flight mutex in Rust/TS)
Process Outbox in Dependency + Chronological Order:
  1. PROFILE
  2. CUSTOMER / BUYER (CREATE/UPDATE)
  3. EXPENSE (CREATE/UPDATE)
  4. INVOICE (CREATE/UPDATE) + its INVOICE_ITEMS
  5. PAYMENT (CREATE/UPDATE)
  6. DELETE operations (reverse dependency order: PAYMENT -> INVOICE -> CUSTOMER/BUYER, EXPENSE)
```

---

## 3. Idempotency & Partial Failure Recovery

1. **Client-Generated Stable UUIDs**: Every `customer`, `buyer`, `invoice`, `invoice_item`, `payment`, and `expense` gets a UUID v4 on creation. Replaying a `CREATE` via `UPSERT` (`onConflict: 'id'`) is naturally idempotent.
2. **Startup Recovery for Crashes Mid-Sync**:
   - Any `sync_outbox` row left in `IN_FLIGHT` state when the app starts (e.g. power loss or crash during upload) is automatically reset to `PENDING` on initialization before the sync worker runs.
3. **Exponential Backoff**:
   - Transient network/5xx errors increment `retry_count` and set `next_retry_at = now + min(300s, 2^retry_count * 2s)`.
   - Network drop aborts the loop cleanly without failing already-synced items.
4. **Atomic Invoice Items Replacement Risk Mitigation**:
   - In mobile, syncing an `INVOICE` deletes server `invoice_items` and inserts the new list. On desktop:
     - On `CREATE`: insert `invoices` first, then `upsert` `invoice_items` (no delete needed).
     - On `UPDATE`: upsert/update items carefully or verify insert count; if `invoice_items` fails, keep the outbox item `PENDING` so retry restores items automatically.

---

## 4. Concurrent Edits (Mobile + Desktop) & Conflict Detection

Last-write-wins is **unsafe** for financial records. Shayona Desktop handles concurrency explicitly:

### 4.1 `payments` (Append-Only Ledger — Safe Merge)
- Each payment (`Record Jama`) has its own UUID in `public.payments`.
- If Mobile records ₹5,000 offline and Desktop records ₹3,000 offline against the same `INV-0001`, **both `payments` rows sync independently without overwriting each other**.
- **Invariant Check on Pull / Payment Sync**: When pulling `invoices` and `payments` from Supabase, if the sum of synced `payments` for an invoice differs from `invoices.paid_amount` (or if `invoices` has a concurrent `paid_amount` update while local payments exist), Desktop recalculates `paid_amount` / flags a conflict if manual edit occurred, and never silently drops a `payments` row.
- *Important nuance*: Initial payment entered at invoice creation (`CreateInvoiceScreen` -> `paid_amount_rupees`) does **not** create a `payments` row in mobile (`invoice.service.ts` only creates `payments` rows in `recordPayment()`). Therefore, `paid_amount >= SUM(payments.amount)` is normal when an initial advance was paid at bill creation; Desktop must track `initial_paid_at_creation = paid_amount - SUM(payments.amount)` or detect `server_updated_at` divergence before overwriting an invoice header!

### 4.2 `invoices` Header Conflict Detection
- Each synced local invoice stores `server_updated_at` (the `updated_at` last observed from Supabase).
- Before pushing an `UPDATE` to an existing invoice:
  - Fetch current `updated_at` (and `paid_amount`, `total_amount`) from Supabase.
  - If server `updated_at > base_server_updated_at` AND local outbox has an un-synced `UPDATE` on the same invoice:
    - If the local operation was purely `recordPayment`, apply additive reconciliation (`new_paid = server_paid + local_payment_delta`, validated `<= server_total`) instead of overwriting `server_paid`!
    - If the local operation modified line items or `total_amount` on an already-changed invoice, record a **`sync_conflicts` entry**, mark outbox item `CONFLICT`, pause syncing that entity, and surface a clear **Conflict Resolution dialog** to the user (Keep Desktop / Keep Server / Review Side-by-Side).

### 4.3 `invoice_number` Collision (`23505` Unique Constraint)
- If Mobile and Desktop both generate `INV-0010` while offline, Supabase rejects the second insert with PostgreSQL error `23505` (`invoices_user_invoice_number_unique`).
- Desktop catches `23505` specifically:
  - Pulls latest server invoice numbers, proposes or auto-assigns the next free `INV-XXXX` (only if the user consents or via explicit conflict prompt so printed PDFs don't silently mismatch bill numbers!), and logs the conflict clearly.

---

## 5. Safe Logout & Account Switching

1. **Before Sign-Out**:
   - Check `SELECT COUNT(*) FROM sync_outbox WHERE user_id = ? AND status IN ('PENDING', 'IN_FLIGHT', 'CONFLICT', 'FAILED')`.
   - If `count > 0`:
     - If online: prompt `"You have N unsynced changes. Sync Now & Logout / Cancel"` (do NOT silently discard unsynced invoices or payments!).
     - If offline: warn clearly that unsynced changes exist; allow keeping encrypted/partitioned local DB for that `user_id` or explicit user confirmation before clearing.
2. **Account Switching**:
   - Because SQLite tables are strictly keyed by `user_id` (and local queries filter by `user_id`), User B logging in never reads User A's SQLite rows, and User A's pending outbox items cannot be pushed under User B's JWT (also blocked by Supabase RLS).
   - If user chooses "Clear local device data on logout" (or standard sign-out when `pendingCount === 0`), delete rows `WHERE user_id = ?` cleanly.

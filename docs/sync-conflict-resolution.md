# Shayona Desktop — Synchronization Isolation, Ordering & Conflict Resolution

**Validation Scope:** Verifies `docs/desktop-offline-sync-plan.md` and `docs/desktop-data-model.md` against `shayona2/src/database/localStore.ts`, `src/services/sync.service.ts`, and `supabase/migrations/001`–`006`.

---

## 1. Tenant Authorization & Ownership Verification

| Entity | Upload Authorization (Server RLS) | Download Filtering & Desktop Guarantee | Classification |
| :--- | :--- | :--- | :--- |
| `profiles` | `auth.uid() = id` (`001`) | Query `.eq('id', activeUserId)` + RLS | **Verified and safe** |
| `customers` | `auth.uid() = user_id` (`001`) | Query `.eq('user_id', activeUserId)` + RLS + SQLite `WHERE user_id = ?` | **Verified and safe** |
| `buyers` | `auth.uid() = user_id` (`001`) | Query `.eq('user_id', activeUserId)` + RLS + SQLite `WHERE user_id = ?` | **Verified and safe** |
| `invoices` | `auth.uid() = user_id` AND `party_id` verified in `customers`/`buyers` owned by `auth.uid()` (`004`) | Query `.eq('user_id', activeUserId)` + RLS + SQLite `WHERE user_id = ?` | **Verified and safe** |
| `invoice_items` | No `user_id` column on Postgres; RLS `EXISTS (SELECT 1 FROM invoices WHERE id = invoice_id AND user_id = auth.uid())` (`004`) | Mobile `sync.service.ts:363` runs `select('*')` relying solely on RLS. Desktop will use `.select('*, invoices!inner(user_id)').eq('invoices.user_id', activeUserId)` **and** verify `parentInvoice.user_id === activeUserId` before inserting into SQLite. | **Requires a code change** (Desktop puller defense-in-depth) |
| `payments` | `auth.uid() = user_id` AND `INSERT` checks `invoices` ownership (`005`). *Gap*: `005` `UPDATE` omits `invoice_id` ownership `WITH CHECK` & uses `PUBLIC` role. | Desktop never edits `payments`; query `.eq('user_id', activeUserId)` + propose tightening `005` RLS to `TO authenticated` + `UPDATE` parent invoice check. | **Requires a database migration** (minor RLS hardening) |
| `expenses` | `auth.uid() = user_id` (`006`, `TO PUBLIC` default) | Query `.eq('user_id', activeUserId)` + propose `TO authenticated` tightening. | **Verified and safe** (hardening optional) |

---

## 2. Outbox Queue Ordering, Dependencies & Failure Handling

### 2.1 Queue Structure Correction (Fixing Mobile & Phase 0 Gaps)
- **Mobile Bug Found**: `localStore.enqueueSyncItem()` (`localStore.ts:378-389`) replaces existing items matching `(entity_id, entity)`. If an invoice is created offline (`INVOICE CREATE` with `items`) and paid offline (`INVOICE UPDATE` without `items`), `items` are lost.
- **Desktop Fix**:
  - `sync_outbox` is keyed by immutable `operation_id` (UUIDv4), **never** overwritten by subsequent mutations on the same `entity_id`.
  - All mutations carry `user_id` explicitly, and the sync worker refuses to process any outbox row where `row.user_id !== authenticatedSession.user.id`.

### 2.2 Strict Dependency Ordering
Outbox items for `activeUserId` with `status = 'PENDING'` and `(next_retry_at IS NULL OR next_retry_at <= now)` are processed in deterministic order:
1. `PROFILE` (`UPDATE`)
2. `CUSTOMER` / `BUYER` (`CREATE`, `UPDATE`) — parents before invoices
3. `EXPENSE` (`CREATE`, `UPDATE`) — independent
4. `INVOICE` (`CREATE`, `UPDATE`, including atomic `invoice_items` payload) — after party exists
5. `PAYMENT` (`CREATE`) — after parent invoice exists
6. `DELETE` operations in reverse dependency order: `EXPENSE` -> `PAYMENT` (if ever supported) -> `INVOICE` (cascades `invoice_items` & `payments` on server) -> `CUSTOMER` / `BUYER`

### 2.3 Failure Modes, Dead-Letter Queue & Non-Blocking Rule
- **Transient Errors** (network timeout, DNS, HTTP `429`/`5xx`):
  - Increment `retry_count`, set `next_retry_at` with exponential backoff (`2s, 4s, 8s ... capped at 300s`), keep `status = 'PENDING'`.
  - If connectivity drops mid-batch, pause current worker pass cleanly (preserving order for dependent items) and resume on reconnect.
- **Permanent / Validation Errors** (HTTP `400`, `403`, `404`, PostgreSQL `23505` unique violation, `23514` check violation, `23503` FK violation):
  - **Do NOT retry forever** and **do NOT block unrelated records** in the outbox!
  - Transition that specific outbox row to `status = 'DEAD_LETTER'` (or `'CONFLICT'` for `23505` / version mismatch), record `last_error`, skip any dependent child rows referencing the same `entity_id` (marking them blocked until parent resolves), and **continue processing all other independent customers, invoices, payments, and expenses**.
- **Application Restart & Interrupted Transactions**:
  - Local writes commit entity rows + `sync_outbox` inside one SQLite `BEGIN IMMEDIATE` transaction (crash-safe: either both commit or neither).
  - On startup, any `sync_outbox` row stuck in `IN_FLIGHT` (from abrupt power loss mid-HTTP call) is reset to `PENDING` before the worker runs. Because every mutation uses stable UUIDs and idempotent upserts / `record_invoice_payment` RPC, replaying an interrupted `IN_FLIGHT` item is safe.

### 2.4 Account Switching & Logout Isolation
1. **Before Logout**: Query `sync_outbox` for `COUNT(*)` where `user_id = activeUserId` and `status IN ('PENDING', 'IN_FLIGHT', 'CONFLICT', 'DEAD_LETTER')`.
   - If `count > 0` and online: offer **"Sync Now & Logout"** or **"Keep Offline Data & Logout (Partitioned)"** / **"Cancel"**. Never silently discard unsynced financial writes.
   - If `count === 0`: clear session token + wipe `WHERE user_id = activeUserId` (or keep isolated if user chooses fast switch).
2. **Account Switch Guard**: User B's session token can **never** read or push User A's `user_id` rows (enforced by SQLite `WHERE user_id = ?`, worker session check, and Supabase RLS).

---

## 3. Inbound Sync & Conflict-Resolution Rules (Per Entity)

Mobile `sync.service.ts` only checks `local.sync_status === 'SYNCED'` and silently drops server deletions. Desktop cannot rely on `sync_status` alone; it must inspect `(sync_status, sync_outbox presence, server_updated_at)` for every entity:

| Entity | Detecting Stale / Concurrent Edits | Conflict Resolution Rule | Server Deletion Handling |
| :--- | :--- | :--- | :--- |
| **Invoices** | Compare `server.updated_at` vs local `server_updated_at` AND check `sync_outbox` for pending `INVOICE` or `PAYMENT` operations on `invoice_id`. | • If no pending local ops and `server.updated_at > local.server_updated_at`: update local `invoices` & `invoice_items`.<br>• **Approved Decision — Recoverable Draft Invoice**: If local has pending `UPDATE` (items/notes/date) AND `server.updated_at > base_server_updated_at`, **never silently discard local edits or overwrite finalized server financial data**:<br>  1. Accept the authoritative server invoice + its server `payments` into the finalized `invoices` table.<br>  2. Save the conflicting unsynchronized desktop edits (header fields + `items`) into a recoverable **`draft_invoices`** record linked to `conflict_id` / `original_invoice_id`, mark the outbox item `CONFLICT`, and explain the conflict clearly to the user.<br>  3. Resolution workflow lets the user: **(a)** Review & save the Draft as a new invoice, **(b)** Deliberately re-apply non-payment edits onto the latest server invoice (preserving authoritative `payments` without duplicating any payment), or **(c)** Discard the Draft.<br>• If local error is `23505` (`invoice_number` collision): preserve as Draft/Conflict and prompt user to assign the next free `INV-XXXX` (never silently renumber a printed bill!). | Only delete local `invoices` row if `sync_status = 'SYNCED'` AND zero pending outbox items reference it (or its payments). |
| **Invoice Items** | Owned by parent `invoice_id`; versioned via parent `invoice.updated_at`. | Replaced atomically from server only when parent `invoice` is accepted from server (never overwrite while parent `invoice` has pending local edit). | Deleted when parent `invoice` is deleted or replaced cleanly during accepted pull. |
| **Payments** | Append-only immutable UUID events. | **Zero-loss additive merge**: New server `payments` rows are inserted locally by `id` (`ON CONFLICT DO NOTHING`) even if the parent invoice has local pending payments. Local payment is pushed via idempotent `record_invoice_payment` RPC. If total `paid_amount > total_amount`, both payments remain and an Overpayment Alert is raised. | If a `payments` row with `sync_status = 'SYNCED'` disappears from server while parent invoice exists, log audit warning / reconcile. |
| **Customers** | `server.updated_at > base_server_updated_at` while local `CUSTOMER` `UPDATE` is pending in outbox. | Field-level or prompt conflict (`sync_conflicts`) if both edited `name`/`phone`/`address`; never overwrite unsynced local edit silently. | If deleted on server and local has `PENDING_CREATE` invoice referencing `party_id`, flag conflict (`CONFLICT`) instead of deleting local customer! Otherwise delete local `SYNCED` customer. |
| **Buyers** | Same as Customers (`party_type = 'BUYER'`). | Same as Customers. | Same as Customers. |
| **Expenses** | `server.updated_at > base_server_updated_at` while local `EXPENSE` `UPDATE` is pending in outbox. | Flag `sync_conflicts` (Keep Desktop vs Keep Server) instead of silent overwrite. Note: Desktop must use tombstone `deleted_locally = 1` + `PENDING_DELETE` (fixing mobile `localStore.deleteExpense` asymmetry). | Delete local `SYNCED` expense if absent on server pull (once full-pull confirmation succeeds). |
| **Profiles** | `server.updated_at > local.updated_at` while `PROFILE` `UPDATE` pending. | Flag conflict or prompt user; never overwrite unsaved local shop profile edits silently. | N/A (profiles cannot be deleted by user). |

---

## 4. Summary of Classifications

| Item | Classification | Evidence |
| :--- | :--- | :--- |
| Server RLS enforces `customers`, `buyers`, `invoices`, `invoice_items` ownership | **Verified and safe** | `001_initial_schema.sql`, `004_security_hardening.sql` |
| `payments` & `expenses` RLS tightening (`TO authenticated` + `payments` `UPDATE` check) | **Requires a database migration** | `005_payment_history.sql`, `006_expenses.sql` |
| Fix `sync_outbox` overwrite bug, add `DEAD_LETTER`, `IN_FLIGHT` crash recovery | **Requires a code change** | `localStore.ts:378`, `docs/desktop-data-model.md` |
| Add `invoice_items` join filter & server-deletion reconciliation on pull | **Requires a code change** | `sync.service.ts:363` |
| Fix `deleteExpense` tombstone parity | **Requires a code change** | `localStore.ts:334` |
| `23505` duplicate `invoice_number` offline collision prompt | **Requires a design decision** | `001_initial_schema.sql:92`, `invoice.service.ts:27` |

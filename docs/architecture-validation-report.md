# Shayona Desktop — Architecture Validation Report

**Validation Scope:** Phase 0 specifications (`docs/desktop-*.md`) verified against `krisvasoya/shayona2` source code and `supabase/migrations/001`–`008`.  
**Execution Mode:** Validation-only gate (no feature code, mobile edits, or production DB mutations performed).

---

## 1. Classification Legend

- **Verified and safe** — Confirmed against source code and SQL migrations; no change needed.
- **Requires a design decision** — Multiple valid options or shared business-rule ambiguity requiring owner approval.
- **Requires a code change** — Defect or gap in proposed Desktop design/specs (`docs/desktop-*.md`) that must be fixed in Desktop implementation.
- **Requires a database migration** — Requires an additive/hardening PostgreSQL migration (proposed only; never auto-applied).
- **Requires a mobile compatibility change** — Safe multi-device behavior requires a coordinated update in `shayona2` (deferred pending approval).

---

## 2. Verified Evidence Summary (Facts vs Assumptions)

### 2.1 Verified Database Schema & Constraints (`supabase/migrations/`)

| Table | PK & FKs | Unique / Check Constraints | Triggers | RLS Policies |
| :--- | :--- | :--- | :--- | :--- |
| `profiles` (`001`, `007`) | PK `id` -> `auth.users(id) ON DELETE CASCADE` | `language IN ('en', 'gu')`; `address TEXT` (`007`) | `update_profiles_updated_at`; `on_auth_user_created` (`handle_new_user`) | `SELECT`, `INSERT`, `UPDATE` (`TO authenticated`, `auth.uid() = id`); no `DELETE` |
| `customers` (`001`, `003`) | PK `id`, `user_id` -> `auth.users(id) ON DELETE CASCADE` | `char_length(trim(name)) > 0` | `update_customers_updated_at` | `SELECT/INSERT/UPDATE/DELETE` (`TO authenticated`, `auth.uid() = user_id`) |
| `buyers` (`001`, `003`) | PK `id`, `user_id` -> `auth.users(id) ON DELETE CASCADE` | `char_length(trim(name)) > 0` | `update_buyers_updated_at` | `SELECT/INSERT/UPDATE/DELETE` (`TO authenticated`, `auth.uid() = user_id`) |
| `invoices` (`001`, `003`, `004`, `008*`) | PK `id`, `user_id` -> `auth.users(id) ON DELETE CASCADE`; polymorphic `party_id` (no SQL FK) | `UNIQUE (user_id, invoice_number)`; `party_type IN ('CUSTOMER','BUYER')`; `total_amount >= 0`, `paid_amount >= 0`, `remaining_amount >= 0` | `update_invoices_updated_at` | `SELECT/DELETE` (`auth.uid() = user_id`); `INSERT/UPDATE` (`004`) verify `auth.uid() = user_id` AND `party_id` exists in `customers`/`buyers` owned by `auth.uid()` |
| `invoice_items` (`001`, `003`, `004`) | PK `id`, `invoice_id` -> `invoices(id) ON DELETE CASCADE` (no `user_id` column) | `char_length(trim(item_name)) > 0`; `quantity NUMERIC(12,3) > 0`; `rate >= 0`, `amount >= 0` | None | `SELECT/INSERT/UPDATE/DELETE` (`004`) via `EXISTS (SELECT 1 FROM public.invoices WHERE id = invoice_items.invoice_id AND user_id = auth.uid())` |
| `payments` (`005`) | PK `id`, `user_id` -> `profiles(id) ON DELETE CASCADE`, `invoice_id` -> `invoices(id) ON DELETE CASCADE` | `amount BIGINT > 0` | **None** (`updated_at` has no trigger) | `SELECT/UPDATE/DELETE` (`auth.uid() = user_id`); `INSERT` checks `user_id = auth.uid()` AND `invoices` ownership (`TO PUBLIC` default, relies on `auth.uid()`) |
| `expenses` (`006`) | PK `id`, `user_id` -> `profiles(id) ON DELETE CASCADE` | `amount BIGINT > 0` (no `category` or `notes` column) | **None** (`updated_at` has no trigger) | `SELECT/INSERT/UPDATE/DELETE` (`auth.uid() = user_id`; `TO PUBLIC` default) |
| `storage.objects` (`002`) | Bucket `'invoices'` (`FALSE` public, 10 MB, `application/pdf`) | Path `{user_id}/{year}/{invoice_id}.pdf` | N/A | `SELECT/INSERT/UPDATE/DELETE` (`(storage.foldername(name))[1] = auth.uid()::text`) |

`*` Migration `008_google_drive_pdf_storage.sql` is **uncommitted** in local `shayona2` (`google_drive_file_id`, `pdf_storage`, `pdf_status`, `pdf_error`, `pdf_updated_at`). Do **not** assume it is deployed to production Supabase without verifying.

### 2.2 Verified Missing Database Guards (Client-Only Today)
1. `invoices` has **no** SQL `CHECK (paid_amount <= total_amount)` or `CHECK (remaining_amount = GREATEST(0, total_amount - paid_amount))` (`001_initial_schema.sql`).
2. `invoices.party_id` has **no** SQL foreign key to `customers` or `buyers`, so deleting a customer/buyer directly in SQL does not block deletion—protection is currently client-only (`customer.service.ts:280`, `buyer.service.ts:280`).
3. `payments` (`005`) `UPDATE` policy does not re-verify `invoice_id` ownership in `WITH CHECK`.

---

## 3. Specification Validation Findings

| ID | Area & Affected Files | Finding | Classification |
| :--- | :--- | :--- | :--- |
| **AV-01** | **Expenses & Payments Schema Parity**<br>`docs/desktop-audit.md`, `005_payment_history.sql`, `006_expenses.sql`, `src/types/database.ts` | Verified `expenses` has only `(expense_date, amount)` and `payments` has `(amount, payment_date, notes)` without `payment_mode`. Desktop audit accurately flagged README discrepancies. | **Verified and safe** |
| **AV-02** | **Integer-Paise & Non-GST PDF Rules**<br>`src/utils/index.ts`, `src/services/pdf.service.ts`, `src/services/invoice.service.ts` | `BIGINT` paise storage, `Math.round(qty * rupeesToPaise(rate))`, `remaining = max(0, total - paid)`, and non-GST Grand-Total-only HTML template are verified by 183 passing tests. | **Verified and safe** |
| **AV-03** | **SQLite Partial Unique Index for Soft-Deleted Invoices**<br>`docs/desktop-data-model.md` (`invoices` table), `src/services/invoice.service.ts` | `desktop-data-model.md` proposed `UNIQUE (user_id, invoice_number)` on SQLite `invoices`. If an invoice (`INV-0005`) is soft-deleted offline (`deleted_locally = 1`) and `INV-0005` is re-created before sync completes, the table-level unique constraint blocks insertion. Must use partial unique index `WHERE deleted_locally = 0`. | **Requires a code change** (update Desktop SQLite DDL) |
| **AV-04** | **`invoice_items` Ownership Mapping on Pull**<br>`docs/desktop-data-model.md`, `src/services/sync.service.ts:363` | Supabase `invoice_items` has no `user_id` column; RLS joins `invoices`. `desktop-data-model.md` adds `user_id` to SQLite `invoice_items`. Desktop pull must explicitly map `user_id` from active session / parent invoice and only persist items whose parent `invoice_id` belongs to the active user. | **Requires a code change** (Desktop sync puller) |
| **AV-05** | **Uncommitted Migration `008` Google Drive Columns**<br>`shayona2/supabase/migrations/008_google_drive_pdf_storage.sql`, `src/services/invoice.service.ts`, `src/services/googleDrivePdf.service.ts` | Local `shayona2` has uncommitted Google Drive PDF columns & Edge Function (`invoice-pdf`), whereas `origin/main` does not. Desktop must **not** reference `008` columns in Supabase writes unless confirmed deployed on the target Supabase project. | **Requires a design decision** |
| **AV-06** | **Offline Auth Check Bug in Mobile Services**<br>`src/services/invoice.service.ts`, `customer.service.ts`, `buyer.service.ts`, `expense.service.ts`, `dashboard.service.ts` | Services call `supabase.auth.getUser()`, which makes a network call to `/auth/v1/user` in Supabase JS v2 and fails offline. Desktop must read the verified local session (`authStore` / `getSession()`) for offline reads/writes. | **Requires a code change** (Desktop service layer) |
| **AV-07** | **Mobile `enqueueSyncItem` Overwrites `CREATE` with `UPDATE`**<br>`src/database/localStore.ts:378-389`, `src/services/invoice.service.ts:684-693` | Mobile `enqueueSyncItem` deduplicates by `(entity_id, entity)`. Recording an offline payment after creating an invoice offline overwrites the `INVOICE` `CREATE` payload (which holds `items`) with an `INVOICE` `UPDATE` payload (no `items`), dropping line items on sync. Desktop `sync_outbox` (`operation_id` PK) avoids this, provided `recordPayment` never strips `items`. | **Requires a code change** (Desktop outbox) & **Requires a mobile compatibility change** (optional mobile fix) |
| **AV-08** | **Inbound Deletion Propagation Missing in Mobile Pull**<br>`src/services/sync.service.ts:356-413` | `pullFromServer` only calls `bulkUpsert*`. Records deleted on another device remain as ghost `SYNCED` rows locally. Desktop needs safe reconciliation of server-deleted `SYNCED` records (only deleting local rows where `sync_status = 'SYNCED'` and no pending child/outbox operations exist). | **Requires a code change** (Desktop sync puller) |
| **AV-09** | **Non-Transactional `invoice_items` Delete-Then-Insert on Sync**<br>`src/services/sync.service.ts:229-248` | Mobile deletes all server `invoice_items` for an invoice, then inserts replacements. Failure between the two calls leaves the invoice itemless until retry. Desktop should upsert items + delete removed item IDs, or wrap in a PostgreSQL RPC function. | **Requires a database migration** (optional RPC for atomicity) / **Requires a code change** |
| **AV-10** | **Concurrent Payment Overwrite Between Mobile & Desktop**<br>`src/services/invoice.service.ts:641-693`, `src/services/sync.service.ts:215-227` | Mobile `recordPayment` updates `invoices.paid_amount` with an absolute value via `upsert`. Concurrent offline payments on Mobile and Desktop cause last-write-wins overwrite of `paid_amount` on `invoices`. See `docs/payment-consistency-design.md`. | **Requires a database migration** + **Requires a mobile compatibility change** (or strict conflict detection) |
| **AV-11** | **Dead-Letter & Permanent Error Handling Missing in `sync_outbox`**<br>`docs/desktop-data-model.md`, `src/services/sync.service.ts:103-118` | Proposed `sync_outbox` lacked a `DEAD_LETTER` status and retry-backoff policy for permanent SQL/validation failures (`23505`, `23514`, `403`). One poisoned record must not block unrelated records. | **Requires a code change** (update Desktop outbox state machine) |
| **AV-12** | **Backup Restore Cross-Account Behavior**<br>`src/services/backup.service.ts:191-365`, `docs/desktop-security-plan.md` | Mobile `restoreBackup` silently remaps `user_id` from any backup to `currentUserId` and marks restored `invoice_items` as `SYNCED`. Desktop must block cross-account imports by default and enqueue restored items transactionally. | **Requires a code change** (Desktop backup service) |
| **AV-13** | **Missing `BEFORE UPDATE` Triggers on `payments` & `expenses`**<br>`supabase/migrations/005_payment_history.sql`, `006_expenses.sql` | Unlike `001` tables, `payments` and `expenses` lack `update_*_updated_at` triggers. Desktop must send explicit `updated_at` and/or propose an additive trigger migration. | **Requires a code change** (explicit `updated_at`) / **Requires a database migration** (recommended trigger) |
| **AV-14** | **Client-Side Monthly Ledger Aggregation**<br>`app/(app)/customers/[id].tsx`, `app/(app)/buyers/[id].tsx`, `docs/desktop-feature-mapping.md` | Mobile screens display overall totals + flat bill list without monthly grouping. Desktop can compute monthly summaries (`YYYY-MM`) purely from `invoices` + `payments` without schema changes. | **Verified and safe** |

---

## 4. Prioritized Remediation Plan (Before Phase 1 Financial Writes)

1. **P0 — Resolve Design Decisions (Owner Sign-Off Required)**:
   - Approve **Payment Consistency Strategy** (`docs/payment-consistency-design.md`): whether to add the proposed additive PostgreSQL RPC/trigger (`009_payment_consistency.sql`) and whether mobile `recordPayment` can receive the small compatibility update, or whether Desktop must run in client-reconciliation mode only.
   - Confirm whether `008_google_drive_pdf_storage.sql` & `invoice-pdf` Edge Function are deployed in production Supabase or deferred.
   - Confirm Windows local multi-account policy on sign-out (wipe local user rows when `outbox == 0`, block/warn when `outbox > 0`).
2. **P1 — Update Desktop Technical Specs & SQLite DDL**:
   - Change SQLite `invoices` unique constraint to partial index `WHERE deleted_locally = 0`.
   - Add `DEAD_LETTER` status and `permanent_error` flag to `sync_outbox`.
   - Require `server_deleted` reconciliation only on `SYNCED` rows with zero pending outbox dependencies.
3. **P2 — Implement Phase 1–3 Safely**:
   - Scaffold Tauri 2 + Vite + React + TS with strict capability ACLs, environment-only Supabase config (no hardcoded keys), and DPAPI-protected token persistence before any financial write UI is built.

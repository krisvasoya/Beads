# Shayona Desktop — Payment Consistency & Integrity Design

**Status:** Validation Gate Deliverable — **Requires Design Decision & Approval** before shared DB migration or mobile compatibility edits.

---

## 1. Evidence from Existing Mobile Implementation

Inspected files: `src/services/invoice.service.ts` (lines 285–708), `src/database/localStore.ts` (lines 222–275), `src/services/sync.service.ts` (lines 214–315), `app/(app)/invoices/create.tsx`, `app/(app)/invoices/[id].tsx`, `supabase/migrations/001_initial_schema.sql`, `005_payment_history.sql`.

### Verified Current Behavior
1. **Immutable Payment Events in `recordPayment()`**:
   - Generates a fresh `UUID` (`Crypto.randomUUID()`), inserts a row into `payments` (`amount > 0`, `payment_date`, `notes`), and **never** exposes payment edit or payment delete UI/service methods.
   - **Rule Confirmed**: Payments are append-only in the existing application.
2. **Initial Payment at `createInvoice()` & Direct Edit in `updateInvoice()` (Critical Fact)**:
   - When creating an invoice with `paid_amount_rupees > 0`, `invoiceService.createInvoice()` sets `invoices.paid_amount = paidAmountPaise` and **does NOT insert a row into `payments`**.
   - When editing an invoice, `invoiceService.updateInvoice()` overwrites `invoices.paid_amount` directly and **does NOT modify `payments`**.
   - Consequently, in existing production data:
     $$\text{invoices.paid\_amount} = \text{initial\_or\_edited\_paid\_amount} + \sum \text{payments.amount}$$
     Thus `SUM(payments.amount)` alone does **not** equal `invoices.paid_amount` for invoices that had an upfront payment at creation!
3. **Why Concurrent Mobile + Desktop Payments Currently Lose Data**:
   - In `invoiceService.recordPayment()` (`shayona2`), the client computes `newPaidPaise = existing.paid_amount + paymentPaise` locally and enqueues **two** sync mutations:
     1. `PAYMENT` `CREATE` (`payments.upsert`)
     2. `INVOICE` `UPDATE` (`invoices.upsert` with absolute `paid_amount = newPaidPaise` and `remaining_amount = newRemainingPaise`)
   - **Failure Scenario (Offline Concurrent Payments)**:
     - Invoice `INV-0001`: `total = ₹10,000`, `paid = ₹0`, `remaining = ₹10,000`.
     - Mobile (offline) records Payment A (`₹4,000`) -> local `paid = ₹4,000`.
     - Desktop (offline) records Payment B (`₹3,000`) -> local `paid = ₹3,000`.
     - Desktop syncs first -> Supabase `payments` has `[B: ₹3,000]`, `invoices.paid_amount = ₹3,000`.
     - Mobile syncs second -> Mobile's `payments.upsert` adds `[A: ₹4,000]` (**both payments exist in `payments`**), **then Mobile's `invoices.upsert` overwrites `invoices.paid_amount` back to `₹4,000`!**
     - Result: `payments` totals `₹7,000`, but `invoices.paid_amount` says `₹4,000` and `remaining_amount` says `₹6,000` (₹3,000 payment lost from balances and dashboard!).

---

## 2. Payment Consistency Strategy for Shayona Desktop

### 2.1 Payment Immutability & Rules
- **No Edit / No Delete on Payments**: Match the mobile app—individual `payments` rows are **immutable** once recorded. Corrections (if ever needed later) must be modeled via invoice edit or future adjustment policy, never by mutating historical `payments` rows silently.
- **UUIDv4 + Outbox Idempotency**: Every payment event receives a stable client-generated UUIDv4 (`payment.id`) at entry time. Retrying a failed network request uses `INSERT ... ON CONFLICT (id) DO NOTHING` / `UPSERT` by `id` so retries never create duplicate payment rows or double-increment `paid_amount`.

### 2.2 Desktop Client-Side Payment Recording & Sync
1. **Desktop `recordPayment()`**:
   - Validates `amount > 0`, `remaining_amount > 0`, and `amountPaise <= remaining_amount` inside a local SQLite `BEGIN IMMEDIATE` transaction.
   - Inserts into local `payments`, updates local `invoices.paid_amount` & `remaining_amount`, and appends a `PAYMENT` `CREATE` operation to `sync_outbox` (does **not** overwrite any queued `INVOICE` `CREATE`!).
   - **Critical**: Desktop `recordPayment()` does **NOT** send a blind absolute `invoices.upsert({ paid_amount })` to Supabase when syncing a payment! Instead, payment synchronization is atomic on the server (see Section 2.3).
2. **Authoritative Balance Derivation**:
   - For any invoice, let `base_paid = invoices.paid_amount - SUM(synced_payments_before_sync)` (or explicitly tracked `opening_paid_amount` when server migration is approved).
   - Local UI always displays `paid_amount` and `remaining_amount = Math.max(0, total_amount - paid_amount)`.

---

## 3. Server-Side Atomicity vs Client-Only Limits

Can safe concurrency with the existing mobile app be guaranteed **purely on the Desktop client** without any DB function or mobile awareness?
**Finding: NO — not completely.**
- **Why**: Even if Desktop uses an atomic server RPC (`record_invoice_payment`) so Desktop never overwrites Mobile's payments, **the existing mobile app (`sync.service.ts:215`) still sends an absolute `invoices.upsert({ paid_amount: stale_local_total })` whenever Mobile records a payment or edits an invoice**, which can overwrite Desktop's `paid_amount` on `invoices` unless guarded server-side!

### Proposed Minimal Server-Side Database Enhancement (Proposed Migration `009`, Not Applied)

A small, backward-compatible PostgreSQL migration on Supabase can protect **both** Desktop and Mobile without breaking the existing mobile app:

1. **Idempotent Atomic RPC `public.record_invoice_payment(...)`** (used by Desktop):
   - Locks the parent `invoices` row `FOR UPDATE` where `id = p_invoice_id AND user_id = auth.uid()`.
   - Inserts into `public.payments` with `ON CONFLICT (id) DO NOTHING`.
   - **Only if inserted** (`FOUND`):
     - `v_new_paid := v_invoice.paid_amount + p_amount;`
     - `v_new_remaining := GREATEST(0, v_invoice.total_amount - v_new_paid);`
     - Updates `invoices.paid_amount = v_new_paid`, `remaining_amount = v_new_remaining`, `updated_at = NOW()`.
   - Returns `{ inserted, paid_amount, remaining_amount, overpaid_paise: GREATEST(0, v_new_paid - v_invoice.total_amount) }`.
2. **Backward-Compatible `BEFORE UPDATE` Guard Trigger on `public.invoices`** (protects against stale Mobile `upsert`):
   - Computes `v_payments_sum := COALESCE((SELECT SUM(amount) FROM public.payments WHERE invoice_id = NEW.id), 0)`.
   - If `NEW.paid_amount < v_payments_sum` (for example, Mobile sent stale `paid_amount` overwriting a concurrent Desktop payment):
     - Clamp `NEW.paid_amount := GREATEST(OLD.paid_amount, v_payments_sum)` and recompute `NEW.remaining_amount := GREATEST(0, NEW.total_amount - NEW.paid_amount)`.
   - *Limitation*: If Mobile created an invoice with `initial_paid = ₹1,000` (no `payments` row) and `OLD.paid_amount` already reflects `₹1,000 + Desktop ₹3,000 = ₹4,000`, `GREATEST(OLD.paid_amount, v_payments_sum)` prevents Mobile's stale `₹1,000 + ₹2,000 = ₹3,000` from reducing `paid_amount` below `₹4,000`—unless the user intentionally lowered `paid_amount` in `Edit Invoice`!
   - Therefore, for true exactness across `createInvoice` + `updateInvoice` + `recordPayment`:
     - **Recommended Option A (Cleanest Long-Term)**: Create a `payments` row whenever `createInvoice` receives `paid_amount > 0` (and backfill existing invoices where `paid_amount > SUM(payments.amount)` with one initial payment row), making `SUM(payments.amount)` the **single authoritative source of truth** on both Mobile and Desktop.
     - **Option B (Zero Mobile Change)**: Desktop uses `record_invoice_payment` RPC; DB trigger prevents `paid_amount` regression below `SUM(payments.amount)`; Desktop flags any discrepancy between `invoices.paid_amount` and `SUM(payments.amount)` as a financial audit alert for review.

---

## 4. Overpayment & Concurrent Invoice Edit Behavior

1. **Client-Side Validation**: Both Desktop and Mobile block `payment > remaining_amount` in the UI (`cannotExceedBaki`).
2. **Concurrent Offline Overpayment**:
   - Suppose `total = ₹10,000`, `remaining = ₹10,000`. Mobile collects `₹7,000` offline and Desktop collects `₹6,000` offline (total `₹13,000`).
   - **Rule**: **Never silently discard a legitimate collected payment.** Both `payments` rows (`₹7,000` and `₹6,000`) MUST persist in `payments` for auditability.
   - `remaining_amount` stays `GREATEST(0, total_amount - paid_amount) = 0`, `paid_amount = ₹13,000` (or capped? **Requires design decision!**), and Desktop surfaces an explicit **Overpayment Warning / Conflict Banner** (`Overpaid by ₹3,000.00`) on the invoice detail and Sync Conflicts panel so the shop owner can adjust the invoice or refund the customer.
   - *Note*: `001_initial_schema.sql` has `CHECK (paid_amount >= 0)` and `CHECK (remaining_amount >= 0)`, **not** `paid_amount <= total_amount`, so PostgreSQL itself will accept `paid_amount = 1300000` with `remaining_amount = 0` without failing! However, `backupService.validateBackup` (`backup.service.ts:174`) currently rejects `paid > total`—if concurrent overpayment is allowed to persist as `paid > total`, `validateBackup` would need to handle or flag it rather than failing backup restore!
3. **Concurrent Invoice Total Edit + Payment**:
   - If Mobile edits an invoice's `total_amount` from `₹10,000` down to `₹8,000` while Desktop recorded `₹9,000` payment offline:
   - Desktop detects `server.updated_at > base_server_updated_at` before pushing an `INVOICE` `UPDATE`, logs a `sync_conflicts` record, preserves both the payment and the local edit in SQLite, and prompts the owner to resolve.

---

## 5. Summary of Classifications

| Item | Classification | Evidence / Files |
| :--- | :--- | :--- |
| Payments are append-only (no edit/delete) | **Verified and safe** | `src/services/invoice.service.ts:570-708`, `app/(app)/invoices/[id].tsx` |
| Client-generated UUID prevents duplicate insert on retry | **Verified and safe** (with `ON CONFLICT DO NOTHING` / `upsert`) | `src/services/invoice.service.ts:648`, `src/services/sync.service.ts:266` |
| `createInvoice` / `updateInvoice` mutate `paid_amount` without `payments` rows | **Requires a design decision** | `src/services/invoice.service.ts:320, 480` |
| Mobile `recordPayment` overwrites `invoices.paid_amount` via `upsert` | **Requires a mobile compatibility change** + **Requires a database migration** | `src/services/invoice.service.ts:684`, `src/services/sync.service.ts:215` |
| Concurrent offline payments causing `paid_amount > total_amount` vs `backup.service.ts` `paid > total` check | **Requires a design decision** | `001_initial_schema.sql:87-89`, `src/services/backup.service.ts:174` |
| Desktop `record_invoice_payment` atomic RPC & server guard | **Requires a database migration** (proposed `009`) | Proposed `supabase/migrations/009_payment_consistency.sql` |

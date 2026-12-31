# Proposed Migration 009 — Payment Consistency & Authoritative Balances

**Files:**
- Forward migration (proposed): [009_payment_consistency.sql](file:///C:/Users/krish%20vasoya/OneDrive/Desktop/shayon%20deck/docs/migrations/009_payment_consistency.sql)
- Rollback script: [009_payment_consistency_rollback.sql](file:///C:/Users/krish%20vasoya/OneDrive/Desktop/shayon%20deck/docs/migrations/009_payment_consistency_rollback.sql)

> [!CAUTION]
> **Production Restriction:** Do **not** apply Migration 009 to production Supabase without explicit separate approval and staged verification against a dev/staging clone of the production schema.

---

## 1. Compatibility Verification Against Existing Production Schema (`001`–`007`)

Verified against `shayona2/supabase/migrations/001_initial_schema.sql` through `007_profile_address.sql`:
- `public.invoices` has `update_invoices_updated_at` (`BEFORE UPDATE` calling `update_updated_at_column()`). Migration 009's `trg_invoices_guard_totals` is also a `BEFORE UPDATE` trigger; PostgreSQL runs `BEFORE UPDATE` triggers alphabetically (`guard` runs before `update_invoices_updated_at`), so `NEW.updated_at = NOW()` remains intact.
- `public.payments` (`005`) references `public.profiles(id)` on `user_id` and `public.invoices(id)` on `invoice_id`, with `amount BIGINT NOT NULL CHECK (amount > 0)`. Migration 009 ensures `profiles` exists before backfilling and only backfills `WHERE i.paid_amount > SUM(payments.amount)` (strictly `> 0`).
- `trg_invoices_after_insert_initial_payment` handles existing mobile `createInvoice()` calls that insert `invoices` with `paid_amount > 0` and no `payments` row, bridging mobile to the payment-authoritative model without modifying mobile files.
- **Important Mobile Edit Caveat**: Under Migration 009, `trg_invoices_guard_totals` enforces `invoices.paid_amount = SUM(payments.amount)` on `UPDATE`. If an existing mobile user opens **Edit Bill** (`app/(app)/invoices/create.tsx`) and directly edits the `paid_amount_rupees` input on an existing invoice, the server will preserve `SUM(payments.amount)` rather than letting an un-audited invoice header edit overwrite payment history. Additional payments must be recorded via `+ Record Payment (Jama)`. Verify this workflow expectation with the shop owner before deploying Migration 009 to production.

---

## 2. Pre-Deployment Staging Test Plan (Required Before Production Approval)

Before applying Migration 009 to production, run a PostgreSQL/Supabase staging verification suite covering:
1. **Backfill verification**: Invoices with `paid_amount > 0` and 0 `payments` rows receive exactly 1 deterministic backfill row; re-running `009` inserts 0 duplicates; `paid_amount` and `remaining_amount` remain identical pre- and post-migration.
2. **Payment insertion**: `record_invoice_payment(...)` inserts 1 `payments` row, increments `invoices.paid_amount`, and reduces `invoices.remaining_amount = GREATEST(0, total_amount - paid_amount)`.
3. **Duplicate UUID retry**: Calling `record_invoice_payment` twice with the same `p_payment_id` returns `inserted = false` on the second call and does **not** double-add `paid_amount`.
4. **Payment update & deletion**: Updating or deleting a `payments` row in SQL/staging triggers `trg_payments_recompute_invoice` and updates `invoices.paid_amount` and `remaining_amount` accurately.
5. **Concurrent offline payments**: Two concurrent payments (`p1`, `p2`) + a stale client `invoices.update({ paid_amount: stale })` result in `invoices.paid_amount = p1 + p2` (stale value rejected by `trg_invoices_guard_totals`).
6. **Overpayment**: Payments summing above `total_amount` persist in `payments`, clamp `remaining_amount = 0`, and return `overpaid_amount > 0`.
7. **RLS isolation**: User B calling `record_invoice_payment` for User A's `invoice_id` fails with `'Invoice not found or forbidden'`; User B cannot `SELECT/INSERT/UPDATE/DELETE` User A's `payments` or `expenses`.
8. **Rollback verification**: Running `009_payment_consistency_rollback.sql` drops Migration 009 triggers/functions first, restores `005`/`006` policies, and leaves `invoices.paid_amount` intact.

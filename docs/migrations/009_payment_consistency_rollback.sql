-- ==============================================================================
-- SHAYONA: ROLLBACK SCRIPT FOR PROPOSED MIGRATION 009
-- STATUS: ROLLBACK PLAN ONLY — RESTORES PRE-009 TRIGGER & POLICY STATE
-- ==============================================================================
-- Note: Backfilled initial payment rows in public.payments with notes
-- 'Initial payment recorded at billing (Migration 009 backfill)' are preserved
-- or optionally removed below without altering invoices.paid_amount once triggers
-- are dropped first.
-- ==============================================================================

BEGIN;

-- 1. Drop Migration 009 triggers first (so removing backfill rows does not zero paid_amount)
DROP TRIGGER IF EXISTS trg_payments_recompute_invoice ON public.payments;
DROP TRIGGER IF EXISTS trg_invoices_guard_totals ON public.invoices;
DROP TRIGGER IF EXISTS trg_invoices_after_insert_initial_payment ON public.invoices;
DROP TRIGGER IF EXISTS update_payments_updated_at ON public.payments;
DROP TRIGGER IF EXISTS update_expenses_updated_at ON public.expenses;

-- 2. Drop Migration 009 functions & RPC
DROP FUNCTION IF EXISTS public.record_invoice_payment(UUID, UUID, BIGINT, DATE, TEXT);
DROP FUNCTION IF EXISTS public.recompute_invoice_payment_totals();
DROP FUNCTION IF EXISTS public.guard_invoice_financial_totals();
DROP FUNCTION IF EXISTS public.record_initial_invoice_payment_on_insert();

-- 3. Restore original 005_payment_history.sql & 006_expenses.sql policies
DROP POLICY IF EXISTS "Users can view own payments" ON public.payments;
CREATE POLICY "Users can view own payments"
  ON public.payments FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own payments" ON public.payments;
CREATE POLICY "Users can insert own payments"
  ON public.payments FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.invoices
      WHERE id = invoice_id AND user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own payments" ON public.payments;
CREATE POLICY "Users can update own payments"
  ON public.payments FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own payments" ON public.payments;
CREATE POLICY "Users can delete own payments"
  ON public.payments FOR DELETE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own expenses" ON public.expenses;
CREATE POLICY "Users can view own expenses"
  ON public.expenses FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own expenses" ON public.expenses;
CREATE POLICY "Users can insert own expenses"
  ON public.expenses FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own expenses" ON public.expenses;
CREATE POLICY "Users can update own expenses"
  ON public.expenses FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own expenses" ON public.expenses;
CREATE POLICY "Users can delete own expenses"
  ON public.expenses FOR DELETE
  USING (auth.uid() = user_id);

-- 4. Optional cleanup of synthetic backfill rows (safe because triggers are already dropped):
DELETE FROM public.payments
WHERE notes = 'Initial payment recorded at billing (Migration 009 backfill)';

COMMIT;

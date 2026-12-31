-- ==============================================================================
-- SHAYONA: PROPOSED MIGRATION 009 — PAYMENT CONSISTENCY & AUTHORITATIVE BALANCES
-- STATUS: PROPOSAL ONLY — DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT APPROVAL
-- ==============================================================================
-- Purpose:
--   1. Backfill historical upfront invoice payments (created at billing time
--      without a payments row) into public.payments so SUM(payments.amount) is
--      authoritative for every invoice.
--   2. Automatically derive invoices.paid_amount and invoices.remaining_amount
--      from public.payments via row-level triggers.
--   3. Prevent stale client invoices.upsert() calls from overwriting paid_amount.
--   4. Provide an idempotent, row-locked RPC public.record_invoice_payment(...)
--      for safe concurrent offline payments from mobile and desktop.
--   5. Harden missing updated_at triggers and RLS policies on payments/expenses.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Backfill Missing Profiles & Historical Initial Payments (Idempotent)
-- ------------------------------------------------------------------------------
-- Ensure every invoice user_id has a matching profiles row (payments.user_id FK)
INSERT INTO public.profiles (id, shop_name, language)
SELECT DISTINCT i.user_id, 'Shayona Enterprise', 'en'
FROM public.invoices i
LEFT JOIN public.profiles p ON p.id = i.user_id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

-- Backfill unrecorded upfront payments where invoices.paid_amount > SUM(payments.amount).
-- Uses a deterministic UUID v5-style MD5-derived UUID from invoice.id so re-running
-- this script never duplicates the backfill row.
INSERT INTO public.payments (id, user_id, invoice_id, amount, payment_date, notes, created_at, updated_at)
SELECT
  (
    substr(md5('shayona-m009-init-' || i.id::text), 1, 8) || '-' ||
    substr(md5('shayona-m009-init-' || i.id::text), 9, 4) || '-' ||
    '4' || substr(md5('shayona-m009-init-' || i.id::text), 14, 3) || '-' ||
    'a' || substr(md5('shayona-m009-init-' || i.id::text), 18, 3) || '-' ||
    substr(md5('shayona-m009-init-' || i.id::text), 21, 12)
  )::uuid AS id,
  i.user_id,
  i.id AS invoice_id,
  (i.paid_amount - COALESCE(p_sum.total_paid, 0)) AS amount,
  i.invoice_date AS payment_date,
  'Initial payment recorded at billing (Migration 009 backfill)' AS notes,
  i.created_at,
  NOW()
FROM public.invoices i
LEFT JOIN (
  SELECT invoice_id, SUM(amount) AS total_paid
  FROM public.payments
  GROUP BY invoice_id
) p_sum ON p_sum.invoice_id = i.id
WHERE i.paid_amount > COALESCE(p_sum.total_paid, 0)
ON CONFLICT (id) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. Trigger Functions: Authoritative paid_amount & remaining_amount
-- ------------------------------------------------------------------------------

-- Recomputes paid_amount & remaining_amount on the parent invoice whenever
-- public.payments changes (INSERT, UPDATE, DELETE).
CREATE OR REPLACE FUNCTION public.recompute_invoice_payment_totals()
RETURNS TRIGGER AS $$
DECLARE
  v_invoice_id UUID;
  v_paid_sum BIGINT;
BEGIN
  v_invoice_id := COALESCE(NEW.invoice_id, OLD.invoice_id);

  -- Skip if parent invoice no longer exists (e.g., cascade delete)
  IF NOT EXISTS (SELECT 1 FROM public.invoices WHERE id = v_invoice_id) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Mark internal trigger context so invoices BEFORE UPDATE guard permits sync
  PERFORM set_config('shayona.recomputing_payments', 'on', true);

  SELECT COALESCE(SUM(amount), 0)
  INTO v_paid_sum
  FROM public.payments
  WHERE invoice_id = v_invoice_id;

  UPDATE public.invoices
  SET
    paid_amount = v_paid_sum,
    remaining_amount = GREATEST(0, total_amount - v_paid_sum),
    updated_at = NOW()
  WHERE id = v_invoice_id;

  PERFORM set_config('shayona.recomputing_payments', 'off', true);

  -- If a payment's invoice_id was reassigned (not used in UI), recompute old invoice too
  IF TG_OP = 'UPDATE' AND OLD.invoice_id IS DISTINCT FROM NEW.invoice_id THEN
    IF EXISTS (SELECT 1 FROM public.invoices WHERE id = OLD.invoice_id) THEN
      PERFORM set_config('shayona.recomputing_payments', 'on', true);
      SELECT COALESCE(SUM(amount), 0)
      INTO v_paid_sum
      FROM public.payments
      WHERE invoice_id = OLD.invoice_id;

      UPDATE public.invoices
      SET
        paid_amount = v_paid_sum,
        remaining_amount = GREATEST(0, total_amount - v_paid_sum),
        updated_at = NOW()
      WHERE id = OLD.invoice_id;
      PERFORM set_config('shayona.recomputing_payments', 'off', true);
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_payments_recompute_invoice ON public.payments;
CREATE TRIGGER trg_payments_recompute_invoice
  AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.recompute_invoice_payment_totals();

-- Guards public.invoices BEFORE INSERT/UPDATE so stale client paid_amount cannot
-- overwrite authoritative payment records, and remaining_amount is always consistent.
CREATE OR REPLACE FUNCTION public.guard_invoice_financial_totals()
RETURNS TRIGGER AS $$
DECLARE
  v_paid_sum BIGINT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Preserve initial_paid passed at creation until AFTER INSERT records payment row
    NEW.paid_amount := GREATEST(0, COALESCE(NEW.paid_amount, 0));
    NEW.remaining_amount := GREATEST(0, NEW.total_amount - NEW.paid_amount);
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE'
  IF current_setting('shayona.recomputing_payments', true) = 'on' THEN
    NEW.remaining_amount := GREATEST(0, NEW.total_amount - NEW.paid_amount);
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_paid_sum
  FROM public.payments
  WHERE invoice_id = NEW.id;

  -- Force authoritative paid_amount from payments table; never allow stale client overwrite
  NEW.paid_amount := v_paid_sum;
  NEW.remaining_amount := GREATEST(0, NEW.total_amount - v_paid_sum);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_invoices_guard_totals ON public.invoices;
CREATE TRIGGER trg_invoices_guard_totals
  BEFORE INSERT OR UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.guard_invoice_financial_totals();

-- Compatibility bridge for mobile createInvoice(): if an invoice is inserted
-- with paid_amount > 0 and no payment row exists yet, create a deterministic initial payment row.
CREATE OR REPLACE FUNCTION public.record_initial_invoice_payment_on_insert()
RETURNS TRIGGER AS $$
DECLARE
  v_init_payment_id UUID;
BEGIN
  IF NEW.paid_amount > 0 AND NOT EXISTS (
    SELECT 1 FROM public.payments WHERE invoice_id = NEW.id
  ) THEN
    v_init_payment_id := (
      substr(md5('shayona-init-pay-' || NEW.id::text), 1, 8) || '-' ||
      substr(md5('shayona-init-pay-' || NEW.id::text), 9, 4) || '-' ||
      '4' || substr(md5('shayona-init-pay-' || NEW.id::text), 14, 3) || '-' ||
      'a' || substr(md5('shayona-init-pay-' || NEW.id::text), 18, 3) || '-' ||
      substr(md5('shayona-init-pay-' || NEW.id::text), 21, 12)
    )::uuid;

    INSERT INTO public.payments (id, user_id, invoice_id, amount, payment_date, notes)
    VALUES (
      v_init_payment_id,
      NEW.user_id,
      NEW.id,
      NEW.paid_amount,
      NEW.invoice_date,
      'Initial payment at billing'
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_invoices_after_insert_initial_payment ON public.invoices;
CREATE TRIGGER trg_invoices_after_insert_initial_payment
  AFTER INSERT ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.record_initial_invoice_payment_on_insert();

-- ------------------------------------------------------------------------------
-- 3. Idempotent Atomic Payment Recording RPC (SECURITY INVOKER — RLS Enforced)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_invoice_payment(
  p_payment_id UUID,
  p_invoice_id UUID,
  p_amount BIGINT,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE (
  inserted BOOLEAN,
  payment_id UUID,
  invoice_id UUID,
  total_amount BIGINT,
  paid_amount BIGINT,
  remaining_amount BIGINT,
  overpaid_amount BIGINT
) AS $$
DECLARE
  v_user_id UUID;
  v_inv RECORD;
  v_row_count INTEGER := 0;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid payment amount: must be greater than zero';
  END IF;

  -- Lock parent invoice row owned by authenticated user
  SELECT i.id, i.user_id, i.total_amount, i.paid_amount, i.remaining_amount
  INTO v_inv
  FROM public.invoices i
  WHERE i.id = p_invoice_id
    AND i.user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found or forbidden';
  END IF;

  -- Idempotent insert keyed by stable client UUID
  INSERT INTO public.payments (id, user_id, invoice_id, amount, payment_date, notes)
  VALUES (
    p_payment_id,
    v_user_id,
    p_invoice_id,
    p_amount,
    COALESCE(p_payment_date, CURRENT_DATE),
    NULLIF(btrim(p_notes), '')
  )
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS v_row_count = ROW_COUNT;

  -- Read authoritative invoice totals (updated by trg_payments_recompute_invoice)
  SELECT i.id, i.total_amount, i.paid_amount, i.remaining_amount
  INTO v_inv
  FROM public.invoices i
  WHERE i.id = p_invoice_id
    AND i.user_id = v_user_id;

  RETURN QUERY SELECT
    (v_row_count > 0) AS inserted,
    p_payment_id AS payment_id,
    v_inv.id AS invoice_id,
    v_inv.total_amount,
    v_inv.paid_amount,
    v_inv.remaining_amount,
    GREATEST(0, v_inv.paid_amount - v_inv.total_amount) AS overpaid_amount;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

-- ------------------------------------------------------------------------------
-- 4. Missing updated_at Triggers & RLS Hardening on payments / expenses
-- ------------------------------------------------------------------------------
CREATE OR REPLACE TRIGGER update_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE OR REPLACE TRIGGER update_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Tighten payments RLS to authenticated role and verify invoice ownership on UPDATE
DROP POLICY IF EXISTS "Users can view own payments" ON public.payments;
CREATE POLICY "Users can view own payments"
  ON public.payments FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own payments" ON public.payments;
CREATE POLICY "Users can insert own payments"
  ON public.payments FOR INSERT
  TO authenticated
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
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.invoices
      WHERE id = invoice_id AND user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own payments" ON public.payments;
CREATE POLICY "Users can delete own payments"
  ON public.payments FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Tighten expenses RLS to authenticated role
DROP POLICY IF EXISTS "Users can view own expenses" ON public.expenses;
CREATE POLICY "Users can view own expenses"
  ON public.expenses FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own expenses" ON public.expenses;
CREATE POLICY "Users can insert own expenses"
  ON public.expenses FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own expenses" ON public.expenses;
CREATE POLICY "Users can update own expenses"
  ON public.expenses FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own expenses" ON public.expenses;
CREATE POLICY "Users can delete own expenses"
  ON public.expenses FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

COMMIT;

-- ============================================================
-- DISCOVA Migration 007: Paystack payment reference ledger
-- Prevents replaying a successful Paystack reference to re-grant
-- plans after cancel/downgrade. Idempotent — safe to re-run.
-- ============================================================

CREATE TABLE IF NOT EXISTS paystack_processed_references (
  reference    text PRIMARY KEY,
  user_id      uuid,
  email        text,
  plan         text NOT NULL,
  amount       integer,
  currency     text,
  source       text,
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_paystack_processed_refs_user
  ON paystack_processed_references (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_paystack_processed_refs_email
  ON paystack_processed_references (email)
  WHERE email IS NOT NULL;

ALTER TABLE paystack_processed_references ENABLE ROW LEVEL SECURITY;

-- No client access — service role only (bypasses RLS)
DROP POLICY IF EXISTS "paystack_refs_service_role" ON paystack_processed_references;
CREATE POLICY "paystack_refs_service_role" ON paystack_processed_references
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

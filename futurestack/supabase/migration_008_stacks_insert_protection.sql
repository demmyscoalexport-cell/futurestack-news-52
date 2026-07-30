-- ============================================================
-- DISCOVA Migration 008: Lock down anonymous stacks inserts
-- Removes "creator_id IS NULL" insert bypass that let anyone
-- pollute the public stacks catalog via the anon key.
-- Idempotent — safe to re-run.
-- ============================================================

DROP POLICY IF EXISTS "stacks_owner_insert" ON stacks;
CREATE POLICY "stacks_owner_insert" ON stacks
  FOR INSERT
  WITH CHECK (auth.uid() = creator_id);

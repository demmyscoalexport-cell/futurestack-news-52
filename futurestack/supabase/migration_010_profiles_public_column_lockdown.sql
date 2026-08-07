-- ============================================================
-- DISCOVA Migration 010: Lock down sensitive profiles columns
-- Idempotent — safe to run multiple times
--
-- Bug: profiles_public_read USING (true) plus wide GRANT SELECT
-- let anyone with the public anon key dump emails, Clerk IDs,
-- billing plan, and Stripe customer/subscription IDs.
--
-- Fix: revoke full-table SELECT from anon/authenticated and grant
-- only public display columns needed for author/stack joins.
-- Private fields are read via service-role API routes.
-- ============================================================

REVOKE SELECT ON TABLE profiles FROM anon, authenticated;

GRANT SELECT (
  id,
  full_name,
  avatar_url,
  bio,
  website,
  twitter,
  ai_tool_score,
  created_at,
  updated_at
) ON TABLE profiles TO anon, authenticated;

-- Owners may still update non-privileged profile fields via RLS.
-- Billing/role columns remain service-role only (see migrations 005/006).
REVOKE UPDATE ON TABLE profiles FROM anon, authenticated;

GRANT UPDATE (
  full_name,
  avatar_url,
  bio,
  website,
  twitter,
  primary_goals,
  monthly_tool_budget,
  team_size,
  onboarding_completed,
  notification_preferences,
  updated_at
) ON TABLE profiles TO authenticated;

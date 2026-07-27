-- ============================================================
-- Migration 006: Protect billing fields on profiles
-- profiles.plan (and Stripe linkage columns) gate paid features.
-- Owner RLS UPDATE currently allows any authenticated user to
-- self-set plan='pro'/'team' and bypass checkout.
-- ============================================================

ALTER TABLE profiles
  ALTER COLUMN plan SET DEFAULT 'free';

UPDATE profiles
SET plan = 'free'
WHERE plan IS NULL
   OR plan NOT IN ('free', 'pro', 'team');

CREATE OR REPLACE FUNCTION prevent_profile_billing_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (
       NEW.plan IS DISTINCT FROM OLD.plan
    OR NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
    OR NEW.stripe_subscription_id IS DISTINCT FROM OLD.stripe_subscription_id
    OR NEW.plan_expires_at IS DISTINCT FROM OLD.plan_expires_at
  )
    AND COALESCE(auth.role(), '') <> 'service_role'
  THEN
    RAISE EXCEPTION 'profiles billing fields can only be changed by service role';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profiles_billing ON profiles;
CREATE TRIGGER protect_profiles_billing
  BEFORE UPDATE OF plan, stripe_customer_id, stripe_subscription_id, plan_expires_at
  ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION prevent_profile_billing_escalation();

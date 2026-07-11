-- ============================================================
-- DISCOVA Migration 005: Protect authorization roles
-- Keeps user personalization roles separate from admin auth roles.
-- Idempotent — safe to run multiple times
-- ============================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS persona_role text;

-- Move previously stored personalization values out of the auth role column.
UPDATE profiles
SET persona_role = role
WHERE persona_role IS NULL
  AND role IN (
    'founder',
    'developer',
    'designer',
    'marketer',
    'student',
    'agency',
    'freelancer',
    'creator',
    'saas-founder'
  );

UPDATE profiles
SET role = 'user'
WHERE role IS NULL
  OR role IN (
    'founder',
    'developer',
    'designer',
    'marketer',
    'student',
    'agency',
    'freelancer',
    'creator',
    'saas-founder'
  );

CREATE OR REPLACE FUNCTION protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.role() <> 'service_role' AND COALESCE(NEW.role, 'user') <> 'user' THEN
      RAISE EXCEPTION 'profiles.role can only be set by service role';
    END IF;

    NEW.role := COALESCE(NEW.role, 'user');
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'profiles.role can only be changed by service role';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_role_guard ON profiles;
CREATE TRIGGER profiles_role_guard
  BEFORE INSERT OR UPDATE OF role ON profiles
  FOR EACH ROW EXECUTE FUNCTION protect_profile_role();

-- Profiles include private email and auth-role data; direct client reads are owner-only.
DROP POLICY IF EXISTS "profiles_public_read" ON profiles;
DROP POLICY IF EXISTS "profiles_owner_read" ON profiles;
CREATE POLICY "profiles_owner_read" ON profiles
  FOR SELECT
  USING (auth.uid() = id OR auth.role() = 'service_role');

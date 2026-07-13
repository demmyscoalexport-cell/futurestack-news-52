-- ============================================================
-- Migration 005: Protect authorization roles
-- Keeps user persona data out of profiles.role, which gates admin access.
-- ============================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS persona_role text;

ALTER TABLE profiles
  ALTER COLUMN role SET DEFAULT 'user';

UPDATE profiles
SET
  persona_role = COALESCE(persona_role, role),
  role = 'user'
WHERE role IS NOT NULL
  AND role NOT IN ('user', 'editor', 'admin');

UPDATE profiles
SET role = 'user'
WHERE role IS NULL;

DROP POLICY IF EXISTS "profiles_public_read" ON profiles;
DROP POLICY IF EXISTS "profiles_owner_read" ON profiles;
CREATE POLICY "profiles_owner_read" ON profiles
  FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_owner_write" ON profiles;
DROP POLICY IF EXISTS "profiles_owner_update" ON profiles;
CREATE POLICY "profiles_owner_update" ON profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE OR REPLACE FUNCTION prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
    AND COALESCE(auth.role(), '') <> 'service_role'
  THEN
    RAISE EXCEPTION 'profiles.role can only be changed by service role';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profiles_role ON profiles;
CREATE TRIGGER protect_profiles_role
  BEFORE UPDATE OF role ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION prevent_profile_role_escalation();

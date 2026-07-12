-- ============================================================
-- Migration 005: Protect profile authorization roles
-- Idempotent — safe to run multiple times
-- ============================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS persona_role text;

ALTER TABLE profiles
  ALTER COLUMN role SET DEFAULT 'user';

UPDATE profiles
SET persona_role = role
WHERE persona_role IS NULL
  AND role IN (
    'freelancer',
    'agency',
    'saas-founder',
    'founder',
    'developer',
    'designer',
    'marketer',
    'student',
    'creator'
  );

UPDATE profiles
SET role = 'user'
WHERE role IS NULL
  OR role NOT IN ('user', 'editor', 'admin');

CREATE OR REPLACE FUNCTION prevent_profile_role_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'profiles.role cannot be updated by clients';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_profile_role_update ON profiles;
CREATE TRIGGER prevent_profile_role_update
  BEFORE UPDATE OF role ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION prevent_profile_role_update();

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO profiles (id, full_name, avatar_url, role, persona_role)
  VALUES (
    NEW.id,
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'avatar_url',
    'user',
    NEW.raw_user_meta_data->>'persona_role'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

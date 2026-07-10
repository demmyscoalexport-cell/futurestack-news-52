-- ============================================================
-- Migration 005: separate persona data from authorization role
-- ============================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS persona_role text;

UPDATE profiles
SET persona_role = role
WHERE persona_role IS NULL
  AND role IN ('freelancer', 'agency', 'saas-founder');

UPDATE profiles
SET role = 'user'
WHERE role IS NULL
  OR role IN ('freelancer', 'agency', 'saas-founder');

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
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

DROP TRIGGER IF EXISTS protect_profile_role ON profiles;
DROP FUNCTION IF EXISTS prevent_profile_role_escalation();

CREATE FUNCTION prevent_profile_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role IS DISTINCT FROM NEW.role AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'profiles.role can only be changed by trusted admin service code';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER protect_profile_role
  BEFORE UPDATE OF role ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION prevent_profile_role_escalation();

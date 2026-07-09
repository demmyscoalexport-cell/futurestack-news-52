-- ============================================================
-- DISCOVA Migration 005: protect profile authorization roles
-- Idempotent — safe to run multiple times
-- ============================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS persona_role text;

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
   OR role NOT IN ('user', 'editor', 'admin');

ALTER TABLE profiles
  ALTER COLUMN role SET DEFAULT 'user';

ALTER TABLE profiles
  DROP CONSTRAINT IF EXISTS profiles_role_authorization_check;

ALTER TABLE profiles
  ADD CONSTRAINT profiles_role_authorization_check
  CHECK (role IN ('user', 'editor', 'admin'));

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
    CASE
      WHEN NEW.raw_user_meta_data->>'persona_role' IN (
        'founder',
        'developer',
        'designer',
        'marketer',
        'student',
        'agency',
        'freelancer',
        'creator',
        'saas-founder'
      )
      THEN NEW.raw_user_meta_data->>'persona_role'
      ELSE NULL
    END
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION prevent_profile_role_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'profiles.role can only be changed by service role';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_role_updates ON profiles;
CREATE TRIGGER protect_profile_role_updates
  BEFORE UPDATE OF role ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION prevent_profile_role_change();

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_public_read" ON profiles;
DROP POLICY IF EXISTS "profiles_owner_write" ON profiles;
DROP POLICY IF EXISTS "profiles_owner_update" ON profiles;
DROP POLICY IF EXISTS "profiles_owner_select" ON profiles;
DROP POLICY IF EXISTS "profiles_service_role_write" ON profiles;

CREATE POLICY "profiles_owner_select" ON profiles
  FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "profiles_owner_update" ON profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_service_role_write" ON profiles
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

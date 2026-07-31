-- ============================================================
-- migration_009: Lock down affiliate SECURITY DEFINER RPCs +
-- ensure affiliate_links / affiliate_clicks have RLS.
--
-- Bug: schema-additions.sql created SECURITY DEFINER functions
-- (get_affiliate_tools, get_affiliate_stats, …) without revoking
-- PUBLIC/anon EXECUTE. Anyone with the anon key could call them
-- and exfiltrate affiliate URLs, commissions, notes, and click stats.
--
-- Also: deploy_schema.sql created affiliate_links without RLS;
-- this migration enables RLS + service-role-only writes.
-- ============================================================

-- ── 1. Affiliate links RLS (idempotent) ──────────────────────
ALTER TABLE IF EXISTS affiliate_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "affiliate_links_public_read" ON affiliate_links;
DROP POLICY IF EXISTS "afl_public_read" ON affiliate_links;
DROP POLICY IF EXISTS "affiliate_links_admin_all" ON affiliate_links;
DROP POLICY IF EXISTS "affiliate_links_service_write" ON affiliate_links;
DROP POLICY IF EXISTS "afl_service_role_write" ON affiliate_links;

CREATE POLICY "affiliate_links_public_read"
  ON affiliate_links FOR SELECT
  USING (is_active = true);

CREATE POLICY "affiliate_links_service_write"
  ON affiliate_links FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- ── 2. Affiliate clicks RLS (idempotent) ─────────────────────
ALTER TABLE IF EXISTS affiliate_clicks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "affiliate_clicks_public_insert" ON affiliate_clicks;
DROP POLICY IF EXISTS "afc_anon_insert" ON affiliate_clicks;
DROP POLICY IF EXISTS "affiliate_clicks_admin_select" ON affiliate_clicks;
DROP POLICY IF EXISTS "afc_no_public_read" ON affiliate_clicks;
DROP POLICY IF EXISTS "affiliate_clicks_service_write" ON affiliate_clicks;
DROP POLICY IF EXISTS "afc_service_role_write" ON affiliate_clicks;

CREATE POLICY "affiliate_clicks_anon_insert"
  ON affiliate_clicks FOR INSERT
  WITH CHECK (true);

CREATE POLICY "affiliate_clicks_no_public_read"
  ON affiliate_clicks FOR SELECT
  USING (false);

CREATE POLICY "affiliate_clicks_service_write"
  ON affiliate_clicks FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- ── 3. Revoke PUBLIC/anon execute on SECURITY DEFINER RPCs ───
-- Admin API routes call these via the service-role client.
DO $$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'get_affiliate_stats()',
    'get_affiliate_tools()',
    'get_affiliate_daily_trend()',
    'get_top_affiliate_tools(int, int)',
    'get_platform_stats()'
  ]
  LOOP
    BEGIN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', fn);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', fn);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
    EXCEPTION
      WHEN undefined_function THEN
        NULL; -- function may not exist yet on older DBs
    END;
  END LOOP;
END $$;

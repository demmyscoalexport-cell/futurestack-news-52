#!/usr/bin/env node
/**
 * Regression checks for critical redirect / affiliate / admin / reviews / RPC bugs.
 * Companion to check-critical-stripe-redirect.mjs
 */
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failed++;
  } else {
    console.log(`OK:   ${msg}`);
  }
}

const redirect = read("app/api/redirect/route.ts");
const affiliate = read("app/api/affiliate/[slug]/route.ts");
const toolsQ = read("lib/queries/tools.ts");
const supabaseRead = read("lib/queries/supabase-read.ts");
const migrationSql = read("app/api/admin/migration-sql/route.ts");
const reviews = read("app/api/reviews/route.ts");
const safeDest = read("lib/affiliate/safe-destination.ts");
const mig009 = read("supabase/migration_009_affiliate_rpc_and_links_rls.sql");
const deploy = read("supabase/deploy_schema.sql");
const schemaAdd = read("supabase/schema-additions.sql");

assert(
  safeDest.includes('startsWith("//")') && safeDest.includes("https:"),
  "safe-destination rejects protocol-relative URLs",
);

assert(
  redirect.includes("resolveAffiliateDestination") &&
    redirect.includes("status = 'active'"),
  "redirect route requires active tool + safe destination helper",
);

assert(
  redirect.includes("requireAdmin"),
  "redirect stats POST requires admin",
);

assert(
  affiliate.includes('.eq("status", "active")') &&
    affiliate.includes("status = 'active'") &&
    affiliate.includes("resolveAffiliateDestination"),
  "affiliate route filters status=active and validates destination",
);

assert(
  !affiliate.includes("`https://${destination}`"),
  "affiliate route no longer prefixes bare hosts with https://",
);

assert(
  toolsQ.includes("WHERE t.slug = $1 AND t.status = 'active'"),
  "getToolBySlug only returns active tools",
);

assert(
  supabaseRead.includes('.eq("status", "active")') &&
    supabaseRead.includes('.eq("slug", slug)'),
  "supabaseGetToolBySlug only returns active tools",
);

assert(
  migrationSql.includes("requireAdmin"),
  "migration-sql requires admin auth",
);

assert(
  reviews.includes("requireUser") && reviews.includes("status = 'active'"),
  "reviews require auth and active tool",
);

assert(
  mig009.includes("get_affiliate_tools()") &&
    mig009.includes("REVOKE ALL ON FUNCTION") &&
    mig009.includes("service_role") &&
    mig009.includes("ENABLE ROW LEVEL SECURITY"),
  "migration_009 revokes anon execute on affiliate RPCs and enables RLS",
);

assert(
  deploy.includes("ALTER TABLE affiliate_links ENABLE ROW LEVEL SECURITY"),
  "deploy_schema enables RLS on affiliate_links",
);

assert(
  schemaAdd.includes("REVOKE ALL ON FUNCTION get_affiliate_stats()") &&
    schemaAdd.includes("REVOKE ALL ON FUNCTION get_platform_stats()"),
  "schema-additions revokes PUBLIC execute on SECURITY DEFINER RPCs",
);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll critical redirect/affiliate security checks passed.");

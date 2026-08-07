#!/usr/bin/env node
/**
 * Regression guards for profiles sensitive-column exposure.
 */
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failed++;
  } else {
    console.log(`OK:   ${msg}`);
  }
}

const migration = read("supabase/migration_010_profiles_public_column_lockdown.sql");
assert(
  migration.includes("REVOKE SELECT ON TABLE profiles FROM anon, authenticated"),
  "migration 010 must revoke full-table SELECT from anon/authenticated",
);
assert(
  migration.includes("GRANT SELECT") &&
    migration.includes("full_name") &&
    !/GRANT SELECT\s*\([^)]*\bemail\b[^)]*\)/i.test(migration) &&
    !/GRANT SELECT\s*\([^)]*stripe_customer_id[^)]*\)/i.test(migration) &&
    !/GRANT SELECT\s*\([^)]*\bplan\b[^)]*\)/i.test(migration) &&
    !/GRANT SELECT\s*\([^)]*\brole\b[^)]*\)/i.test(migration),
  "migration 010 must not grant SELECT on email/role/plan/stripe columns",
);
assert(
  !/GRANT UPDATE\s*\([^)]*\brole\b[^)]*\)/i.test(migration) &&
    !/GRANT UPDATE\s*\([^)]*\bplan\b[^)]*\)/i.test(migration),
  "migration 010 must not grant UPDATE on role/plan columns",
);

const deploy = read("supabase/deploy_schema.sql");
assert(
  deploy.includes("REVOKE SELECT ON TABLE profiles FROM anon, authenticated"),
  "deploy_schema must include profiles column lockdown",
);

const planRoute = read("app/api/user/plan/route.ts");
assert(
  planRoute.includes("requireUser") && planRoute.includes('select("plan")'),
  "authenticated /api/user/plan must load plan via requireUser",
);

const hook = read("hooks/use-subscription.ts");
assert(
  hook.includes('/api/user/plan') && !hook.includes('.from("profiles")'),
  "useSubscription must read plan via API, not public profiles SELECT",
);

const account = read("app/account/page.tsx");
assert(
  !/from\("profiles"\)\.upsert\(\{[\s\S]*\brole\s*:/.test(account),
  "account page must not write profiles.role from the browser client",
);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}

console.log("\nAll profiles column lockdown checks passed");

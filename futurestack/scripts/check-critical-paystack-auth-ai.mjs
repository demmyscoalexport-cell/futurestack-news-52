#!/usr/bin/env node
/**
 * Regression checks for:
 * - Paystack payment-reference replay
 * - Auth open redirects
 * - Unauthenticated AI spend / stack catalog writes
 * - stacks RLS null-creator insert bypass
 *
 * Run: node scripts/check-critical-paystack-auth-ai.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = false;

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    failed = true;
  } else {
    console.log(`OK: ${message}`);
  }
}

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const verify = read("app/api/paystack/verify/route.ts");
const webhook = read("app/api/paystack/webhook/route.ts");
const claim = read("lib/billing/paystack-references.ts");
const migration007 = read(
  "supabase/migration_007_paystack_processed_references.sql",
);
const safeRedirect = read("lib/auth/safe-redirect.ts");
const callback = read("app/auth/callback/route.ts");
const login = read("app/login/page.tsx");
const signInAction = read("lib/actions/auth.ts");
const askAi = read("app/api/ask-ai/route.ts");
const recommend = read("app/api/stack-builder/recommend/route.ts");
const saveStack = read("app/api/stack-builder/save/route.ts");
const migration008 = read(
  "supabase/migration_008_stacks_insert_protection.sql",
);
const deploySchema = read("supabase/deploy_schema.sql");

// Paystack reference idempotency
assert(
  /claimPaystackReference/.test(verify),
  "paystack/verify claims payment references before granting plans",
);
assert(
  /claimPaystackReference/.test(webhook),
  "paystack/webhook claims payment references before granting plans",
);
assert(
  /paystack_processed_references/.test(claim),
  "claim helper inserts into paystack_processed_references",
);
assert(
  /23505/.test(claim),
  "claim helper treats unique violations as already-processed",
);
assert(
  /CREATE TABLE IF NOT EXISTS paystack_processed_references/.test(migration007),
  "migration 007 creates paystack_processed_references",
);
assert(
  /PRIMARY KEY/.test(migration007),
  "migration 007 enforces unique payment references",
);

// Open redirect protection
assert(
  /safeRedirectPath/.test(safeRedirect),
  "safeRedirectPath helper exists",
);
assert(
  /startsWith\("\/\/"\)/.test(safeRedirect) ||
    /startsWith\('\/\/'\)/.test(safeRedirect),
  "safeRedirectPath rejects protocol-relative URLs",
);
assert(
  /includes\("@"\)/.test(safeRedirect) || /includes\('@'\)/.test(safeRedirect),
  "safeRedirectPath rejects @-userinfo open redirects",
);
assert(
  /safeRedirectPath/.test(callback),
  "auth/callback sanitizes next param",
);
assert(
  /safeRedirectPath/.test(login),
  "login page sanitizes redirectTo param",
);
assert(
  /safeRedirectPath/.test(signInAction),
  "signIn server action sanitizes redirectTo",
);
assert(
  !/redirect\(redirectTo\s*\|\|/.test(signInAction),
  "signIn no longer redirects unsanitized redirectTo",
);

// Unauthenticated AI spend / stack writes
assert(/requireUser/.test(askAi), "ask-ai requires authentication");
assert(
  !/body\.context\s*\?\?/.test(askAi),
  "ask-ai does not allow client system-prompt override",
);
assert(
  /requireUser/.test(recommend),
  "stack-builder/recommend requires authentication",
);
assert(
  /requireUser/.test(saveStack),
  "stack-builder/save requires authentication",
);

// stacks RLS
assert(
  /WITH CHECK \(auth\.uid\(\) = creator_id\)/.test(migration008) &&
    !/OR creator_id IS NULL/.test(migration008),
  "migration 008 requires auth.uid() = creator_id without null bypass",
);
assert(
  !/OR creator_id IS NULL/.test(deploySchema),
  "deploy_schema no longer allows null creator_id stacks inserts",
);

if (failed) {
  console.error("\nCritical paystack/auth/AI checks FAILED");
  process.exit(1);
}

console.log("\nAll critical paystack/auth/AI checks passed");

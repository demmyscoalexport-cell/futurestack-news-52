#!/usr/bin/env node
/**
 * Regression checks for critical sync-auth + billing guards.
 * Run: node scripts/check-critical-sync-billing.mjs
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failures += 1;
  } else {
    console.log(`OK: ${msg}`);
  }
}

const syncAuth = read("lib/auth/require-sync-auth.ts");
assert(syncAuth.includes("requireAdmin"), "require-sync-auth uses requireAdmin");
assert(syncAuth.includes("x-sync-secret"), "require-sync-auth accepts x-sync-secret");
assert(syncAuth.includes("isDev"), "require-sync-auth fail-opens only in development");
assert(!/if\s*\(\s*!secret\s*\)\s*return\s*true/.test(syncAuth), "require-sync-auth does not fail-open when secret missing outside helper");

const routes = [
  "app/api/sync-news/route.ts",
  "app/api/producthunt-sync/route.ts",
  "app/api/sync-alternativeto/route.ts",
  "app/api/sync-scrapingbee/route.ts",
  "app/api/trigger-all-syncs/route.ts",
  "app/api/contentful/pull/route.ts",
];

for (const rel of routes) {
  const src = read(rel);
  assert(
    src.includes("requireSyncAuth") || src.includes("hasContentfulWebhookSecret"),
    `${rel} requires sync auth`,
  );
  assert(
    !/if\s*\(\s*!expected\s*\)\s*return\s*true/.test(src),
    `${rel} does not fail-open when secret missing`,
  );
  assert(
    !/if\s*\(\s*!secret\s*\)\s*return\s*true/.test(src),
    `${rel} does not allow unauthenticated access when SYNC_SECRET unset`,
  );
}

const stripeCheckout = read("app/api/stripe/checkout/route.ts");
assert(
  stripeCheckout.includes("resolveAllowedPriceId"),
  "stripe checkout uses allowlisted price resolution",
);
assert(
  !/PRICE_IDS\[priceId\]\s*\|\|\s*priceId/.test(stripeCheckout),
  "stripe checkout no longer accepts arbitrary client price IDs",
);

const paystackPlans = read("lib/billing/paystack-plans.ts");
assert(
  paystackPlans.includes("118_800 * 100") || paystackPlans.includes("11880000"),
  "paystack pro_annual NGN is ₦118,800 in kobo",
);
assert(
  !/pro_annual:\s*1188000\b/.test(paystackPlans),
  "paystack pro_annual is not the undercharged 1,188,000 kobo value",
);

const checkout = read("app/api/paystack/checkout/route.ts");
assert(
  checkout.includes("PAYSTACK_PLAN_PRICES"),
  "paystack checkout uses shared plan prices",
);

const verify = read("app/api/paystack/verify/route.ts");
assert(
  verify.includes("isPaystackAmountValid"),
  "paystack verify validates paid amount before granting plan",
);

const webhook = read("app/api/paystack/webhook/route.ts");
assert(
  webhook.includes("isPaystackAmountValid"),
  "paystack webhook validates paid amount before granting plan",
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll critical sync/billing checks passed");

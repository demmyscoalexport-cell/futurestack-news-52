#!/usr/bin/env node
/**
 * Regression guards for:
 * 1. Stripe webhook empty-secret fail-open / unknown-price → team grant
 * 2. Affiliate redirect open redirects (protocol-relative / non-http schemes)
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

const webhook = read("app/api/stripe/webhook/route.ts");
assert(
  !/STRIPE_WEBHOOK_SECRET\s*\|\|\s*["']["']/.test(webhook),
  "stripe webhook must not coerce missing secret to empty string",
);
assert(
  /if\s*\(\s*!webhookSecret\s*\)/.test(webhook) ||
    /if\s*\(\s*!.*webhookSecret/.test(webhook),
  "stripe webhook must fail closed when secret is missing",
);
assert(
  webhook.includes("planForStripePriceId"),
  "stripe webhook must resolve plans via allowlisted price helper",
);
assert(
  !/proIds\.includes\(priceId[^)]*\)\s*\?\s*["']pro["']\s*:\s*["']team["']/.test(webhook),
  "stripe webhook must not default unknown prices to team",
);
assert(
  webhook.includes('case "customer.subscription.deleted"') &&
    webhook.includes('plan: "free"'),
  "stripe webhook must downgrade plan on subscription.deleted",
);

const stripePlans = read("lib/billing/stripe-plans.ts");
assert(
  stripePlans.includes("return null") && stripePlans.includes("StripePlan"),
  "stripe-plans helper must return null for unknown prices",
);

const safeDest = read("lib/affiliate/safe-destination.ts");
assert(
  safeDest.includes('startsWith("//")') && safeDest.includes("https:"),
  "safe-destination must reject protocol-relative URLs and allow only http(s)",
);

const redirect = read("app/api/redirect/route.ts");
assert(
  redirect.includes("resolveAffiliateDestination") &&
    redirect.includes("status = 'active'"),
  "redirect API must use safe destination helper and only active tools",
);
assert(
  !/NextResponse\.redirect\(\s*destination\s*,/.test(
    redirect.replace(/if\s*\(\s*!destination[\s\S]*?return[\s\S]*?\}/, ""),
  ) || redirect.includes("resolveAffiliateDestination"),
  "redirect API must not bounce unvalidated destinations",
);

const affiliate = read("app/api/affiliate/[slug]/route.ts");
assert(
  affiliate.includes("resolveAffiliateDestination") &&
    affiliate.includes("status") &&
    affiliate.includes("active"),
  "affiliate slug route must validate destinations and require active tools",
);
assert(
  !affiliate.includes("`https://${destination}`"),
  "affiliate slug route must not blindly prefix https:// onto unvalidated hosts",
);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll stripe/redirect security checks passed");

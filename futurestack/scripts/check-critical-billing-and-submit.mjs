#!/usr/bin/env node
/**
 * Regression checks for high-severity billing and catalog-submission bugs.
 * Run: node scripts/check-critical-billing-and-submit.mjs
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

const checkout = readFileSync(
  join(root, "app/api/paystack/checkout/route.ts"),
  "utf8",
);
const submitTool = readFileSync(
  join(root, "app/api/submit-tool/route.ts"),
  "utf8",
);
const pricing = readFileSync(join(root, "app/pricing/page.tsx"), "utf8");

// Pricing page display amounts (naira)
assert(
  /pro:\s*\{\s*monthly:\s*14400,\s*annual:\s*118800/.test(pricing),
  "pricing page shows Pro NGN annual as ₦118,800",
);

// Checkout must charge Pro annual as ₦118,800 in kobo (118800 * 100 = 11,880,000)
assert(
  /pro_annual:\s*118_800\s*\*\s*100/.test(checkout) ||
    /pro_annual:\s*11880000/.test(checkout),
  "Paystack Pro annual NGN amount is ₦118,800 in kobo (11880000)",
);
assert(
  !/pro_annual:\s*1188000\b/.test(checkout),
  "Paystack Pro annual must not undercharge at 1188000 kobo (₦11,880)",
);

// Public tool submission must not overwrite existing catalog rows
assert(
  /ON CONFLICT \(slug\) DO NOTHING/.test(submitTool),
  "submit-tool uses ON CONFLICT DO NOTHING",
);
assert(
  !/ON CONFLICT \(slug\) DO UPDATE/.test(submitTool),
  "submit-tool must not ON CONFLICT DO UPDATE existing tools",
);
assert(
  /status:\s*409/.test(submitTool) || /\{ status: 409 \}/.test(submitTool),
  "submit-tool returns 409 when slug already exists",
);

if (failed) {
  console.error("\nCritical billing/submit regression checks failed.");
  process.exit(1);
}

console.log("\nAll critical billing/submit regression checks passed.");

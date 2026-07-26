#!/usr/bin/env node
/**
 * Regression checks for unauthenticated write / billing-IDOR bugs.
 * Run: node scripts/check-critical-unauth-writes.mjs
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

const portal = readFileSync(
  join(root, "app/api/stripe/portal/route.ts"),
  "utf8",
);
const webhook = readFileSync(
  join(root, "app/api/stripe/webhook/route.ts"),
  "utf8",
);
const publishTools = readFileSync(
  join(root, "app/api/contentful/publish/tools/route.ts"),
  "utf8",
);
const publishNews = readFileSync(
  join(root, "app/api/contentful/publish/news/route.ts"),
  "utf8",
);
const generateImage = readFileSync(
  join(root, "app/api/generate-image/route.ts"),
  "utf8",
);
const generateLogos = readFileSync(
  join(root, "app/api/generate-logos/route.ts"),
  "utf8",
);
const generateArticles = readFileSync(
  join(root, "app/api/generate-articles/route.ts"),
  "utf8",
);

// Stripe portal must require auth and never trust client-supplied customer IDs
assert(
  /requireUser/.test(portal),
  "stripe/portal requires an authenticated user",
);
assert(
  !/const\s*\{\s*customerId\s*\}\s*=\s*await\s*req\.json/.test(portal) &&
    !/customerId\s*=\s*body/.test(portal),
  "stripe/portal must not accept client-supplied customerId",
);
assert(
  /stripe_customer_id/.test(portal),
  "stripe/portal resolves customer from owned profile data",
);
assert(
  /billingPortal\.sessions\.create/.test(portal),
  "stripe/portal still creates billing portal sessions",
);

// Webhook must persist stripe_customer_id for owner-scoped portal access
assert(
  /stripe_customer_id/.test(webhook),
  "stripe/webhook persists stripe_customer_id on checkout completion",
);

// Contentful publish routes must be admin-gated
assert(
  /requireAdmin/.test(publishTools),
  "contentful/publish/tools requires admin",
);
assert(
  /requireAdmin/.test(publishNews),
  "contentful/publish/news requires admin",
);

// Catalog-mutating / spend endpoints must be admin-gated
assert(
  /requireAdmin/.test(generateImage),
  "generate-image requires admin",
);
assert(
  /requireAdmin/.test(generateLogos),
  "generate-logos requires admin",
);
assert(
  /requireAdmin/.test(generateArticles) || /SYNC_SECRET/.test(generateArticles),
  "generate-articles requires admin or SYNC_SECRET",
);
assert(
  /hasSyncSecret|x-sync-secret/.test(generateArticles),
  "generate-articles allows cron via x-sync-secret",
);

if (failed) {
  console.error("\nCritical unauthenticated-write regression checks failed.");
  process.exit(1);
}

console.log("\nAll critical unauthenticated-write regression checks passed.");

#!/usr/bin/env node
/**
 * Regression guards for:
 * 1) Product Hunt sync must not resurrect/overwrite inactive/rejected tools
 * 2) Contentful publish webhook must not wipe article editorial flags
 * 3) Watchdog metrics must use live schema status/column names (no hourly sync storm)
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

const phSync = read("lib/ph-sync.ts");
assert(
  !/\.in\(\s*["']status["']\s*,\s*\[\s*["']active["']\s*,\s*["']pending_review["']/.test(
    phSync,
  ),
  "getExistingPHKeys must not exclude inactive/rejected tools from dedupe",
);
assert(
  /from\("tools"\)\.select\("website_url, slug"\)/.test(phSync) ||
    /from\("tools"\)\s*\n\s*\.select\("website_url, slug"\)/.test(phSync),
  "getExistingPHKeys must load slugs/urls across all tool statuses",
);
assert(
  /ignoreDuplicates:\s*true/.test(phSync),
  "upsertPHPost must insert-only (ignoreDuplicates) to avoid catalog overwrite",
);
assert(
  /Promise<PHUpsertMeta \| null>/.test(phSync),
  "upsertPHPost must return null when slug already exists",
);

const contentfulSync = read("app/api/contentful/sync/route.ts");
assert(
  /insertOnlyColumns/.test(contentfulSync) ||
    /insertOnly\.has\(c\)/.test(contentfulSync),
  "contentful sync upsert helper must support insert-only columns",
);
assert(
  /upsertWithFallback\(\s*"articles"\s*,\s*payloads\s*,\s*"slug"\s*,\s*\[[\s\S]*?is_featured[\s\S]*?is_premium[\s\S]*?is_breaking/.test(
    contentfulSync,
  ),
  "article publish upsert must preserve is_featured / is_premium / is_breaking",
);
assert(
  /is_featured:\s*Boolean\(featuredRaw\)/.test(contentfulSync),
  "tool publish upsert must map Contentful featured → is_featured",
);

const watchdog = read("inngest/functions/watchdog.ts");
assert(
  !/\.eq\(\s*["']status["']\s*,\s*["']PUBLISHED["']\s*\)/.test(watchdog),
  "watchdog must not filter articles with uppercase PUBLISHED",
);
assert(
  /\.eq\(\s*["']status["']\s*,\s*["']published["']\s*\)/.test(watchdog),
  "watchdog must count articles with status=published",
);
assert(
  /\.eq\(\s*["']status["']\s*,\s*["']active["']\s*\)/.test(watchdog),
  "watchdog must count active tools (status=active), not all rows",
);
assert(
  !/\.eq\(\s*["']featured["']\s*,\s*true\s*\)/.test(watchdog),
  "watchdog must not query non-existent tools.featured column",
);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}

console.log("\nAll critical PH/Contentful/watchdog safety checks passed");

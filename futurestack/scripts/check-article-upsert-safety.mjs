#!/usr/bin/env node
/**
 * Regression guards for automated article writers:
 * default slug writes must not overwrite existing Supabase articles.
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

const writer = read("lib/supabase-writer.ts");
assert(
  writer.includes("overwrite") && writer.includes("existing.featured"),
  "upsertArticle must gate overwrites and protect featured articles",
);
assert(
  writer.includes("skipping write for existing article slug"),
  "upsertArticle must skip existing slugs by default",
);
assert(
  !/export async function upsertArticle\([\s\S]*?\.upsert\(payload,\s*\{\s*onConflict:\s*"slug"\s*\}\)[\s\S]*?^}/m.test(
    writer.replace(/if \(existing\?\.slug\)[\s\S]*?return existing\.slug;\s*\}/, ""),
  ) || writer.includes("!input.overwrite"),
  "upsertArticle must not blindly upsert on slug conflict",
);

const gnews = read("inngest/functions/sync-gnews.ts");
assert(
  gnews.includes("if (inserted)") && gnews.includes("upsertArticle"),
  "GNews sync must only dual-write when Postgres inserted a new row",
);

const daily = read("inngest/functions/generate-daily-articles.ts");
assert(
  daily.includes("overwrite:") || daily.includes("overwrite :"),
  "daily generator may opt into overwrite for its own AI slugs",
);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}

console.log("\nAll article upsert safety checks passed");

#!/usr/bin/env node
/**
 * Regression guards for Contentful Management upsert:
 * PUT replaces the entire fields object — partial imports must merge with
 * existing entry fields so curated CMS data is not wiped.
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

// --- Source contract -------------------------------------------------------
const management = read("lib/contentful/management.ts");

assert(
  management.includes("mergeLocalizedEntryFields"),
  "management upsert must expose mergeLocalizedEntryFields",
);
assert(
  management.includes("compactEntryFieldsForUpdate"),
  "management upsert must compact empty defaults before update",
);
assert(
  management.includes("mergeLocalizedEntryFields(existing.fields"),
  "update path must merge patch onto existing.fields before PUT",
);
assert(
  /if\s*\(\s*existing\s*\)\s*\{[\s\S]*mergeLocalizedEntryFields/.test(management),
  "existing-entry branch must call merge helper",
);
const updateBranch = management.match(
  /if\s*\(\s*existing\s*\)\s*\{[\s\S]*?\n  \} else \{/,
)?.[0] ?? "";
assert(
  updateBranch.includes("mergedFields") &&
    !/fields:\s*localizedFields/.test(updateBranch),
  "update path must PUT mergedFields, not localizedFields alone",
);

// --- Behavioral unit checks (mirrors exported helpers) ---------------------
function compactEntryFieldsForUpdate(fields) {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => {
      if (value === undefined || value === null) return false;
      if (typeof value === "string" && value.trim() === "") return false;
      if (Array.isArray(value) && value.length === 0) return false;
      return true;
    }),
  );
}

function localizeFields(fields, locale = "en-US") {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, { [locale]: value }]),
  );
}

function mergeLocalizedEntryFields(existingFields, patchFields) {
  const merged = { ...existingFields };
  for (const [key, patchValue] of Object.entries(patchFields)) {
    const existingValue = existingFields[key];
    if (
      existingValue &&
      typeof existingValue === "object" &&
      !Array.isArray(existingValue) &&
      patchValue &&
      typeof patchValue === "object" &&
      !Array.isArray(patchValue)
    ) {
      merged[key] = { ...existingValue, ...patchValue };
      continue;
    }
    merged[key] = patchValue;
  }
  return merged;
}

const existing = {
  slug: { "en-US": "chatgpt" },
  name: { "en-US": "ChatGPT" },
  faqs: { "en-US": [{ q: "Pricing?", a: "Freemium" }] },
  galleryImages: { "en-US": ["https://cdn.example/hero.png"] },
  aiDeepAnalysis: { "en-US": "Long editorial analysis" },
  featured: { "en-US": true },
};

const partialImport = {
  slug: "chatgpt",
  name: "ChatGPT",
  description: "Updated tagline",
  // Normalizer defaults that previously wiped CMS fields on PUT:
  faqs: [],
  galleryImages: [],
  aiDeepAnalysis: undefined,
  longDescription: "",
  featured: false,
};

const patch = localizeFields(compactEntryFieldsForUpdate(partialImport));
const merged = mergeLocalizedEntryFields(existing, patch);

assert(
  Array.isArray(merged.faqs?.["en-US"]) && merged.faqs["en-US"].length === 1,
  "merge must preserve existing FAQs when import sends empty faqs[]",
);
assert(
  Array.isArray(merged.galleryImages?.["en-US"]) &&
    merged.galleryImages["en-US"].length === 1,
  "merge must preserve existing gallery when import sends empty galleryImages[]",
);
assert(
  merged.aiDeepAnalysis?.["en-US"] === "Long editorial analysis",
  "merge must preserve AI analysis when import omits the field",
);
assert(
  merged.description?.["en-US"] === "Updated tagline",
  "merge must apply non-empty description updates",
);
assert(
  merged.featured?.["en-US"] === false,
  "merge must still apply explicit boolean false updates",
);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}

console.log("\nAll Contentful upsert merge checks passed");

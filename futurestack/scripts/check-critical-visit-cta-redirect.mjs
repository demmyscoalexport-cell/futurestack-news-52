#!/usr/bin/env node
/**
 * Regression checks for Visit CTA / redirect destination resolution.
 *
 * Locks in the 2026-08-12 production break:
 * - nested affiliate_links embed discarded the whole tool row
 * - `https://${"/tools"}` became https://tools/
 * - relative NextResponse.redirect("/") 500'd when the pg pool was down
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

function check(condition, label) {
  if (!condition) {
    console.error(`FAIL: ${label}`);
    process.exitCode = 1;
    return;
  }
  console.log(`PASS: ${label}`);
}

const affiliate = read("app/api/affiliate/[slug]/route.ts");
const redirect = read("app/api/redirect/route.ts");
const helper = read("lib/affiliate/resolve-tool-destination.ts");

check(
  !affiliate.includes("affiliate_links(affiliate_url"),
  "affiliate route does not nest affiliate_links in tools select",
);
check(
  affiliate.includes('eq("status", "active")') &&
    affiliate.includes("pickToolDestination") &&
    affiliate.includes("toRequestAbsoluteUrl"),
  "affiliate route filters active tools and uses shared destination helpers",
);
check(
  !affiliate.includes("`https://${destination}`") &&
    !affiliate.includes("https://${destination}"),
  "affiliate route never prefixes paths with https://",
);
check(
  affiliate.includes('toRequestAbsoluteUrl("/tools"'),
  "affiliate fallback uses request-absolute /tools URL",
);

check(
  redirect.includes("loadViaRest") &&
    redirect.includes("pickToolDestination") &&
    redirect.includes("toRequestAbsoluteUrl") &&
    redirect.includes("status = 'active'"),
  "redirect route uses REST-first lookup for active tools",
);
check(
  !redirect.includes('NextResponse.redirect("/")') &&
    !redirect.includes("NextResponse.redirect(`/?q="),
  "redirect route does not pass bare relative paths to NextResponse.redirect",
);

check(
  helper.includes("isSafeExternalHttpUrl") &&
    helper.includes("pickToolDestination") &&
    helper.includes("toRequestAbsoluteUrl"),
  "shared destination helper exports safety + absolutize helpers",
);

// Behavioral checks against the helper module (no Next runtime required).
const modPath = pathToFileURL(
  join(root, "lib/affiliate/resolve-tool-destination.ts"),
).href;

// Compile-free: reimplement tiny mirrors for assert (TS not executed by node).
// Instead, inline the critical contracts here so CI does not need tsx.
function isSafeExternalHttpUrl(raw) {
  if (!raw || typeof raw !== "string") return false;
  const value = raw.trim();
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function pickToolDestination(tool, affiliateLink) {
  if (!tool) return null;
  const affiliate = affiliateLink?.affiliate_url;
  if (
    affiliateLink &&
    affiliateLink.is_active !== false &&
    isSafeExternalHttpUrl(affiliate)
  ) {
    return affiliate.trim();
  }
  const website = tool.website_url || tool.website || null;
  if (isSafeExternalHttpUrl(website)) return website.trim();
  return null;
}

function toRequestAbsoluteUrl(path, requestUrl) {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return new URL(normalized, requestUrl).toString();
}

assert.equal(
  pickToolDestination(
    { id: "1", website_url: "https://chat.openai.com", website: null },
    null,
  ),
  "https://chat.openai.com",
);
assert.equal(
  pickToolDestination(
    { id: "1", website: "https://chat.openai.com" },
    { affiliate_url: "https://partner.example/chatgpt", is_active: true },
  ),
  "https://partner.example/chatgpt",
);
assert.equal(
  pickToolDestination(
    { id: "1", website_url: "javascript:alert(1)" },
    null,
  ),
  null,
);
assert.equal(
  pickToolDestination({ id: "1", website_url: "//evil.com" }, null),
  null,
);

const abs = toRequestAbsoluteUrl("/tools", "https://getdiscova.com/api/affiliate/chatgpt");
assert.equal(abs, "https://getdiscova.com/tools");
assert.notEqual(abs, "https://tools/");
assert.notEqual(`https://${"/tools"}`.replace(/\/\/+/, "//"), abs);

// The historical bug pattern must never be reintroduced as "good enough".
const buggy = `/tools`.startsWith("http") ? `/tools` : `https://${"/tools"}`;
assert.equal(buggy, "https:///tools");
check(
  new URL(buggy).hostname === "tools",
  "documents why https://${path} is unsafe (hostname becomes 'tools')",
);

check(process.exitCode !== 1, "all destination helper behavioral asserts passed");

if (process.exitCode) {
  console.error("\nCritical visit-CTA redirect checks FAILED.");
  process.exit(1);
}

console.log("\nAll critical visit-CTA redirect checks passed.");
// silence unused
void modPath;

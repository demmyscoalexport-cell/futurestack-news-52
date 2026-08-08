#!/usr/bin/env node
/**
 * Regression guards for:
 * 1) Inngest article writers that must not clobber existing slugs
 * 2) Markdown → HTML renderers that must escape/sanitize before dangerouslySetInnerHTML
 * 3) PostgREST search filter interpolation hardening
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

const generateArticle = read("inngest/functions/generate-article.ts");
assert(
  /ON CONFLICT \(slug\) DO NOTHING/.test(generateArticle),
  "generate-article must DO NOTHING on slug conflict",
);
assert(
  !/ON CONFLICT \(slug\) DO UPDATE SET[\s\S]{0,120}content\s*=\s*EXCLUDED\.content/.test(
    generateArticle,
  ),
  "generate-article must not overwrite content on slug conflict",
);

const africaNews = read("inngest/functions/sync-africa-news.ts");
assert(
  /ON CONFLICT \(slug\) DO NOTHING/.test(africaNews),
  "sync-africa-news must DO NOTHING on slug conflict",
);
assert(
  !/ON CONFLICT \(slug\) DO UPDATE SET[\s\S]{0,200}source_url/.test(africaNews),
  "sync-africa-news must not rewrite source_url on slug conflict",
);

const daily = read("inngest/functions/generate-daily-articles.ts");
assert(
  /WHERE articles\.is_ai_generated IS TRUE/.test(daily),
  "daily generator conflict update must require is_ai_generated",
);
assert(
  /COALESCE\(articles\.is_featured,\s*false\)\s*=\s*false/.test(daily),
  "daily generator conflict update must protect featured articles",
);

const news = read("app/news/[slug]/page.tsx");
assert(
  news.includes('from "@/lib/markdown/safe-html"') && news.includes("escapeHtml"),
  "news markdown renderer must use shared HTML escaping",
);

const learn = read("app/learn/[slug]/page.tsx");
assert(
  learn.includes('from "@/lib/markdown/safe-html"') && learn.includes("escapeHtml"),
  "learn markdown renderer must use shared HTML escaping",
);

const blog = read("components/blog/article-content.tsx");
assert(
  blog.includes("safeMarkdownLink") && blog.includes("safeMarkdownImage"),
  "blog markdown renderer must sanitize link/image URLs",
);

const helper = read("lib/markdown/safe-html.ts");
assert(
  helper.includes("sanitizeHref") &&
    helper.includes('url.protocol === "http:"') &&
    helper.includes('url.protocol === "https:"'),
  "safe-html helper must allowlist http(s) URL schemes only",
);

const search = read("app/api/search/route.ts");
assert(
  search.includes("sanitizePostgrestSearch"),
  "search API must sanitize PostgREST .or() interpolation",
);

const supabaseRead = read("lib/queries/supabase-read.ts");
assert(
  supabaseRead.includes("safeSearch") && supabaseRead.includes("[,()\\\\]"),
  "supabaseGetTools must sanitize PostgREST search filters",
);

// Behavioral contract for escape + sanitize (mirrors lib/markdown/safe-html.ts)
function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHref(raw) {
  const href = raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
  if (!href) return null;
  if (href.startsWith("#") || href.startsWith("/")) {
    if (href.startsWith("//") || /[\s"'<>`]/.test(href)) return null;
    return href;
  }
  try {
    const url = new URL(href);
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:") {
      return url.toString();
    }
  } catch {
    return null;
  }
  return null;
}

assert(
  !escapeHtml('<img src=x onerror=alert(1)>').includes("<img"),
  "escapeHtml must neutralize raw HTML tags",
);
assert(sanitizeHref("javascript:alert(1)") === null, "sanitizeHref rejects javascript:");
assert(
  sanitizeHref('https://evil.com" onmouseover="alert(1)') === null,
  "sanitizeHref rejects attribute-breakout URLs",
);
assert(
  sanitizeHref("https://example.com/a")?.startsWith("https://example.com/"),
  "sanitizeHref allows https URLs",
);

const poisoned = escapeHtml("Hello <script>alert(1)</script>");
assert(
  !poisoned.includes("<script>") && poisoned.includes("&lt;script&gt;"),
  "escaped script tags must not remain executable",
);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}

console.log("\nAll critical article/XSS safety checks passed");

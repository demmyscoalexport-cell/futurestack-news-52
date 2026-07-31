/**
 * GET /api/redirect?tool=<slug>
 *
 * Affiliate redirect endpoint with click tracking.
 *
 * 1. Looks up an active tool by slug
 * 2. Records a click in affiliate_clicks (non-blocking)
 * 3. Redirects only to a validated http(s) affiliate/website URL
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { resolveAffiliateDestination } from "@/lib/affiliate/safe-destination";
import { requireAdmin } from "@/lib/supabase/admin-guard";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const toolSlug = searchParams.get("tool");
  const affId = searchParams.get("affid") ?? "discova";

  if (!toolSlug) {
    return NextResponse.redirect(new URL("/", req.url), { status: 302 });
  }

  let destination: string | null = null;
  let toolId: string | null = null;

  try {
    const { rows } = await db.query(
      `SELECT t.id, t.website_url, al.affiliate_url
       FROM tools t
       LEFT JOIN affiliate_links al ON al.tool_id = t.id AND al.is_active = true
       WHERE t.slug = $1 AND t.status = 'active'
       LIMIT 1`,
      [toolSlug],
    );

    if (rows[0]) {
      toolId = rows[0].id as string;
      const external = resolveAffiliateDestination(
        rows[0].affiliate_url as string | null,
        rows[0].website_url as string | null,
      );
      destination = external ? appendUtm(external, affId) : null;
    }
  } catch {
    destination = null;
  }

  // Fire-and-forget tracking only when we have a known tool
  if (toolId) {
    trackClick(toolId, toolSlug, req, affId).catch(() => null);
  }

  // Safe fallback: stay on-site (never bounce to an unvalidated external URL)
  if (!destination) {
    return NextResponse.redirect(
      new URL(`/?q=${encodeURIComponent(toolSlug)}`, req.url),
      {
        status: 302,
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      },
    );
  }

  return NextResponse.redirect(destination, {
    status: 302,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}

function appendUtm(url: string, source: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set("ref", "discova");
    u.searchParams.set("utm_source", "discova");
    u.searchParams.set("utm_medium", "directory");
    u.searchParams.set("utm_campaign", "tool-discovery");
    if (source !== "discova") u.searchParams.set("utm_content", source);
    return u.toString();
  } catch {
    return url;
  }
}

async function trackClick(
  toolId: string | null,
  toolSlug: string,
  req: NextRequest,
  affId: string,
): Promise<void> {
  try {
    const referrer = req.headers.get("referer") ?? null;
    const userAgent = req.headers.get("user-agent") ?? null;
    const country = req.headers.get("cf-ipcountry") ?? null;

    await db.query(
      `INSERT INTO affiliate_clicks (
         tool_id, referrer, user_agent, country, aff_id, clicked_at
       ) VALUES ($1, $2, $3, $4, $5, NOW())`,
      [toolId, referrer, userAgent?.slice(0, 500) ?? null, country, affId],
    );
  } catch {
    // Silently ignore — tracking should never break the redirect
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  if (searchParams.get("stats") !== "1") {
    return NextResponse.json({ error: "Use GET for redirects" }, { status: 400 });
  }

  try {
    const { rows } = await db.query(`
      SELECT
        t.name,
        t.slug,
        COUNT(ac.id)::int AS total_clicks,
        COUNT(DISTINCT ac.country) AS countries,
        MAX(ac.clicked_at) AS last_clicked
      FROM affiliate_clicks ac
      JOIN tools t ON t.id = ac.tool_id
      GROUP BY t.id, t.name, t.slug
      ORDER BY total_clicks DESC
      LIMIT 50
    `);

    return NextResponse.json({ success: true, data: rows });
  } catch (err) {
    return NextResponse.json(
      { error: String(err) },
      { status: 500 },
    );
  }
}

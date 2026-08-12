/**
 * GET /api/redirect?tool=<slug>
 *
 * Affiliate redirect endpoint with click tracking.
 *
 * 1. Looks up an active tool by slug (Supabase REST first, pg pool fallback)
 * 2. Records a click in affiliate_clicks (non-blocking)
 * 3. Redirects to a validated http(s) affiliate/website URL
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  pickToolDestination,
  toRequestAbsoluteUrl,
  type AffiliateLinkRow,
  type ToolDestinationRow,
} from "@/lib/affiliate/resolve-tool-destination";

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

async function loadViaRest(slug: string): Promise<{
  tool: ToolDestinationRow | null;
  affiliate: AffiliateLinkRow | null;
}> {
  const supabase = createAdminClient();
  const { data: tool, error } = await supabase
    .from("tools")
    .select("id, website, website_url, status")
    .eq("slug", slug)
    .eq("status", "active")
    .maybeSingle();

  if (error || !tool) return { tool: null, affiliate: null };

  let affiliate: AffiliateLinkRow | null = null;
  try {
    const { data: link } = await supabase
      .from("affiliate_links")
      .select("affiliate_url, is_active")
      .eq("tool_id", tool.id)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    affiliate = (link as AffiliateLinkRow | null) ?? null;
  } catch {
    affiliate = null;
  }

  return { tool: tool as ToolDestinationRow, affiliate };
}

async function loadViaPool(slug: string): Promise<{
  tool: ToolDestinationRow | null;
  affiliate: AffiliateLinkRow | null;
}> {
  const { rows } = await db.query(
    `SELECT t.id, t.website_url, t.website, al.affiliate_url
     FROM tools t
     LEFT JOIN affiliate_links al ON al.tool_id = t.id AND al.is_active = true
     WHERE t.slug = $1 AND t.status = 'active'
     LIMIT 1`,
    [slug],
  );

  if (!rows[0]) return { tool: null, affiliate: null };
  const row = rows[0];
  return {
    tool: {
      id: row.id as string,
      website_url: (row.website_url as string | null) ?? null,
      website: (row.website as string | null) ?? null,
    },
    affiliate: row.affiliate_url
      ? { affiliate_url: row.affiliate_url as string, is_active: true }
      : null,
  };
}

async function trackClick(
  toolId: string | null,
  toolSlug: string,
  req: NextRequest,
  affId: string,
): Promise<void> {
  if (!toolId) return;
  try {
    const referrer = req.headers.get("referer") ?? null;
    const userAgent = req.headers.get("user-agent") ?? null;
    const country = req.headers.get("cf-ipcountry") ?? null;

    // Prefer REST tracking when the pool is down (production restMode).
    try {
      const supabase = createAdminClient();
      await supabase.from("affiliate_clicks").insert({
        tool_id: toolId,
        referrer,
        country,
        user_agent: userAgent?.slice(0, 500) ?? null,
        aff_id: affId,
      });
      return;
    } catch {
      // fall through to pool
    }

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

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const toolSlug = searchParams.get("tool");
  const affId = searchParams.get("affid") ?? "discova";

  if (!toolSlug) {
    return NextResponse.redirect(toRequestAbsoluteUrl("/", req.url), {
      status: 302,
    });
  }

  let destination: string | null = null;
  let toolId: string | null = null;

  try {
    const { tool, affiliate } = await loadViaRest(toolSlug);
    if (tool) {
      toolId = tool.id;
      const external = pickToolDestination(tool, affiliate);
      destination = external ? appendUtm(external, affId) : null;
    }
  } catch {
    destination = null;
  }

  if (!destination) {
    try {
      const { tool, affiliate } = await loadViaPool(toolSlug);
      if (tool) {
        toolId = tool.id;
        const external = pickToolDestination(tool, affiliate);
        destination = external ? appendUtm(external, affId) : null;
      }
    } catch {
      destination = null;
    }
  }

  if (toolId) {
    trackClick(toolId, toolSlug, req, affId).catch(() => null);
  }

  if (!destination) {
    return NextResponse.redirect(
      toRequestAbsoluteUrl(`/?q=${encodeURIComponent(toolSlug)}`, req.url),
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

export async function POST(req: NextRequest) {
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
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

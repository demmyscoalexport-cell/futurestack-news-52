import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { db } from "@/lib/db";
import {
  pickToolDestination,
  toRequestAbsoluteUrl,
  type AffiliateLinkRow,
  type ToolDestinationRow,
} from "@/lib/affiliate/resolve-tool-destination";

export const runtime = "nodejs";

async function loadToolViaRest(slug: string): Promise<{
  tool: ToolDestinationRow | null;
  affiliate: AffiliateLinkRow | null;
}> {
  const supabase = createAdminClient();

  // Do NOT nest affiliate_links in this select. In production the embed can
  // fail (missing table / relationship), which previously discarded the entire
  // tool row and sent every Visit CTA to https://tools/.
  const { data: tool, error: toolError } = await supabase
    .from("tools")
    .select("id, website, website_url, status")
    .eq("slug", slug)
    .eq("status", "active")
    .maybeSingle();

  if (toolError || !tool) {
    return { tool: null, affiliate: null };
  }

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

async function loadToolViaPool(slug: string): Promise<{
  tool: ToolDestinationRow | null;
  affiliate: AffiliateLinkRow | null;
}> {
  const result = await db.query(
    `SELECT t.id, t.website_url, t.website, al.affiliate_url
     FROM tools t
     LEFT JOIN affiliate_links al ON al.tool_id = t.id AND al.is_active = true
     WHERE t.slug = $1 AND t.status = 'active'
     LIMIT 1`,
    [slug],
  );

  if (!result.rows[0]) return { tool: null, affiliate: null };

  const row = result.rows[0];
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

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;

  let destination: string | null = null;
  let toolId: string | null = null;

  try {
    const { tool, affiliate } = await loadToolViaRest(slug);
    if (tool) {
      toolId = tool.id;
      destination = pickToolDestination(tool, affiliate);
    }
  } catch {
    // Supabase unavailable — fall through to local DB
  }

  if (!destination) {
    try {
      const { tool, affiliate } = await loadToolViaPool(slug);
      if (tool) {
        toolId = tool.id;
        destination = pickToolDestination(tool, affiliate);
      }
    } catch {
      // local DB also failed
    }
  }

  if (toolId) {
    const referrer = req.headers.get("referer") || null;
    const userAgent = req.headers.get("user-agent") || null;
    const forwarded = req.headers.get("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0].trim() : null;
    const ipHash = ip ? Buffer.from(ip).toString("base64").slice(0, 16) : null;
    const country =
      req.headers.get("cf-ipcountry") || req.headers.get("x-vercel-ip-country") || null;

    try {
      const supabase = createAdminClient();
      await supabase.from("affiliate_clicks").insert({
        tool_id: toolId,
        referrer,
        country,
        user_agent: userAgent?.slice(0, 255),
        ip_hash: ipHash,
      });
    } catch {
      // tracking failure is non-fatal
    }
  }

  if (!destination) {
    return NextResponse.redirect(toRequestAbsoluteUrl("/tools", req.url), {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.redirect(destination, {
    status: 302,
    headers: { "Cache-Control": "no-store" },
  });
}

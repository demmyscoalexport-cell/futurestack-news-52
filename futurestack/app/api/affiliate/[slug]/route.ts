import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { db } from "@/lib/db";
import { resolveAffiliateDestination } from "@/lib/affiliate/safe-destination";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;

  let destination: string | null = null;
  let toolId: string | null = null;

  try {
    const supabase = createAdminClient();
    const { data: tool } = await supabase
      .from("tools")
      .select("id, website, website_url, status, affiliate_links(affiliate_url, is_active)")
      .eq("slug", slug)
      .eq("status", "active")
      .maybeSingle();

    if (tool) {
      toolId = tool.id as string;
      const links = tool.affiliate_links as
        | { affiliate_url: string; is_active: boolean }[]
        | null;
      const activeLink = links?.find((l) => l.is_active);
      const website =
        (tool as { website_url?: string | null }).website_url ||
        (tool as { website?: string | null }).website ||
        null;
      destination = resolveAffiliateDestination(activeLink?.affiliate_url, website);
    }
  } catch {
    // Supabase unavailable — fall through to local DB
  }

  if (!destination) {
    try {
      const result = await db.query(
        `SELECT id, website_url, website FROM tools WHERE slug = $1 AND status = 'active' LIMIT 1`,
        [slug],
      );
      if (result.rows.length > 0) {
        const row = result.rows[0];
        toolId = row.id;
        destination = resolveAffiliateDestination(null, row.website_url || row.website || null);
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
    return NextResponse.redirect(new URL("/tools", req.url), {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.redirect(destination, {
    status: 302,
    headers: { "Cache-Control": "no-store" },
  });
}

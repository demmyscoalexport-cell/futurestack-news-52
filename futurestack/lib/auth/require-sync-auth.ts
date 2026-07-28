import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/admin-guard";
import { config } from "@/lib/config";

/**
 * Authorize privileged sync / pipeline trigger routes.
 *
 * Accepts either:
 *   - `x-sync-secret: <SYNC_SECRET>` (cron / external callers)
 *   - an authenticated admin session
 *
 * Fail-closed in production when SYNC_SECRET is unset. Development may
 * proceed without a secret so local pipelines keep working.
 */
export async function requireSyncAuth(
  req: Request,
): Promise<{ ok: true } | { error: NextResponse }> {
  const secret = process.env.SYNC_SECRET?.trim();
  const provided =
    req.headers.get("x-sync-secret")?.trim() ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();

  if (secret && provided && provided === secret) {
    return { ok: true };
  }

  const admin = await requireAdmin();
  if (!("error" in admin)) {
    return { ok: true };
  }

  if (!secret && config.app.isDev) {
    return { ok: true };
  }

  return {
    error: NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    ),
  };
}

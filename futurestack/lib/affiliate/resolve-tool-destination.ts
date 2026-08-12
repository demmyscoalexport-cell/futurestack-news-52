/**
 * Resolve an external visit URL for a tool slug.
 * Prefer an active affiliate link, then website_url / website.
 * Designed for REST-mode production where the pg pool is unavailable.
 */

export type ToolDestinationRow = {
  id: string;
  website?: string | null;
  website_url?: string | null;
};

export type AffiliateLinkRow = {
  affiliate_url: string | null;
  is_active?: boolean | null;
};

/** True for absolute http(s) destinations only (blocks javascript:, //evil, etc.). */
export function isSafeExternalHttpUrl(raw: string | null | undefined): boolean {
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

/**
 * Pick affiliate URL first, then website fields.
 * Returns null when nothing is a safe absolute http(s) URL.
 */
export function pickToolDestination(
  tool: ToolDestinationRow | null | undefined,
  affiliateLink?: AffiliateLinkRow | null,
): string | null {
  if (!tool) return null;

  const affiliate = affiliateLink?.affiliate_url;
  if (
    affiliateLink &&
    affiliateLink.is_active !== false &&
    isSafeExternalHttpUrl(affiliate)
  ) {
    return affiliate!.trim();
  }

  const website = tool.website_url || tool.website || null;
  if (isSafeExternalHttpUrl(website)) return website!.trim();
  return null;
}

/**
 * Turn a same-origin path into an absolute URL using the incoming request.
 * Never prefix bare paths with `https://` (that turns `/tools` into `https://tools/`).
 */
export function toRequestAbsoluteUrl(path: string, requestUrl: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return new URL(normalized, requestUrl).toString();
}

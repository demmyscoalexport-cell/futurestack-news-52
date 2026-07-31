/**
 * Resolve a tool redirect destination safely.
 * Only http(s) absolute URLs are allowed for external hops.
 * Protocol-relative (//evil.com) and javascript:/data: URLs are rejected.
 */

const BLOCKED_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);

export function isSafeExternalDestination(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Reject protocol-relative and backslash-trick open redirects before URL parsing
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.startsWith("\\")) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (!parsed.hostname) return false;
  if (BLOCKED_HOSTS.has(parsed.hostname.toLowerCase())) return false;
  return true;
}

/** Prefer affiliate URL, then website; return null if neither is a safe http(s) URL. */
export function resolveAffiliateDestination(
  affiliateUrl: string | null | undefined,
  websiteUrl: string | null | undefined,
): string | null {
  if (isSafeExternalDestination(affiliateUrl)) return affiliateUrl!.trim();
  if (isSafeExternalDestination(websiteUrl)) return websiteUrl!.trim();
  return null;
}

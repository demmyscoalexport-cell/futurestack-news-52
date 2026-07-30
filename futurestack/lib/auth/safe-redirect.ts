/**
 * Returns a same-origin relative path suitable for post-auth redirects.
 * Rejects protocol-relative URLs, @-userinfo hosts, and absolute URLs.
 */
export function safeRedirectPath(
  candidate: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!candidate) return fallback;

  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/")) return fallback;
  // Protocol-relative ("//evil.com") or path-absolute with extra slash tricks
  if (trimmed.startsWith("//")) return fallback;
  // Block "https://getdiscova.com@evil.com" style open redirects
  if (trimmed.includes("@") || trimmed.includes("\\")) return fallback;
  // Disallow embedded scheme-like segments
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed.slice(1))) return fallback;

  return trimmed;
}

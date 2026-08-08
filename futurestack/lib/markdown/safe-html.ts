/**
 * Shared escaping helpers for markdown → HTML renderers that use
 * dangerouslySetInnerHTML. Prevents stored XSS from article bodies,
 * RSS/AI content, and attribute breakouts in markdown links/images.
 */

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function unescapeBasicEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Allow only http(s), mailto, #anchors, and root-relative paths. */
export function sanitizeHref(raw: string): string | null {
  const href = unescapeBasicEntities(raw).trim();
  if (!href) return null;

  if (href.startsWith("#") || href.startsWith("/")) {
    // Block protocol-relative and embedded quotes/control chars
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

/**
 * Build a safe anchor. `labelHtml` must already be HTML-escaped plain text
 * (callers typically escapeHtml the whole segment before markdown replaces).
 */
export function safeMarkdownLink(labelHtml: string, href: string, className: string): string {
  const safeHref = sanitizeHref(href);
  if (!safeHref) return labelHtml;
  return `<a href="${escapeHtml(safeHref)}" class="${className}" target="_blank" rel="noopener noreferrer">${labelHtml}</a>`;
}

/**
 * Build a safe image tag. `altHtml` must already be HTML-escaped plain text.
 */
export function safeMarkdownImage(altHtml: string, src: string, className: string): string {
  const safeSrc = sanitizeHref(src);
  if (!safeSrc || safeSrc.startsWith("#") || safeSrc.startsWith("mailto:")) {
    return altHtml;
  }
  return `<img src="${escapeHtml(safeSrc)}" alt="${altHtml}" class="${className}" loading="lazy" />`;
}

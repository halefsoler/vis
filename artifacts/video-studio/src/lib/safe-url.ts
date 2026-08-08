/**
 * Returns the URL when it is a well-formed absolute http(s) URL, otherwise null.
 * Defensive guard against stored `javascript:`/`data:` URLs being rendered as
 * clickable hrefs in the player or editor preview.
 */
export function safeHttpUrl(value: string | undefined | null): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  return url.protocol === "https:" || url.protocol === "http:" ? value : null;
}

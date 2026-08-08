/**
 * Returns true when the given string is a well-formed absolute URL with a
 * safe scheme (http/https). Used to reject stored-XSS vectors such as
 * `javascript:` or `data:` URLs in interaction configs.
 */
export function isSafeHttpUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === "https:" || url.protocol === "http:";
}

/**
 * Validates an interaction config for creation/update. An absent or empty
 * `url` is allowed (button stays disabled in the UI until configured);
 * a non-empty `url` must be a safe absolute http(s) URL.
 * Returns an error message or null when valid.
 */
export function validateInteractionConfig(
  config: { url?: string } | undefined,
): string | null {
  if (config?.url && !isSafeHttpUrl(config.url)) {
    return "config.url must be a valid http(s) URL";
  }
  return null;
}

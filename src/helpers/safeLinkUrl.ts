const ALLOWED_PROTOCOLS = ['http:', 'https:'];
const MAX_URL_LENGTH = 2048;

/**
 * Returns `url` only if it is an absolute http(s) URL; otherwise `undefined`.
 * Use for any `href` built from API or user data: React 18 does not block
 * `javascript:` URLs, so an unchecked href can execute script on click.
 */
export function safeLinkUrl(url: string | undefined): string | undefined {
  if (!url || typeof url !== 'string' || url.length > MAX_URL_LENGTH) {
    return undefined;
  }

  try {
    const { protocol } = new URL(url);

    return ALLOWED_PROTOCOLS.includes(protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}

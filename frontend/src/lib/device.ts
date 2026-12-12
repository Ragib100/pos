/**
 * The register's device code (D-033) on a terminal. It is a secret like a session token, so the
 * browser never keeps it where page scripts can read it: /terminal-device stores it in an
 * httpOnly cookie, and the Next.js proxy (src/proxy.ts) adds it as `X-Device-Id` to API calls
 * that do not carry one (PAGES.md PG-03).
 */
export const DEVICE_COOKIE = "pos_device";
export const DEVICE_ROUTE = "/terminal-device";

/** Ten years: a terminal stays registered until someone removes it or the code is rotated. */
export const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365 * 10;

/**
 * Pass this as `X-Device-Id` in typed calls that use the stored device: the proxy replaces an
 * empty value with the code from the cookie. (The schema marks the header as required.)
 */
export const STORED_DEVICE = "";

export function normalizeDeviceCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.trim();
  return code.length >= 6 && code.length <= 200 && /^[\x21-\x7e]+$/.test(code) ? code : null;
}

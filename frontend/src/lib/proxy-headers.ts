/**
 * Headers the Next.js proxy sends to Django (D-056).
 * - X-Proxy-Secret proves the request came through this proxy. set() replaces any value the
 *   browser sent, so a browser cannot supply its own.
 * - X-Forwarded-For carries the browser's IP for throttling, auth_sessions.ip_address and audit
 *   logs. On Vercel the platform sets x-real-ip / x-forwarded-for to the real client IP; we forward
 *   exactly one address and drop any chain the client may have added.
 * - X-Device-Id carries the terminal's device code (D-033) from the httpOnly device cookie when
 *   the request has none (or an empty one). A code typed on the setup page (PG-03) is sent as is.
 */
export function clientIp(headers: Headers): string | null {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || null;
}

export function backendRequestHeaders(
  incoming: Headers,
  proxySecret: string,
  storedDeviceCode?: string | null,
): Headers {
  const headers = new Headers(incoming);
  headers.set("X-Proxy-Secret", proxySecret);
  if (!incoming.get("x-device-id")?.trim()) {
    if (storedDeviceCode) headers.set("X-Device-Id", storedDeviceCode);
    else headers.delete("X-Device-Id");
  }
  const ip = clientIp(incoming);
  if (ip) headers.set("X-Forwarded-For", ip);
  else headers.delete("X-Forwarded-For");
  return headers;
}

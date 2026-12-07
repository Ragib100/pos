import { NextResponse, type NextRequest } from "next/server";

// Forwards /api/* to Django (D-056). Both values are server-only and read at request time:
// set them in .env.local or Vercel (see .env.example), never with a NEXT_PUBLIC_ prefix.
//   BACKEND_URL   the Django origin, for example http://localhost:8000
//   PROXY_SECRET  sent as X-Proxy-Secret so Django knows the request came through this proxy
export function proxy(request: NextRequest) {
  const backendUrl = process.env.BACKEND_URL?.trim();
  const proxySecret = process.env.PROXY_SECRET?.trim();
  if (!backendUrl || !proxySecret) {
    console.error("Proxy misconfigured: BACKEND_URL and PROXY_SECRET must both be set.");
    return NextResponse.json(
      { error: { code: "PROXY_MISCONFIGURED", message: "The API proxy is not configured.", details: {} } },
      { status: 500 },
    );
  }

  const { pathname, search } = request.nextUrl;
  const target = new URL(pathname + search, backendUrl);

  const headers = new Headers(request.headers);
  // set() replaces any value the client sent, so a browser cannot supply its own secret.
  headers.set("X-Proxy-Secret", proxySecret);

  return NextResponse.rewrite(target, { request: { headers } });
}

export const config = {
  matcher: "/api/:path*",
};

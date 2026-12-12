import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import { DEVICE_COOKIE, DEVICE_COOKIE_MAX_AGE, normalizeDeviceCode } from "@/lib/device";

/**
 * Stores and removes this terminal's device code (PG-03, D-033) as an httpOnly cookie, so page
 * scripts can never read it. The proxy sends it to Django as X-Device-Id.
 *   GET     {registered: boolean}
 *   POST    {code}  store the code (the page has already confirmed it with auth.device_check)
 *   DELETE  remove it
 */

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === request.nextUrl.origin;
}

function forbidden() {
  return NextResponse.json(
    { error: { code: "PERMISSION_DENIED", message: "Cross-site request refused.", details: {} } },
    { status: 403 },
  );
}

export async function GET() {
  const registered = Boolean((await cookies()).get(DEVICE_COOKIE)?.value);
  return NextResponse.json({ registered }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return forbidden();
  const body: unknown = await request.json().catch(() => null);
  const code = normalizeDeviceCode((body as { code?: unknown } | null)?.code);
  if (!code) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Enter the device code.",
          details: { code: ["Enter the device code."] },
        },
      },
      { status: 400 },
    );
  }
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set(DEVICE_COOKIE, code, {
    httpOnly: true,
    sameSite: "strict",
    // Secure everywhere except plain-http development (Chrome accepts it on localhost too).
    secure: request.nextUrl.protocol === "https:" || request.nextUrl.hostname === "localhost",
    path: "/",
    maxAge: DEVICE_COOKIE_MAX_AGE,
  });
  return response;
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return forbidden();
  const response = new NextResponse(null, { status: 204 });
  response.cookies.delete(DEVICE_COOKIE);
  return response;
}

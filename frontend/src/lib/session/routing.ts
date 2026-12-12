import { can, type Me } from "./me";

/**
 * Where a session belongs (PAGES.md section 2, "Session and guards"). Pure functions, so the rules
 * are unit tested without a browser.
 */
export const LOGIN_PATH = "/login";
export const ACCOUNT_PATH = "/account";
export const SELECT_CONTEXT_PATH = "/select-context";
export const TERMS_PATH = "/terms";
export const PIN_PATH = "/pos/pin";
export const SETUP_DEVICE_PATH = "/pos/setup-device";

/** Landing page after sign-in: platform admins, terminal roles (sale.create), everyone else. */
export function landingPath(me: Me): string {
  if (me.user.is_platform_admin) return "/platform/shops";
  if (can(me, "sale.create")) return "/pos";
  return "/admin/dashboard";
}

/**
 * Where to sign in again. On the terminal (/pos/**) that is PIN sign-in on this device (PG-04),
 * which offers the password sign-in when the device is not set up; elsewhere it is /login, with
 * the page to come back to.
 */
export function loginPath(returnTo?: string): string {
  if (
    returnTo &&
    (returnTo === "/pos" || returnTo.startsWith("/pos/") || returnTo.startsWith("/pos?"))
  ) {
    return PIN_PATH;
  }
  if (!returnTo || returnTo === "/" || returnTo.startsWith(LOGIN_PATH)) return LOGIN_PATH;
  return `${LOGIN_PATH}?next=${encodeURIComponent(returnTo)}`;
}

/** Only same-site paths are accepted as a return address after sign-in. */
export function safeReturnPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\"))
    return null;
  return next;
}

const startsWith = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

/**
 * The page this session must go to instead of `pathname`, or null when it may stay.
 * Order matters: a forced password change comes before everything else (D-063), then the context
 * choice, then the terms (D-067).
 */
export function requiredRedirect(me: Me, pathname: string): string | null {
  if (me.user.must_change_password) {
    return startsWith(pathname, ACCOUNT_PATH) ? null : ACCOUNT_PATH;
  }
  if (me.user.is_platform_admin) {
    return startsWith(pathname, "/platform") || startsWith(pathname, ACCOUNT_PATH)
      ? null
      : "/platform/shops";
  }
  if (!me.context) {
    return startsWith(pathname, SELECT_CONTEXT_PATH) || startsWith(pathname, ACCOUNT_PATH)
      ? null
      : SELECT_CONTEXT_PATH;
  }
  if (!me.context.shop.terms_accepted) {
    return startsWith(pathname, TERMS_PATH) ? null : TERMS_PATH;
  }
  if (startsWith(pathname, "/platform")) return landingPath(me);
  return null;
}

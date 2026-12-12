import { isApiError } from "./errors";
import { ACCOUNT_PATH, loginPath, TERMS_PATH } from "@/lib/session/routing";

/**
 * What to do app-wide when any call fails with a session-level error (PAGES.md section 2):
 * - AUTH_SESSION_ENDED: go to sign-in and come back afterwards; a bill in progress stays in the
 *   browser's draft storage;
 * - AUTH_PASSWORD_CHANGE_REQUIRED: only the change-password form is allowed (D-063);
 * - TERMS_NOT_ACCEPTED: the terms page decides between "accept" (owners) and "waiting" (D-067).
 * Every other error is left to the screen that made the call.
 * Returns the path navigated to, or null.
 */
export function routeForGlobalError(error: unknown, currentPath: string): string | null {
  if (isApiError(error, "AUTH_SESSION_ENDED")) {
    return currentPath.startsWith("/login") ? null : loginPath(currentPath);
  }
  if (isApiError(error, "AUTH_PASSWORD_CHANGE_REQUIRED")) {
    return currentPath.startsWith(ACCOUNT_PATH) ? null : ACCOUNT_PATH;
  }
  if (isApiError(error, "TERMS_NOT_ACCEPTED")) {
    return currentPath.startsWith(TERMS_PATH) ? null : TERMS_PATH;
  }
  return null;
}

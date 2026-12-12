import createClient, { type Middleware } from "openapi-fetch";

import { defaultLocale, isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { readCookie } from "@/lib/cookies";

import { ApiError, toApiError } from "./errors";
import type { paths } from "@contracts/schema";

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Adds what every call needs (CONTRACTS.md section 1):
 * - Accept-Language from the chosen interface language;
 * - X-CSRFToken from the csrftoken cookie on unsafe methods (D-045).
 * The session cookie itself is httpOnly and sent by the browser; this code never sees it.
 */
export const conventionsMiddleware: Middleware = {
  onRequest({ request }) {
    const locale = readCookie(LOCALE_COOKIE);
    request.headers.set("Accept-Language", isLocale(locale) ? locale : defaultLocale);
    if (UNSAFE_METHODS.has(request.method.toUpperCase())) {
      const csrf = readCookie("csrftoken");
      if (csrf) request.headers.set("X-CSRFToken", csrf);
    }
    return request;
  },
};

/**
 * The typed API client. Paths and bodies are checked against the generated schema types
 * (`pnpm gen:api`). Calls go to this origin's /api, which src/proxy.ts forwards to Django.
 */
export const api = createClient<paths>({
  // Absolute URLs: Request() needs them outside a page (tests); in the browser it is this origin.
  baseUrl: typeof window === "undefined" ? "" : window.location.origin,
  credentials: "same-origin",
  // Look fetch up on each call so tests and instrumentation can replace it.
  fetch: (request) => globalThis.fetch(request),
});
api.use(conventionsMiddleware);

type FetchResult<T> = { data?: T; error?: unknown; response: Response };

/**
 * Turns an openapi-fetch result into its data, or throws an ApiError. Network failures become
 * NETWORK_ERROR. Use inside query and mutation functions:
 *   queryFn: () => call(api.GET("/api/v1/auth/me"))
 */
export async function call<T>(request: Promise<FetchResult<T>>): Promise<T> {
  let result: FetchResult<T>;
  try {
    result = await request;
  } catch (cause) {
    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message: cause instanceof Error ? cause.message : "Network error",
    });
  }
  const { data, error, response } = result;
  if (!response.ok) throw toApiError(response.status, error, response.headers);
  return data as T;
}

/**
 * The rows of a paged list (`{results, next}` or `{results, count, next}`, D-092):
 *   queryFn: () => call(api.GET("/api/v1/branches")).then(results)
 * Only the first page is read (up to 50 rows, or `limit`/`page_size`); screens that need more
 * page with `next`, like the audit log.
 */
export function results<T>(page: { results: T[] }): T[] {
  return page.results;
}

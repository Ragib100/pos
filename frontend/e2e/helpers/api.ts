import type { Page, Route } from "@playwright/test";

/** Answers one API path for this page with JSON (or an empty body for 204). */
export async function stub(
  page: Page,
  path: string,
  status: number,
  body?: unknown,
  method?: string,
) {
  await page.route(`**/api/v1/${path}`, (route: Route) => {
    if (method && route.request().method() !== method) return route.fallback();
    return route.fulfill({
      status,
      contentType: "application/json",
      body: body === undefined ? "" : JSON.stringify(body),
    });
  });
}

/** Records request bodies sent to a path and answers each with `body`. */
export async function capture(
  page: Page,
  path: string,
  status: number,
  body?: unknown,
  method = "POST",
) {
  const calls: unknown[] = [];
  await page.route(`**/api/v1/${path}`, (route) => {
    if (route.request().method() !== method) return route.fallback();
    calls.push(route.request().postDataJSON());
    return route.fulfill({
      status,
      contentType: "application/json",
      body: body === undefined ? "" : JSON.stringify(body),
    });
  });
  return calls;
}

export const envelope = (code: string, message = code, details = {}) => ({
  error: { code, message, details },
});

/** A paged list answer (D-092): the shape every paged list endpoint returns. */
export function paged<T>(rows: T[]) {
  return { results: rows, count: rows.length, next: null };
}

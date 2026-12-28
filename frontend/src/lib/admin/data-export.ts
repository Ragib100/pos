import { defaultLocale, isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { api, call } from "@/lib/api/client";
import { ApiError, toApiError } from "@/lib/api/errors";
import { readCookie } from "@/lib/cookies";
import type { components } from "@contracts/schema";

export type JobOut = components["schemas"]["JobOut"];

/** Exportable per-shop data categories (PG-75, API.md 4.16, NFR-07). Empty = everything. */
export const EXPORT_SCOPES = [
  "products",
  "customers",
  "suppliers",
  "sales",
  "returns",
  "stock",
  "shifts",
  "expenses",
] as const;

export type ExportScope = (typeof EXPORT_SCOPES)[number];

export type ExportScopeKey =
  | "scope_products"
  | "scope_customers"
  | "scope_suppliers"
  | "scope_sales"
  | "scope_returns"
  | "scope_stock"
  | "scope_shifts"
  | "scope_expenses";

export type JobStatusKey = "status_queued" | "status_running" | "status_done" | "status_failed";

export const exportJobKeys = {
  job: (jobId: string) => ["jobs", jobId] as const,
};

/** Maps an export scope to a strict `dataExport` translation key. */
export function exportScopeKey(scope: ExportScope): ExportScopeKey {
  switch (scope) {
    case "products":
      return "scope_products";
    case "customers":
      return "scope_customers";
    case "suppliers":
      return "scope_suppliers";
    case "sales":
      return "scope_sales";
    case "returns":
      return "scope_returns";
    case "stock":
      return "scope_stock";
    case "shifts":
      return "scope_shifts";
    case "expenses":
      return "scope_expenses";
  }
}

/** Maps a `JobOut.status` string to a strict `dataExport` translation key. */
export function jobStatusKey(status: string): JobStatusKey {
  switch (status) {
    case "running":
      return "status_running";
    case "done":
      return "status_done";
    case "failed":
      return "status_failed";
    default:
      return "status_queued";
  }
}

/** True while a background export job should continue polling every 2 seconds (PG-75). */
export function isJobRunning(status: string | undefined): boolean {
  return status === "queued" || status === "running";
}

/** Clamps job progress to a safe 0..100 integer for accessible progressbars. */
export function clampProgress(progress: number | null | undefined, status?: string): number {
  if (status === "done") return 100;
  if (typeof progress !== "number" || !Number.isFinite(progress)) return 0;
  return Math.max(0, Math.min(100, Math.round(progress)));
}

/** Builds the `shop.export` request body (empty array exports all shop data, API.md 4.16). */
export function toShopExportBody(selected: readonly ExportScope[]): { include: ExportScope[] } {
  const unique = EXPORT_SCOPES.filter((scope) => selected.includes(scope));
  return { include: unique.length === EXPORT_SCOPES.length ? [] : unique };
}

/**
 * Starts a per-shop data export (`POST /api/v1/shop/export`, 202 `{ job_id }`, API.md 4.16).
 * Uses the standard CSRF & Accept-Language headers until B2-14 publishes `shop.export` in
 * `contracts/schema.yml`.
 */
export async function startShopExport(
  selected: readonly ExportScope[],
): Promise<{ job_id: string }> {
  const locale = readCookie(LOCALE_COOKIE);
  const csrf = readCookie("csrftoken");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept-Language": isLocale(locale) ? locale : defaultLocale,
  };
  if (csrf) headers["X-CSRFToken"] = csrf;

  let response: Response;
  try {
    response = await globalThis.fetch("/api/v1/shop/export", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify(toShopExportBody(selected)),
    });
  } catch (cause) {
    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message: cause instanceof Error ? cause.message : "Network error",
    });
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    throw toApiError(response.status, body, response.headers);
  }
  const jobId =
    body && typeof body === "object" && "job_id" in body && typeof body.job_id === "string"
      ? body.job_id
      : null;
  if (!jobId) {
    throw toApiError(response.status, body, response.headers);
  }
  return { job_id: jobId };
}

/** Polls background export job status (`jobs.get`, D-035). */
export function fetchExportJob(jobId: string): Promise<JobOut> {
  return call(
    api.GET("/api/v1/jobs/{job_id}", {
      params: { path: { job_id: jobId } },
    }),
  );
}

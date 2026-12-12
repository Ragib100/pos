import createClient from "openapi-fetch";

import { conventionsMiddleware } from "./client";

/**
 * Operations that the frontend needs before the backend has published them in
 * `contracts/schema.yml`. Written by hand from `docs/API.md`, in the shape openapi-typescript
 * generates, so each one can move to the generated `paths` without touching its callers.
 *
 * Remove an entry as soon as `pnpm gen:api` brings it in (and import from `@contracts/schema`).
 * - `variants.lookup` (API.md 4.5): B1-02, handoff sent to Ragib for F1-02.
 * - `products.import` (API.md 4.5, D-035): B2-02 part 3. `products.import_template` and
 *   `products.export` are plain file downloads (links), so they need no types.
 */
export type PendingVariantLookupItem = {
  variant_id: string;
  product_id: string;
  name: string;
  name_bn: string | null;
  sku: string;
  /** For example `{ "size": "M", "color": "Red" }`; empty for a simple product. */
  option_values: Record<string, string>;
  /** The base unit. */
  unit: { id: string; code: string; allows_decimal: boolean };
  /** Pack units (unit conversions) with their price. */
  units: {
    unit_id: string;
    code: string;
    allows_decimal: boolean;
    factor_to_base: string;
    price: string;
  }[];
  /** Resolved price for the base unit: customer group, then branch, then default. */
  price: string;
  tax: { rate_percent: string; is_inclusive: boolean };
  is_weighted: boolean;
  track_batches: boolean;
  has_expiry: boolean;
  /** In the current branch, base units; null when the product does not track stock. */
  stock_on_hand: string | null;
  image_url: string | null;
  /** Barcode lookups only: the unit the scanned barcode stands for (null = base unit). */
  barcode_unit_id?: string | null;
  /** Weighing-scale barcode only (D-046): decoded quantity in the base unit. */
  scale_quantity?: string | null;
};

export type PendingImportError = { row: number; field: string; message: string };

/** `products.import` answer: `dry_run` checks the file; `apply` imports it in the request (D-035). */
export type PendingImportResult = {
  rows_total: number;
  rows_ok?: number;
  rows_created?: number;
  rows_updated?: number;
  errors: PendingImportError[];
};

export type PendingPaths = {
  "/api/v1/products/import": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    post: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody: {
        content: { "multipart/form-data": { file: string; mode: "dry_run" | "apply" } };
      };
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { "application/json": PendingImportResult };
        };
      };
    };
  };
  "/api/v1/variants/lookup": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: {
      parameters: {
        query?: {
          q?: string;
          barcode?: string;
          variant_id?: string;
          customer_id?: string;
          limit?: number;
        };
        header?: never;
        path?: never;
        cookie?: never;
      };
      requestBody?: never;
      responses: {
        200: {
          headers: { [name: string]: unknown };
          content: { "application/json": PendingVariantLookupItem[] };
        };
      };
    };
  };
};

/** Same conventions as `api`, typed with the pending operations only. */
export const pendingApi = createClient<PendingPaths>({
  baseUrl: typeof window === "undefined" ? "" : window.location.origin,
  credentials: "same-origin",
  fetch: (request) => globalThis.fetch(request),
});
pendingApi.use(conventionsMiddleware);

import { api, call } from "@/lib/api/client";
import { toAsciiDigits } from "@/lib/decimal";
import type { components } from "@contracts/schema";

/** One sellable variant as `variants.lookup` returns it (API.md 4.5). */
export type LookupItem = components["schemas"]["LookupOut"];

/** What the lookup hands to the screen that uses it (the cart in F1-05, pickers elsewhere). */
export type PickedVariant = {
  item: LookupItem;
  /** Unit to sell in: the barcode's pack unit, otherwise the base unit. */
  unitId: string;
  /** Known quantity, for a weighing-scale label (D-046). Otherwise the caller asks or uses 1. */
  quantity: string | null;
  /** How it was found, so the caller can add a scanned item straight away. */
  source: "barcode" | "search";
};

/** Search starts at this many characters (Bangla names are short, so 2, not 3). */
export const MIN_SEARCH_LENGTH = 2;
/** Pause after typing before searching (PG-40). */
export const SEARCH_DELAY_MS = 250;
export const SEARCH_LIMIT = 20;

/** Trims and turns Bangla digits into ASCII, so a code typed on a Bangla keyboard still matches. */
export function normalizeInput(text: string): string {
  return toAsciiDigits(text).trim();
}

/**
 * True when the text could be a barcode or SKU: one word with at least one digit. Scanners send
 * digits; SKUs are like "RICE-5KG". Names ("চাল", "miniket rice") are searched by name only.
 */
export function looksLikeCode(text: string): boolean {
  const value = normalizeInput(text);
  return value.length >= 3 && !/\s/.test(value) && /\d/.test(value);
}

export const lookupKeys = {
  all: ["variants", "lookup"] as const,
  search: (q: string, customerId?: string | null) =>
    [...lookupKeys.all, { q, customerId: customerId ?? null }] as const,
  barcode: (barcode: string, customerId?: string | null) =>
    [...lookupKeys.all, { barcode, customerId: customerId ?? null }] as const,
};

export function searchVariants(q: string, customerId?: string | null): Promise<LookupItem[]> {
  return call(
    api.GET("/api/v1/variants/lookup", {
      params: { query: { q, limit: SEARCH_LIMIT, customer_id: customerId ?? undefined } },
    }),
  );
}

export function lookupBarcode(barcode: string, customerId?: string | null): Promise<LookupItem[]> {
  return call(
    api.GET("/api/v1/variants/lookup", {
      params: { query: { barcode, customer_id: customerId ?? undefined } },
    }),
  );
}

export function pickFromBarcode(item: LookupItem): PickedVariant {
  return {
    item,
    unitId: item.barcode_unit_id ?? item.unit.id,
    quantity: item.scale_quantity ?? null,
    source: "barcode",
  };
}

export function pickFromSearch(item: LookupItem): PickedVariant {
  return { item, unitId: item.unit.id, quantity: null, source: "search" };
}

/** Results grouped by product, keeping the server's order. A group with more than one variant opens the variant picker. */
export type ProductGroup = { productId: string; variants: LookupItem[] };

export function groupByProduct(items: LookupItem[]): ProductGroup[] {
  const groups = new Map<string, ProductGroup>();
  for (const item of items) {
    const group = groups.get(item.product_id);
    if (group) group.variants.push(item);
    else groups.set(item.product_id, { productId: item.product_id, variants: [item] });
  }
  return [...groups.values()];
}

/** "M / Red" from option values; empty for a simple product. */
export function variantLabel(item: LookupItem): string {
  return Object.values(item.option_values ?? {})
    .filter(Boolean)
    .join(" / ");
}

export type VariantOptionDimension = { name: string; values: string[] };

/**
 * Extracts ordered option dimensions (e.g. `size: ["S", "M", "L"]`, `colour: ["Red", "Blue"]`)
 * from a product's variants so the counter variant picker can filter by size/colour or any
 * custom option keys without shop-type hardcoding (D-007, PG-40).
 */
export function extractVariantOptions(variants: readonly LookupItem[]): VariantOptionDimension[] {
  const map = new Map<string, Set<string>>();
  for (const variant of variants) {
    for (const [key, raw] of Object.entries(variant.option_values ?? {})) {
      const value = typeof raw === "string" ? raw.trim() : "";
      if (!value) continue;
      let set = map.get(key);
      if (!set) {
        set = new Set<string>();
        map.set(key, set);
      }
      set.add(value);
    }
  }
  return [...map.entries()]
    .map(([name, values]) => ({ name, values: [...values] }))
    .filter((dim) => dim.values.length > 0);
}

/** Filters variants by selected option values (e.g. `{ size: "M", colour: "Blue" }`). */
export function filterVariantsByOptions(
  variants: readonly LookupItem[],
  selected: Record<string, string>,
): LookupItem[] {
  const entries = Object.entries(selected).filter(([, value]) => Boolean(value));
  if (entries.length === 0) return [...variants];
  return variants.filter((variant) =>
    entries.every(([key, value]) => (variant.option_values?.[key] ?? "").trim() === value),
  );
}

/** Name in the interface language, falling back to the English name. */
export function displayName(item: LookupItem, locale: string): string {
  return locale === "bn" && item.name_bn ? item.name_bn : item.name;
}

/** The item whose SKU is exactly the typed code, when a search finds one (case does not matter). */
export function exactSkuMatch(items: LookupItem[], code: string): LookupItem | undefined {
  const wanted = normalizeInput(code).toLowerCase();
  return items.find((item) => item.sku.toLowerCase() === wanted);
}

/** Moves a highlight up or down a list, wrapping at both ends; -1 when the list is empty. */
export function moveHighlight(current: number, delta: 1 | -1, length: number): number {
  if (length === 0) return -1;
  if (current < 0) return delta === 1 ? 0 : length - 1;
  return (current + delta + length) % length;
}

export type StockState = "untracked" | "out" | "in";

export function stockState(item: LookupItem): StockState {
  if (item.stock_on_hand === null) return "untracked";
  return Number(item.stock_on_hand) > 0 ? "in" : "out";
}

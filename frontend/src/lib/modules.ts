import type { components } from "@contracts/schema";

export type Modules = components["schemas"]["Modules"];

/** The module switches in `enabled_modules` (PAGES.md section 18), in display order. */
export const MODULE_KEYS = [
  "batch_expiry",
  "variants",
  "weighted",
  "combos",
  "credit_sales",
  "loyalty",
] as const satisfies readonly (keyof Modules)[];

export type ModuleKey = (typeof MODULE_KEYS)[number];

/** Modules switched on in a modules object of unknown shape (presets store plain JSON). */
export function enabledModules(value: unknown): ModuleKey[] {
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  return MODULE_KEYS.filter((key) => record[key] === true);
}

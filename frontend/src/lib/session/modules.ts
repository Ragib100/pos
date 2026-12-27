/**
 * Shop-type module visibility helpers (D-007, PAGES.md section 18).
 *
 * Pages and counter components never branch on `shop.type`; every behaviour is driven solely
 * by the boolean flags in `context.shop.enabled_modules`.
 */
export type ModuleName =
  "variants" | "weighted" | "batch_expiry" | "combos" | "credit_sales" | "loyalty";

export type EnabledModulesMap = Record<string, unknown> | null | undefined;

/**
 * Reads a module flag from `enabled_modules`.
 * Returns `defaultWhenUnset` only when the key is omitted (e.g. partial test fixtures);
 * explicit `true` / `false` values from a shop preset always win.
 */
export function isModuleEnabled(
  enabledModules: EnabledModulesMap,
  name: ModuleName,
  defaultWhenUnset = false,
): boolean {
  if (!enabledModules || !(name in enabledModules)) return defaultWhenUnset;
  return enabledModules[name] === true;
}

export type CounterModules = {
  variants: boolean;
  weighted: boolean;
  batchExpiry: boolean;
  combos: boolean;
  creditSales: boolean;
  loyalty: boolean;
};

/**
 * Resolves all PG-40 counter module switches from `me.context.shop.enabled_modules`.
 * Item-driven modules (`variants`, `weighted`, `batch_expiry`, `combos`) default to `true` only
 * when omitted from a partial fixture, while explicit preset flags (`false` or `true`) always apply.
 * Payment modules (`credit_sales`, `loyalty`) are strictly opt-in (`=== true`).
 */
export function counterModules(enabledModules: EnabledModulesMap): CounterModules {
  return {
    variants: isModuleEnabled(enabledModules, "variants", true),
    weighted: isModuleEnabled(enabledModules, "weighted", true),
    batchExpiry: isModuleEnabled(enabledModules, "batch_expiry", true),
    combos: isModuleEnabled(enabledModules, "combos", true),
    creditSales: isModuleEnabled(enabledModules, "credit_sales", false),
    loyalty: isModuleEnabled(enabledModules, "loyalty", false),
  };
}

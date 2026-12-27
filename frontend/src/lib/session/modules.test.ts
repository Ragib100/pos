import { describe, expect, it } from "vitest";

import { counterModules, isModuleEnabled } from "./modules";

describe("enabled_modules helpers (D-007, PAGES.md section 18)", () => {
  it("respects explicit boolean preset flags without shop-type branching", () => {
    const generic = {
      variants: false,
      weighted: false,
      batch_expiry: false,
      combos: false,
      credit_sales: false,
      loyalty: false,
    };
    expect(counterModules(generic)).toEqual({
      variants: false,
      weighted: false,
      batchExpiry: false,
      combos: false,
      creditSales: false,
      loyalty: false,
    });

    const grocery = {
      variants: false,
      weighted: true,
      batch_expiry: false,
      combos: true,
      credit_sales: true,
      loyalty: false,
    };
    expect(counterModules(grocery)).toEqual({
      variants: false,
      weighted: true,
      batchExpiry: false,
      combos: true,
      creditSales: true,
      loyalty: false,
    });

    const pharmacy = {
      variants: false,
      weighted: false,
      batch_expiry: true,
      combos: false,
      credit_sales: false,
      loyalty: true,
    };
    expect(counterModules(pharmacy)).toEqual({
      variants: false,
      weighted: false,
      batchExpiry: true,
      combos: false,
      creditSales: false,
      loyalty: true,
    });

    const clothing = {
      variants: true,
      weighted: false,
      batch_expiry: false,
      combos: false,
      credit_sales: false,
      loyalty: true,
    };
    expect(counterModules(clothing)).toEqual({
      variants: true,
      weighted: false,
      batchExpiry: false,
      combos: false,
      creditSales: false,
      loyalty: true,
    });

    // A 5th custom preset works purely from module flags
    const customElectronics = {
      variants: true,
      weighted: false,
      batch_expiry: true,
      combos: true,
      credit_sales: true,
      loyalty: true,
    };
    expect(counterModules(customElectronics)).toEqual({
      variants: true,
      weighted: false,
      batchExpiry: true,
      combos: true,
      creditSales: true,
      loyalty: true,
    });
  });

  it("handles omitted flags cleanly for partial fixtures", () => {
    expect(isModuleEnabled({}, "variants", true)).toBe(true);
    expect(isModuleEnabled({}, "loyalty", false)).toBe(false);
    expect(isModuleEnabled({ variants: false }, "variants", true)).toBe(false);
    expect(isModuleEnabled(undefined, "weighted", false)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { makeLookupItem } from "@/test/fixtures";

import {
  displayName,
  exactSkuMatch,
  extractVariantOptions,
  filterVariantsByOptions,
  groupByProduct,
  looksLikeCode,
  moveHighlight,
  normalizeInput,
  pickFromBarcode,
  pickFromSearch,
  stockState,
  variantLabel,
} from "./lookup";

const shirt = (size: string, color: string) =>
  makeLookupItem({
    variant_id: `v-${size}-${color}`,
    product_id: "p-shirt",
    name: "Polo Shirt",
    name_bn: "",
    sku: `POLO-${size}-${color}`,
    option_values: { size, color },
  });

describe("normalizeInput and looksLikeCode", () => {
  it("turns Bangla digits into ASCII and trims", () => {
    expect(normalizeInput("  ৮৯০১২৩৪৫৬৭৮৯০ ")).toBe("8901234567890");
  });

  it("treats one word with a digit as a code, names as search text", () => {
    expect(looksLikeCode("8901234567890")).toBe(true);
    expect(looksLikeCode("৮৯০১২৩")).toBe(true);
    expect(looksLikeCode("RICE-1KG")).toBe(true);
    expect(looksLikeCode("চাল")).toBe(false);
    expect(looksLikeCode("miniket rice")).toBe(false);
    expect(looksLikeCode("rice 5kg")).toBe(false);
    expect(looksLikeCode("12")).toBe(false);
  });
});

describe("picks", () => {
  it("uses the barcode's pack unit and the scale weight", () => {
    const item = makeLookupItem({ barcode_unit_id: "u-sack", scale_quantity: null });
    expect(pickFromBarcode(item)).toEqual({
      item,
      unitId: "u-sack",
      quantity: null,
      source: "barcode",
    });

    const weighed = makeLookupItem({ is_weighted: true, scale_quantity: "0.750" });
    expect(pickFromBarcode(weighed)).toMatchObject({ unitId: "u-kg", quantity: "0.750" });
  });

  it("a search pick sells in the base unit with no quantity yet", () => {
    const item = makeLookupItem({ barcode_unit_id: "u-sack" });
    expect(pickFromSearch(item)).toEqual({
      item,
      unitId: "u-kg",
      quantity: null,
      source: "search",
    });
  });
});

describe("groupByProduct and labels", () => {
  it("groups variants of one product and keeps the server's order", () => {
    const rice = makeLookupItem();
    const groups = groupByProduct([shirt("M", "Red"), rice, shirt("L", "Blue")]);
    expect(groups.map((g) => [g.productId, g.variants.length])).toEqual([
      ["p-shirt", 2],
      ["p-rice", 1],
    ]);
  });

  it("labels variants from option values and names by language", () => {
    expect(variantLabel(shirt("M", "Red"))).toBe("M / Red");
    expect(variantLabel(makeLookupItem())).toBe("");
    expect(displayName(makeLookupItem(), "bn")).toBe("মিনিকেট চাল");
    expect(displayName(makeLookupItem(), "en")).toBe("Miniket Rice");
    expect(displayName(shirt("M", "Red"), "bn")).toBe("Polo Shirt");
  });

  it("finds an exact SKU regardless of case", () => {
    const items = [shirt("M", "Red"), makeLookupItem()];
    expect(exactSkuMatch(items, "rice-1kg")?.variant_id).toBe("v-rice");
    expect(exactSkuMatch(items, "RICE")).toBeUndefined();
  });

  it("extracts ordered option dimensions and filters variants by selected options", () => {
    const variants = [shirt("S", "Red"), shirt("M", "Red"), shirt("M", "Blue"), shirt("L", "Blue")];
    expect(extractVariantOptions(variants)).toEqual([
      { name: "size", values: ["S", "M", "L"] },
      { name: "color", values: ["Red", "Blue"] },
    ]);
    expect(filterVariantsByOptions(variants, { size: "M" }).map((v) => v.variant_id)).toEqual([
      "v-M-Red",
      "v-M-Blue",
    ]);
    expect(
      filterVariantsByOptions(variants, { size: "M", color: "Blue" }).map((v) => v.variant_id),
    ).toEqual(["v-M-Blue"]);
    expect(filterVariantsByOptions(variants, {}).length).toBe(4);
  });
});

describe("moveHighlight and stockState", () => {
  it("wraps around and starts from the right end", () => {
    expect(moveHighlight(-1, 1, 3)).toBe(0);
    expect(moveHighlight(-1, -1, 3)).toBe(2);
    expect(moveHighlight(2, 1, 3)).toBe(0);
    expect(moveHighlight(0, -1, 3)).toBe(2);
    expect(moveHighlight(0, 1, 0)).toBe(-1);
  });

  it("knows untracked, out and in stock", () => {
    expect(stockState(makeLookupItem({ stock_on_hand: null }))).toBe("untracked");
    expect(stockState(makeLookupItem({ stock_on_hand: "0.000" }))).toBe("out");
    expect(stockState(makeLookupItem({ stock_on_hand: "-2.000" }))).toBe("out");
    expect(stockState(makeLookupItem({ stock_on_hand: "0.250" }))).toBe("in");
  });
});

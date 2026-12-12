import { describe, expect, it } from "vitest";

import { makeProduct, makeVariant } from "@/test/catalog-fixtures";

import type { Category } from "./catalog-api";
import { buildCategoryTree, categoryAndDescendants } from "./category-tree";
import { canApply, isImportFile, sortedErrors } from "./import-logic";
import { branchVariantBody, rowFrom } from "./branch-tab";
import { imageProblem } from "./product-image";
import { priceRange, productQuery } from "./products-page";
import { parseOptions, taxTypeForcesZero } from "./setup-pages";

const cat = (id: string, parent: string | null, name: string, sort_order = 0): Category => ({
  id,
  parent_id: parent,
  name,
  name_bn: "",
  sort_order,
});

describe("category tree", () => {
  const flat = [
    cat("drinks", null, "Drinks", 2),
    cat("food", null, "Food", 1),
    cat("rice", "food", "Rice"),
    cat("aromatic", "rice", "Aromatic"),
    cat("oil", "food", "Oil"),
    cat("tea", "drinks", "Tea"),
  ];

  it("puts parents before children, siblings by order then name, with depth and path", () => {
    expect(buildCategoryTree(flat).map((c) => [c.id, c.depth])).toEqual([
      ["food", 0],
      ["oil", 1],
      ["rice", 1],
      ["aromatic", 2],
      ["drinks", 0],
      ["tea", 1],
    ]);
    expect(buildCategoryTree(flat).find((c) => c.id === "aromatic")?.path).toEqual([
      "Food",
      "Rice",
      "Aromatic",
    ]);
  });

  it("keeps orphans and loops visible at the top", () => {
    const rows = buildCategoryTree([cat("a", "b", "A"), cat("b", "a", "B"), cat("x", "gone", "X")]);
    expect(rows.map((c) => c.id).sort()).toEqual(["a", "b", "x"]);
    expect(rows.find((c) => c.id === "x")?.depth).toBe(0);
  });

  it("a category cannot move under itself or its children", () => {
    expect([...categoryAndDescendants(flat, "food")].sort()).toEqual([
      "aromatic",
      "food",
      "oil",
      "rice",
    ]);
    expect([...categoryAndDescendants(flat, "tea")]).toEqual(["tea"]);
  });
});

describe("setup helpers", () => {
  it("parses choices one per line", () => {
    expect(parseOptions(" Cotton\n\nSilk\nCotton \n")).toEqual(["Cotton", "Silk"]);
  });

  it("zero-rated and exempt rates force 0% VAT", () => {
    expect(taxTypeForcesZero("zero")).toBe(true);
    expect(taxTypeForcesZero("exempt")).toBe(true);
    expect(taxTypeForcesZero("standard")).toBe(false);
    expect(taxTypeForcesZero("reduced")).toBe(false);
  });
});

describe("product list helpers", () => {
  it("turns URL filters into list parameters", () => {
    expect(
      productQuery({
        q: " rice ",
        category_id: "c1",
        brand_id: "",
        product_type: "variable",
        status: "active",
        track_batches: "yes",
        has_expiry: "no",
      }),
    ).toEqual({
      q: "rice",
      category_id: "c1",
      brand_id: undefined,
      product_type: "variable",
      status: "active",
      track_batches: true,
      has_expiry: false,
    });
  });

  it("shows one price or the range of active variants", () => {
    expect(priceRange(makeProduct())).toEqual(["78.00", "78.00"]);
    const shirt = makeProduct({
      variants: [
        makeVariant({ id: "a", sale_price: "690.00" }),
        makeVariant({ id: "b", sale_price: "650.00" }),
        makeVariant({ id: "c", sale_price: "100.00", status: "inactive" }),
      ],
    });
    expect(priceRange(shirt)).toEqual(["650.00", "690.00"]);
    expect(priceRange(makeProduct({ variants: [] }))).toBeNull();
  });
});

describe("import helpers", () => {
  it("accepts csv and xlsx only", () => {
    expect(isImportFile("products.CSV")).toBe(true);
    expect(isImportFile("products.xlsx")).toBe(true);
    expect(isImportFile("products.xls")).toBe(false);
    expect(isImportFile("products.csv.exe")).toBe(false);
  });

  it("allows import only after a clean check with rows", () => {
    expect(canApply(null)).toBe(false);
    expect(canApply({ rows_total: 3, rows_ok: 3, errors: [] })).toBe(true);
    expect(canApply({ rows_total: 0, rows_ok: 0, errors: [] })).toBe(false);
    expect(
      canApply({ rows_total: 3, rows_ok: 2, errors: [{ row: 2, field: "sku", message: "x" }] }),
    ).toBe(false);
  });

  it("sorts errors by row and field", () => {
    const sorted = sortedErrors({
      rows_total: 9,
      errors: [
        { row: 7, field: "sku", message: "a" },
        { row: 2, field: "sale_price", message: "b" },
        { row: 2, field: "name", message: "c" },
      ],
    });
    expect(sorted.map((e) => `${e.row}:${e.field}`)).toEqual(["2:name", "2:sale_price", "7:sku"]);
  });
});

describe("product image checks", () => {
  it("takes PNG or JPEG up to 2 MB", () => {
    expect(imageProblem({ type: "image/png", size: 1000 })).toBeNull();
    expect(imageProblem({ type: "image/jpeg", size: 2 * 1024 * 1024 })).toBeNull();
    expect(imageProblem({ type: "image/jpeg", size: 2 * 1024 * 1024 + 1 })).toBe("size");
    expect(imageProblem({ type: "image/gif", size: 10 })).toBe("type");
    expect(imageProblem({ type: "", size: 10 })).toBe("type");
  });
});

describe("branch tab", () => {
  const ids = { branch_id: "b1", variant_id: "v1" };
  const all = { price: true, other: true };

  it("a variant with no branch row is sold at the default price with no minimum", () => {
    expect(rowFrom(undefined)).toEqual({ sale_price: null, min_stock: null, is_active: true });
  });

  it("sends only what changed", () => {
    const before = rowFrom(undefined);
    expect(branchVariantBody(ids, before, before, all)).toBeNull();
    expect(branchVariantBody(ids, before, { ...before, sale_price: "75.00" }, all)).toEqual({
      ...ids,
      sale_price: "75.00",
    });
    expect(
      branchVariantBody(ids, before, { ...before, min_stock: "10", is_active: false }, all),
    ).toEqual({
      ...ids,
      min_stock: "10",
      is_active: false,
    });
  });

  it("clearing the branch price sends null (back to the default)", () => {
    const before = { sale_price: "75.00", min_stock: "0.000", is_active: true };
    expect(branchVariantBody(ids, before, { ...before, sale_price: "" }, all)).toEqual({
      ...ids,
      sale_price: null,
    });
    expect(branchVariantBody(ids, before, { ...before, sale_price: "75" }, all)).toBeNull();
  });

  it("leaves out fields the user may not change", () => {
    const before = rowFrom(undefined);
    const after = { sale_price: "70.00", min_stock: "5", is_active: false };
    expect(branchVariantBody(ids, before, after, { price: false, other: true })).toEqual({
      ...ids,
      min_stock: "5",
      is_active: false,
    });
    expect(branchVariantBody(ids, before, after, { price: true, other: false })).toEqual({
      ...ids,
      sale_price: "70.00",
    });
  });
});

import { describe, expect, it } from "vitest";

import { isActivePath } from "@/components/shell/nav-config";

import { mergeQuery } from "./use-url-filters";

describe("mergeQuery", () => {
  it("sets, replaces and removes values", () => {
    expect(mergeQuery("q=rice&status=active", { q: "oil", status: "", page: null })).toBe("?q=oil");
    expect(mergeQuery("", { brand: "acme" })).toBe("?brand=acme");
    expect(mergeQuery("q=x", { q: null })).toBe("");
  });
});

describe("isActivePath", () => {
  it("matches the page and pages below it, not siblings with the same prefix", () => {
    expect(isActivePath("/admin/stock", "/admin/stock")).toBe(true);
    expect(isActivePath("/admin/stock/counts", "/admin/stock")).toBe(true);
    expect(isActivePath("/admin/stocktake", "/admin/stock")).toBe(false);
  });
});

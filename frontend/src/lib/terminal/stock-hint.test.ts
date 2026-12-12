import { describe, expect, it } from "vitest";

import { makeLookupItem } from "@/test/fixtures";

import {
  defaultBatch,
  hintBatches,
  stockWarning,
  toBaseQuantity,
  type StockLookup,
} from "./stock-hint";

const today = new Date(2026, 11, 13);
const lookup: StockLookup = {
  variant_id: "v1",
  quantity_on_hand: "130.000",
  batches: [
    { batch_id: "old", batch_no: "N-099", expiry_date: "2026-12-01", quantity: "10.000" },
    { batch_id: "empty", batch_no: "N-100", expiry_date: "2026-12-15", quantity: "0.000" },
    { batch_id: "soon", batch_no: "N-101", expiry_date: "2026-12-20", quantity: "20.000" },
    { batch_id: "later", batch_no: "N-102", expiry_date: "2027-06-01", quantity: "100.000" },
  ],
};

describe("batches", () => {
  it("adds days left and expiry state, keeping the server's order", () => {
    expect(hintBatches(lookup, today).map((b) => [b.batch_id, b.daysLeft, b.state])).toEqual([
      ["old", -12, "expired"],
      ["empty", 2, "soon"],
      ["soon", 7, "soon"],
      ["later", 170, "ok"],
    ]);
    expect(hintBatches(undefined)).toEqual([]);
  });

  it("suggests the first-expiring batch that is not expired and has stock", () => {
    expect(defaultBatch(hintBatches(lookup, today))?.batch_id).toBe("soon");
    const onlyExpired = { ...lookup, batches: [lookup.batches[0]] };
    expect(defaultBatch(hintBatches(onlyExpired, today))).toBeNull();
  });
});

describe("toBaseQuantity", () => {
  const item = makeLookupItem({
    units: [
      {
        unit_id: "u-sack",
        code: "sack",
        allows_decimal: false,
        factor_to_base: "25.000",
        price: "1900.00",
      },
    ],
  });
  it("multiplies pack units by their size; no quantity means 1", () => {
    expect(toBaseQuantity(item, "u-kg", "2.5")).toBe(2.5);
    expect(toBaseQuantity(item, "u-sack", "2")).toBe(50);
    expect(toBaseQuantity(item, "u-kg", null)).toBe(1);
  });
});

describe("stockWarning", () => {
  const item = makeLookupItem({ stock_on_hand: "5.000" });
  const ok = { quantity: "20.000", state: "ok" as const };

  it("says nothing for items that do not track stock", () => {
    expect(stockWarning(makeLookupItem({ stock_on_hand: null }), null, 100, null)).toBeNull();
  });

  it("warns when out of stock or short, using fresh stock when known", () => {
    expect(stockWarning(item, "0.000", 1, null)).toBe("out");
    expect(stockWarning(item, "-2.000", 1, null)).toBe("out");
    expect(stockWarning(item, "3.000", 4, null)).toBe("short");
    expect(stockWarning(item, "3.000", 3, null)).toBeNull();
    expect(stockWarning(item, undefined, 6, null)).toBe("short");
  });

  it("uses the chosen batch's quantity and flags an expired batch", () => {
    expect(stockWarning(item, "130.000", 25, ok)).toBe("short");
    expect(stockWarning(item, "130.000", 5, ok)).toBeNull();
    expect(stockWarning(item, "130.000", 1, { quantity: "10.000", state: "expired" })).toBe(
      "expired",
    );
    expect(stockWarning(item, "130.000", 1, { quantity: "0.000", state: "soon" })).toBe("out");
  });
});

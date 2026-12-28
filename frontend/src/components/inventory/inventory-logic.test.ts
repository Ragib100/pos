import { describe, expect, it } from "vitest";

import { makeLookupItem } from "@/test/fixtures";

import {
  adjustmentBody,
  adjustmentValid,
  validateAdjustment,
  type AdjustmentRow,
} from "./adjustment-logic";
import {
  expiringBatchQuery,
  parseWriteOffParams,
  pickWriteOffReasonId,
  writeOffHref,
} from "./expiring-logic";
import {
  countDifference,
  countProgress,
  daysUntil,
  expiryState,
  isLow,
  itemName,
} from "./inventory-api";
import { newOpeningRow, openingBody, unitOptions, validateOpeningRow } from "./opening-logic";
import { levelQuery } from "./stock-levels-page";

const ref = {
  id: "v1",
  sku: "RICE-1KG",
  name: "",
  product_id: "p1",
  product_name: "Miniket Rice",
  product_name_bn: "মিনিকেট চাল",
  unit_code: "kg",
};

describe("stock helpers", () => {
  it("names items in the interface language, adding the variant name", () => {
    expect(itemName(ref, "bn")).toBe("মিনিকেট চাল");
    expect(itemName({ ...ref, name: "M / Red", product_name: "Polo" }, "en")).toBe(
      "Polo · M / Red",
    );
    expect(itemName({ ...ref, product_name_bn: "" }, "bn")).toBe("Miniket Rice");
  });

  it("is low only with a minimum above zero", () => {
    expect(isLow({ quantity_on_hand: "5.000", min_stock: "5.000" })).toBe(true);
    expect(isLow({ quantity_on_hand: "5.001", min_stock: "5.000" })).toBe(false);
    expect(isLow({ quantity_on_hand: "0.000", min_stock: "0.000" })).toBe(false);
    expect(isLow({ quantity_on_hand: "-1.000", min_stock: null })).toBe(false);
  });

  it("counts days to expiry and labels them", () => {
    const today = new Date(2026, 11, 13);
    expect(daysUntil("2026-12-13", today)).toBe(0);
    expect(daysUntil("2027-01-12", today)).toBe(30);
    expect(daysUntil("2026-12-01", today)).toBe(-12);
    expect(daysUntil(null, today)).toBeNull();
    expect(expiryState(-1)).toBe("expired");
    expect(expiryState(0)).toBe("soon");
    expect(expiryState(30)).toBe("soon");
    expect(expiryState(31)).toBe("ok");
    expect(expiryState(10, 7)).toBe("ok");
    expect(expiryState(null)).toBeNull();
  });

  it("turns the tabs into list parameters", () => {
    const base = { view: "", branch_id: "", category_id: "", q: "", days: "" };
    expect(levelQuery(base)).toEqual({
      branch_id: undefined,
      category_id: undefined,
      q: undefined,
      low_stock: undefined,
      expiring_within_days: undefined,
    });
    expect(levelQuery({ ...base, view: "low", branch_id: "b1" })).toMatchObject({
      branch_id: "b1",
      low_stock: true,
    });
    expect(levelQuery({ ...base, view: "expiring" }).expiring_within_days).toBe(30);
    expect(levelQuery({ ...base, view: "expiring", days: "7" }).expiring_within_days).toBe(7);
    expect(levelQuery({ ...base, view: "expiring", days: "0" }).expiring_within_days).toBe(30);
  });

  it("works out count differences and progress", () => {
    expect(countDifference({ system_qty: "10.000", counted_qty: "8.500" })).toBe(-1.5);
    expect(countDifference({ system_qty: "10.000", counted_qty: null })).toBeNull();
    expect(
      countProgress([{ counted_qty: "1" }, { counted_qty: null }, { counted_qty: "0" }]),
    ).toEqual({
      counted: 2,
      total: 3,
    });
  });
});

const messages = {
  required: "required",
  positive: "positive",
  wholeNumber: "whole",
  batchRequired: "batch",
  expiryRequired: "expiry",
};
const medicine = makeLookupItem({
  variant_id: "v-napa",
  sku: "NAPA",
  unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
  units: [
    {
      unit_id: "u-box",
      code: "box",
      allows_decimal: false,
      factor_to_base: "100.000",
      price: "120.00",
    },
  ],
  track_batches: true,
  has_expiry: true,
});

describe("opening stock", () => {
  it("offers the base unit and pack units", () => {
    expect(unitOptions(medicine).map((u) => u.code)).toEqual(["pcs", "box"]);
  });

  it("checks quantity, cost, whole units, batch and expiry", () => {
    const row = newOpeningRow(medicine, "k1");
    expect(validateOpeningRow(row, messages)).toEqual({
      quantity: "required",
      unit_cost: "required",
      batch_no: "batch",
      expiry_date: "expiry",
    });
    expect(
      validateOpeningRow(
        { ...row, quantity: "1.5", unit_cost: "1.00", batch_no: "B1", expiry_date: "2027-01-01" },
        messages,
      ),
    ).toEqual({ quantity: "whole" });
    expect(
      validateOpeningRow(
        { ...row, quantity: "0", unit_cost: "0", batch_no: "B1", expiry_date: "2027-01-01" },
        messages,
      ),
    ).toEqual({
      quantity: "positive",
    });
    const rice = newOpeningRow(makeLookupItem(), "k2");
    expect(validateOpeningRow({ ...rice, quantity: "12.5", unit_cost: "70.00" }, messages)).toEqual(
      {},
    );
  });

  it("builds the request with the retry key, pack unit and batch", () => {
    const rows = [
      {
        ...newOpeningRow(medicine, "k1"),
        quantity: "2",
        unit_cost: "110.00",
        unit_id: "u-box",
        batch_no: " B1 ",
        expiry_date: "2027-01-01",
      },
      { ...newOpeningRow(makeLookupItem(), "k2"), quantity: "12.5", unit_cost: "70.00" },
    ];
    expect(openingBody(rows, "b1", "req-1")).toEqual({
      client_request_id: "req-1",
      branch_id: "b1",
      items: [
        {
          variant_id: "v-napa",
          quantity: "2",
          unit_cost: "110.00",
          unit_id: "u-box",
          batch_no: "B1",
          expiry_date: "2027-01-01",
        },
        { variant_id: "v-rice", quantity: "12.5", unit_cost: "70.00", unit_id: null },
      ],
    });
  });
});

describe("adjustments", () => {
  const adjustMessages = {
    required: "required",
    notZero: "zero",
    wholeNumber: "whole",
    batchRequired: "batch",
    noItems: "items",
  };
  const row = (patch: Partial<AdjustmentRow> = {}): AdjustmentRow => ({
    key: "k",
    item: makeLookupItem(),
    batch_id: "",
    quantity_delta: "-2",
    ...patch,
  });

  it("needs a reason, items, a non-zero change and a batch for batch items", () => {
    const found = validateAdjustment("", [], adjustMessages);
    expect(found).toEqual({ reason: "required", items: "items", rows: [] });
    expect(adjustmentValid(found)).toBe(false);
    expect(
      validateAdjustment(
        "r1",
        [
          row({ quantity_delta: "0" }),
          row({ item: medicine, quantity_delta: "-1.5" }),
          row({ quantity_delta: null }),
        ],
        adjustMessages,
      ).rows,
    ).toEqual([
      { quantity_delta: "zero" },
      { quantity_delta: "whole", batch_id: "batch" },
      { quantity_delta: "required" },
    ]);
    expect(adjustmentValid(validateAdjustment("r1", [row()], adjustMessages))).toBe(true);
  });

  it("sends signed changes with the batch when chosen", () => {
    expect(
      adjustmentBody("b1", "r1", "  broken bag ", [
        row(),
        row({ item: medicine, batch_id: "bt1", quantity_delta: "3" }),
      ]),
    ).toEqual({
      branch_id: "b1",
      reason_id: "r1",
      note: "broken bag",
      items: [
        { variant_id: "v-rice", batch_id: null, quantity_delta: "-2" },
        { variant_id: "v-napa", batch_id: "bt1", quantity_delta: "3" },
      ],
    });
  });
});

describe("expiring stock & write-off prefill (PG-32)", () => {
  it("maps PG-32 filters to stock.batches query", () => {
    expect(expiringBatchQuery({ days: "45", expired_only: "", branch_id: "b1" })).toEqual({
      branch_id: "b1",
      expired: undefined,
      expiring_within_days: 45,
    });
    expect(expiringBatchQuery({ days: "45", expired_only: "true", branch_id: "" })).toEqual({
      branch_id: undefined,
      expired: true,
      expiring_within_days: undefined,
    });
  });

  it("round-trips a batch write-off URL and picks the Expired reason", () => {
    const href = writeOffHref(
      {
        batch_id: "bt-exp",
        batch_no: "B-001",
        expiry_date: "2026-12-01",
        quantity: "12.000",
        days_to_expiry: -10,
        variant: {
          id: "v-napa",
          product_id: "p-napa",
          sku: "NAPA",
          name: "",
          product_name: "Napa 500",
          product_name_bn: "নাপা ৫০০",
          unit_code: "pcs",
        },
      },
      "b1",
    );
    const url = new URL(`http://localhost${href}`);
    expect(url.pathname).toBe("/admin/stock/adjustments");
    expect(parseWriteOffParams(url.searchParams)).toEqual({
      branchId: "b1",
      variantId: "v-napa",
      sku: "NAPA",
      name: "Napa 500",
      unitCode: "pcs",
      batchId: "bt-exp",
      batchNo: "B-001",
      quantity: "12.000",
    });

    expect(
      pickWriteOffReasonId([
        { id: "r1", name: "Shrinkage", name_bn: "" },
        { id: "r2", name: "Expired stock", name_bn: "মেয়াদোত্তীর্ণ" },
      ]),
    ).toBe("r2");
  });
});

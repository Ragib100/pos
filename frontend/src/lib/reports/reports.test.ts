import { describe, expect, it } from "vitest";

import {
  barPercent,
  defaultDateRange,
  defaultMonth,
  duesReportQuery,
  expiryReportQuery,
  expiryRowsTotals,
  formatHour,
  maxAmount,
  profitLossQuery,
  reportExportHref,
  salesBreakdownQuery,
  salesReportQuery,
  stockReportQuery,
  taxTypeKey,
  topProductsQuery,
  vatRegimeKey,
  vatReportQuery,
} from "./reports";

describe("report helpers (PG-33, PG-45, PG-46, PG-69..74)", () => {
  it("computes inclusive date ranges and default month in the shop timezone", () => {
    const now = new Date("2026-12-19T06:00:00Z"); // 2026-12-19 12:00 Asia/Dhaka
    expect(defaultDateRange("Asia/Dhaka", 7, now)).toEqual({
      date_from: "2026-12-13",
      date_to: "2026-12-19",
    });
    expect(defaultMonth("Asia/Dhaka", now)).toBe("2026-12");
  });

  it("maps sales and stock report URL filters cleanly", () => {
    const defaults = { date_from: "2026-12-13", date_to: "2026-12-19" };
    expect(
      salesReportQuery(
        {
          group_by: "month",
          date_from: "2026-12-01",
          date_to: "2026-12-19",
          branch_id: "b1",
          cashier_id: "u1",
          payment_method_id: "pm1",
        },
        defaults,
      ),
    ).toEqual({
      group_by: "month",
      date_from: "2026-12-01",
      date_to: "2026-12-19",
      branch_id: "b1",
      cashier_id: "u1",
      payment_method_id: "pm1",
    });

    expect(
      salesReportQuery(
        {
          group_by: "bad",
          date_from: "",
          date_to: "",
          branch_id: "",
          cashier_id: "",
          payment_method_id: "",
        },
        defaults,
      ),
    ).toEqual({
      group_by: "day",
      date_from: "2026-12-13",
      date_to: "2026-12-19",
      branch_id: undefined,
      cashier_id: undefined,
      payment_method_id: undefined,
    });

    expect(stockReportQuery({ branch_id: "b1", category_id: "", as_of: "2026-12-18" })).toEqual({
      branch_id: "b1",
      category_id: undefined,
      as_of: "2026-12-18",
    });
  });

  it("maps M12 report filters (PG-69..74) and builds export URLs", () => {
    const defaults = { date_from: "2026-12-01", date_to: "2026-12-28" };
    expect(
      salesBreakdownQuery(
        { by: "payment_method", date_from: "", date_to: "", branch_id: "b1" },
        defaults,
      ),
    ).toEqual({
      by: "payment_method",
      date_from: "2026-12-01",
      date_to: "2026-12-28",
      branch_id: "b1",
    });
    expect(
      salesBreakdownQuery({ by: "invalid", date_from: "", date_to: "", branch_id: "" }, defaults)
        .by,
    ).toBe("product");

    expect(
      topProductsQuery(
        { order: "worst", limit: "25", date_from: "", date_to: "", branch_id: "" },
        defaults,
      ),
    ).toEqual({
      order: "worst",
      limit: 25,
      date_from: "2026-12-01",
      date_to: "2026-12-28",
      branch_id: undefined,
    });
    expect(
      topProductsQuery(
        { order: "best", limit: "999", date_from: "", date_to: "", branch_id: "" },
        defaults,
      ).limit,
    ).toBe(10);

    expect(
      profitLossQuery({ date_from: "2026-12-01", date_to: "2026-12-20", branch_id: "" }, defaults),
    ).toEqual({
      date_from: "2026-12-01",
      date_to: "2026-12-20",
      branch_id: undefined,
    });

    expect(duesReportQuery({ type: "supplier", as_of: "" }, "2026-12-28", ["customer"])).toEqual({
      type: "customer",
      as_of: "2026-12-28",
    });
    expect(
      duesReportQuery({ type: "supplier", as_of: "2026-12-20" }, "2026-12-28", [
        "customer",
        "supplier",
      ]),
    ).toEqual({
      type: "supplier",
      as_of: "2026-12-20",
    });

    expect(
      vatReportQuery({ month: "2026-11", branch_id: "b1", register: "sales" }, "2026-12"),
    ).toEqual({
      month: "2026-11",
      branch_id: "b1",
      register: "sales",
    });
    expect(vatReportQuery({ month: "bad", branch_id: "", register: "other" }, "2026-12")).toEqual({
      month: "2026-12",
      branch_id: undefined,
      register: "summary",
    });

    expect(
      expiryReportQuery({ within_days: "60", include_expired: "true", branch_id: "b2" }),
    ).toEqual({
      within_days: 60,
      include_expired: true,
      branch_id: "b2",
    });

    expect(
      reportExportHref("vat", "xlsx", {
        month: "2026-12",
        register: "summary",
        branch_id: undefined,
      }),
    ).toBe("/api/v1/reports/vat/export?format=xlsx&month=2026-12&register=summary");
  });

  it("computes exact expiry totals and maps VAT regime/tax keys", () => {
    const totals = expiryRowsTotals([
      {
        branch_id: "b1",
        variant: { id: "v1", sku: "A", name: "A", product_name: "A", unit_code: "box" },
        batch_no: "B1",
        expiry_date: "2026-12-30",
        days_to_expiry: 2,
        quantity: "5.500",
        value: "120.25",
      },
      {
        branch_id: "b1",
        variant: { id: "v2", sku: "B", name: "B", product_name: "B", unit_code: "box" },
        batch_no: "B2",
        expiry_date: "2026-12-20",
        days_to_expiry: -8,
        quantity: "2.250",
        value: "79.75",
      },
    ]);
    expect(totals).toEqual({ quantity: "7.75", value: "200.00" });
    expect(
      expiryRowsTotals([
        {
          branch_id: "b1",
          variant: { id: "v1", sku: "A", name: "A", product_name: "A", unit_code: "box" },
          batch_no: "B1",
          expiry_date: "2026-12-30",
          days_to_expiry: 2,
          quantity: "1.000",
          value: null,
        },
      ]),
    ).toEqual({ quantity: "1", value: null });

    expect(vatRegimeKey("standard")).toBe("vatRegime_standard");
    expect(vatRegimeKey("turnover_tax")).toBe("vatRegime_turnover_tax");
    expect(taxTypeKey("zero_rated")).toBe("taxType_zero");
    expect(taxTypeKey("mrp")).toBe("taxType_mrp");
    expect(taxTypeKey("unknown")).toBe("taxType_other");
  });

  it("formats hours and scales chart bars safely", () => {
    expect(formatHour(9)).toBe("09:00");
    expect(formatHour(18)).toBe("18:00");
    expect(maxAmount(["100.00", "450.50", "200.00"])).toBe(450.5);
    expect(barPercent("225.25", 450.5)).toBe(50);
    expect(barPercent("100.00", 0)).toBe(0);
  });
});

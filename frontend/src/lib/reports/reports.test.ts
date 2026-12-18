import { describe, expect, it } from "vitest";

import {
  barPercent,
  defaultDateRange,
  formatHour,
  maxAmount,
  salesReportQuery,
  stockReportQuery,
} from "./reports";

describe("report helpers (PG-33, PG-45, PG-46)", () => {
  it("computes inclusive date ranges in the shop timezone", () => {
    const now = new Date("2026-12-19T06:00:00Z"); // 2026-12-19 12:00 Asia/Dhaka
    expect(defaultDateRange("Asia/Dhaka", 7, now)).toEqual({
      date_from: "2026-12-13",
      date_to: "2026-12-19",
    });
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

  it("formats hours and scales chart bars safely", () => {
    expect(formatHour(9)).toBe("09:00");
    expect(formatHour(18)).toBe("18:00");
    expect(maxAmount(["100.00", "450.50", "200.00"])).toBe(450.5);
    expect(barPercent("225.25", 450.5)).toBe(50);
    expect(barPercent("100.00", 0)).toBe(0);
  });
});

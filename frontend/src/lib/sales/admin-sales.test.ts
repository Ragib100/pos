import { describe, expect, it } from "vitest";

import type { SaleSummaryOut } from "@/lib/terminal/pos-cart";

import {
  adminSalesQuery,
  defaultRequiresReference,
  PAYMENT_METHOD_CODES,
  salesTotals,
} from "./admin-sales";

describe("adminSales helpers", () => {
  it("defaults requires_reference to true for card and MFS codes only (D-042)", () => {
    const requiring = PAYMENT_METHOD_CODES.filter((code) => defaultRequiresReference(code));
    expect(requiring).toEqual(["card", "bkash", "nagad", "rocket"]);
    expect(defaultRequiresReference("cash")).toBe(false);
    expect(defaultRequiresReference("credit")).toBe(false);
  });

  it("maps URL filter values to clean API query parameters", () => {
    expect(
      adminSalesQuery({
        q: "  MIR-01  ",
        status: "completed",
        branch_id: "b1",
        cashier_id: "u1",
        date_from: "2026-12-01",
        date_to: "2026-12-16",
      }),
    ).toEqual({
      q: "MIR-01",
      status: "completed",
      branch_id: "b1",
      cashier_id: "u1",
      date_from: "2026-12-01",
      date_to: "2026-12-16",
    });

    expect(
      adminSalesQuery({
        q: "   ",
        status: "invalid_status",
        branch_id: "",
        cashier_id: "",
        date_from: "",
        date_to: "",
      }),
    ).toEqual({
      q: undefined,
      status: undefined,
      branch_id: undefined,
      cashier_id: undefined,
      date_from: undefined,
      date_to: undefined,
    });
  });

  it("sums grand, paid and due totals with exact decimal arithmetic", () => {
    const rows: SaleSummaryOut[] = [
      {
        id: "s1",
        bill_no: "B-1",
        status: "completed",
        grand_total: "100.10",
        paid_total: "80.10",
        due_amount: "20.00",
        customer: null,
        cashier: { id: "u1", name: "Rahim" },
        sold_at: "2026-12-16T06:00:00Z",
      },
      {
        id: "s2",
        bill_no: "B-2",
        status: "completed",
        grand_total: "50.20",
        paid_total: "50.20",
        due_amount: "0.00",
        customer: null,
        cashier: { id: "u1", name: "Rahim" },
        sold_at: "2026-12-16T07:00:00Z",
      },
    ];
    expect(salesTotals(rows)).toEqual({
      count: 2,
      grandTotal: "150.30",
      paidTotal: "130.30",
      dueTotal: "20.00",
    });
  });
});

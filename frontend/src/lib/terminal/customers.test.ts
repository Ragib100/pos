import { describe, expect, it } from "vitest";

import {
  isCreditOverLimit,
  looksLikePhone,
  loyaltyPointsWorth,
  maxRedeemablePoints,
  toCustomerLookup,
  type CustomerOut,
} from "./customers";

describe("customer counter helpers", () => {
  it("detects phone queries including Bangla digits and +880 prefix", () => {
    expect(looksLikePhone("01711000001")).toBe(true);
    expect(looksLikePhone("+880 1711-000001")).toBe(true);
    expect(looksLikePhone("০১৭১১০০০০০১")).toBe(true);
    expect(looksLikePhone("Rahim")).toBe(false);
    expect(looksLikePhone("12")).toBe(false);
  });

  it("computes exact loyalty point values and maximum redeemable points", () => {
    expect(loyaltyPointsWorth(75, "1.00")).toBe("75.00");
    expect(loyaltyPointsWorth(3, "0.50")).toBe("1.50");
    expect(loyaltyPointsWorth(-5, "1.00")).toBe("0.00");

    expect(maxRedeemablePoints(100, "65.50", "1.00")).toBe(65);
    expect(maxRedeemablePoints(40, "100.00", "1.00")).toBe(40);
    expect(maxRedeemablePoints(100, "25.00", "2.00")).toBe(12);
    expect(maxRedeemablePoints(0, "100.00", "1.00")).toBe(0);
  });

  it("detects when credit payment pushes due over the customer credit limit", () => {
    const customer = { due_balance: "300.00", credit_limit: "500.00" };
    expect(isCreditOverLimit(customer, "200.00")).toBe(false);
    expect(isCreditOverLimit(customer, "200.01")).toBe(true);
  });

  it("converts CustomerOut to CustomerLookup cleanly", () => {
    const created: CustomerOut = {
      id: "cust-1",
      name: "Fatema Begum",
      phone: "01711000001",
      email: "",
      address: "",
      birthday: null,
      group: { id: "grp-1", name: "Wholesale" },
      credit_limit: "1000.00",
      due_balance: "0.00",
      store_credit_balance: "0.00",
      loyalty_points: 0,
      status: "active",
      created_at: "2026-12-19T00:00:00Z",
    };
    expect(toCustomerLookup(created)).toEqual({
      id: "cust-1",
      name: "Fatema Begum",
      phone: "01711000001",
      group: { id: "grp-1", name: "Wholesale" },
      loyalty_points: 0,
      due_balance: "0.00",
      store_credit_balance: "0.00",
      credit_limit: "1000.00",
    });
  });
});

import { describe, expect, it } from "vitest";

import {
  canAnonymizeCustomer,
  isValidDiscountPercent,
  parseSignedPoints,
  toCustomerCreateBody,
  toGroupPricesPut,
} from "./admin-customers";

describe("admin customer helpers", () => {
  it("normalizes customer create payloads including Bangla phone digits", () => {
    expect(
      toCustomerCreateBody({
        name: "  Karim Mia ",
        phone: " ০১৭১১০০০০০১ ",
        email: " karim@example.com ",
        address: " Mirpur ",
        birthday: "",
        customerGroupId: "",
        creditLimit: "500",
        status: "active",
      }),
    ).toEqual({
      name: "Karim Mia",
      phone: "01711000001",
      email: "karim@example.com",
      address: "Mirpur",
      birthday: null,
      customer_group_id: null,
      credit_limit: "500.00",
      status: "active",
    });
  });

  it("allows anonymization only when due and store credit are both zero and not deleted (D-054)", () => {
    expect(
      canAnonymizeCustomer({
        due_balance: "0.00",
        store_credit_balance: "0.00",
        status: "active",
      }),
    ).toBe(true);
    expect(
      canAnonymizeCustomer({
        due_balance: "10.00",
        store_credit_balance: "0.00",
        status: "active",
      }),
    ).toBe(false);
    expect(
      canAnonymizeCustomer({
        due_balance: "0.00",
        store_credit_balance: "5.00",
        status: "active",
      }),
    ).toBe(false);
    expect(
      canAnonymizeCustomer({
        due_balance: "0.00",
        store_credit_balance: "0.00",
        status: "deleted",
      }),
    ).toBe(false);
  });

  it("parses signed whole loyalty point adjustments including Bangla digits", () => {
    expect(parseSignedPoints("+50")).toBe(50);
    expect(parseSignedPoints("-20")).toBe(-20);
    expect(parseSignedPoints("২৫")).toBe(25);
    expect(parseSignedPoints("0")).toBeNull();
    expect(parseSignedPoints("12.5")).toBeNull();
    expect(parseSignedPoints("abc")).toBeNull();
  });

  it("validates group discount percent and serializes positive group prices", () => {
    expect(isValidDiscountPercent("0")).toBe(true);
    expect(isValidDiscountPercent("12.50")).toBe(true);
    expect(isValidDiscountPercent("100")).toBe(true);
    expect(isValidDiscountPercent("100.01")).toBe(false);
    expect(isValidDiscountPercent("-1")).toBe(false);

    expect(
      toGroupPricesPut([
        { variantId: "v1", sku: "SKU1", name: "Rice", productName: "Rice", price: "75" },
        { variantId: "v2", sku: "SKU2", name: "Oil", productName: "Oil", price: "0" },
      ]),
    ).toEqual([{ variant_id: "v1", price: "75.00" }]);
  });
});

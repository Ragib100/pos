import { describe, expect, it } from "vitest";

import { formatMoney, formatNumber, formatQuantity } from "./format";

describe("formatMoney", () => {
  it("uses lakh grouping and Bangla digits in Bangla", () => {
    expect(formatMoney("1234567.5", { locale: "bn" })).toBe("৳১২,৩৪,৫৬৭.৫০");
  });

  it("uses lakh grouping and ASCII digits in English", () => {
    expect(formatMoney("1234567.5", { locale: "en" })).toBe("৳12,34,567.50");
  });

  it("lets the shop setting override the digits", () => {
    expect(formatMoney("99", { locale: "bn", digits: "latin" })).toBe("৳99.00");
    expect(formatMoney("99", { locale: "en", digits: "bangla" })).toBe("৳৯৯.০০");
  });

  it("keeps large values exact (no float conversion)", () => {
    expect(formatMoney("999999999999.99", { locale: "en" })).toBe("৳9,99,99,99,99,999.99");
  });

  it("puts the minus sign before the taka sign", () => {
    expect(formatMoney("-12.5", { locale: "en" })).toBe("−৳12.50");
  });
});

describe("formatQuantity", () => {
  it("keeps up to three decimals and drops trailing zeros", () => {
    expect(formatQuantity("1.250", { locale: "en" })).toBe("1.25");
    expect(formatQuantity("2.000", { locale: "en" })).toBe("2");
    expect(formatQuantity("0.125", { locale: "bn" })).toBe("০.১২৫");
  });
});

describe("formatNumber", () => {
  it("formats counts", () => {
    expect(formatNumber(1500, { locale: "en" })).toBe("1,500");
    expect(formatNumber(1500, { locale: "bn" })).toBe("১,৫০০");
  });
});

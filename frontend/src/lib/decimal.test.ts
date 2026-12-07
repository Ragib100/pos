import { describe, expect, it } from "vitest";

import { parseDecimalInput, toAsciiDigits, toBanglaDigits, toFixedPlaces } from "./decimal";

describe("digit conversion", () => {
  it("converts Bangla digits both ways", () => {
    expect(toAsciiDigits("৳১২৩.৫০")).toBe("৳123.50");
    expect(toBanglaDigits("Bill 0042")).toBe("Bill ০০৪২");
  });
});

describe("parseDecimalInput", () => {
  const money = { places: 2 };

  it("accepts ASCII and Bangla digits with separators", () => {
    expect(parseDecimalInput("1,23,456.5", money)).toEqual({ ok: true, value: "123456.5" });
    expect(parseDecimalInput("১২৩.৫০", money)).toEqual({ ok: true, value: "123.50" });
    expect(parseDecimalInput(" 007 ", money)).toEqual({ ok: true, value: "7" });
    expect(parseDecimalInput(".5", money)).toEqual({ ok: true, value: "0.5" });
  });

  it("treats an empty field as null", () => {
    expect(parseDecimalInput("   ", money)).toEqual({ ok: true, value: null });
  });

  it("rejects text, too many decimals and negatives", () => {
    expect(parseDecimalInput("12a", money)).toEqual({ ok: false, error: "invalid" });
    expect(parseDecimalInput(".", money)).toEqual({ ok: false, error: "invalid" });
    expect(parseDecimalInput("1.234", money)).toEqual({ ok: false, error: "too_many_decimals" });
    expect(parseDecimalInput("-5", money)).toEqual({ ok: false, error: "negative" });
  });

  it("allows negatives when asked, and never returns -0", () => {
    expect(parseDecimalInput("−5.25", { places: 2, allowNegative: true })).toEqual({
      ok: true,
      value: "-5.25",
    });
    expect(parseDecimalInput("-0.00", { places: 2, allowNegative: true })).toEqual({
      ok: true,
      value: "0.00",
    });
  });

  it("allows three decimals for quantities", () => {
    expect(parseDecimalInput("1.250", { places: 3 })).toEqual({ ok: true, value: "1.250" });
  });
});

describe("toFixedPlaces", () => {
  it("pads without rounding", () => {
    expect(toFixedPlaces("12.5", 2)).toBe("12.50");
    expect(toFixedPlaces("7", 3)).toBe("7.000");
    expect(toFixedPlaces("-3.1", 2)).toBe("-3.10");
  });

  it("refuses to drop digits", () => {
    expect(() => toFixedPlaces("1.239", 2)).toThrow();
  });
});

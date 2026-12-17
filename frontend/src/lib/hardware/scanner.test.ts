import { describe, expect, it } from "vitest";

import {
  classifyBarcode,
  ean13CheckDigit,
  isRapidScannerInput,
  isValidEan13,
  parseScaleBarcode,
  type ScaleBarcodeConfig,
} from "./scanner";

function makeEan13(first12: string): string {
  return `${first12}${ean13CheckDigit(first12)}`;
}

const WEIGHT_SCALE: ScaleBarcodeConfig = {
  prefix: "21",
  item_digits: 5,
  value_type: "weight",
  value_digits: 5,
};

const PRICE_SCALE: ScaleBarcodeConfig = {
  prefix: "22",
  item_digits: 5,
  value_type: "price",
  value_digits: 5,
};

describe("barcode & weighing-scale label parser (D-046)", () => {
  it("validates EAN-13 check digits", () => {
    const code = makeEan13("210004200750");
    expect(isValidEan13(code)).toBe(true);
    expect(isValidEan13(`${code.slice(0, 12)}${(Number(code[12]) + 1) % 10}`)).toBe(false);
    expect(isValidEan13("12345")).toBe(false);
  });

  it("decodes weighing-scale weight labels including Bangla digits", () => {
    const code = makeEan13("210004200750"); // PLU 00042, 00750g = 0.750 kg
    const parsed = parseScaleBarcode(code, WEIGHT_SCALE);
    expect(parsed).toEqual({
      barcode: code,
      plu: "00042",
      valueType: "weight",
      weightKg: "0.750",
      priceTaka: null,
    });

    // Same digits entered on a Bangla keyboard
    const bangla = code.replace(/[0-9]/g, (d) => String.fromCharCode(0x09e6 + Number(d)));
    const classified = classifyBarcode(bangla, WEIGHT_SCALE);
    expect(classified.kind).toBe("scale");
    if (classified.kind === "scale") {
      expect(classified.scale.weightKg).toBe("0.750");
    }
  });

  it("decodes weighing-scale price labels and distinguishes in-store (20) vs standard codes", () => {
    const priceCode = makeEan13("220010512550"); // PLU 00105, 12550 poisha = 125.50 Tk
    const parsed = parseScaleBarcode(priceCode, PRICE_SCALE);
    expect(parsed?.priceTaka).toBe("125.50");
    expect(parsed?.weightKg).toBeNull();

    const inStore = makeEan13("200000000001");
    expect(classifyBarcode(inStore, WEIGHT_SCALE).kind).toBe("in_store");
    expect(classifyBarcode("8901234567893", WEIGHT_SCALE).kind).toBe("standard");
  });

  it("detects rapid hardware scanner bursts vs slow manual typing", () => {
    // 10 chars at 15ms intervals = hardware wedge scanner
    expect(isRapidScannerInput([0, 15, 30, 45, 60, 75, 90, 105, 120, 135])).toBe(true);
    // Manual typing (~180ms per key)
    expect(isRapidScannerInput([0, 180, 360, 540, 720, 900])).toBe(false);
    // Too short
    expect(isRapidScannerInput([0, 10, 20])).toBe(false);
  });
});

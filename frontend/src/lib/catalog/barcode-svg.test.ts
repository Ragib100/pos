import { describe, expect, it } from "vitest";

import { ean13CheckDigit } from "@/lib/hardware/scanner";

import {
  barcodeBars,
  encodeBarcodeModules,
  encodeCode128B,
  encodeEan13,
  expandLabelSheet,
  type LabelOut,
} from "./barcode-svg";

describe("barcode SVG encoder and label sheet helpers (PG-25)", () => {
  it("encodes valid EAN-13 codes into 95 modules with guards", () => {
    const code = `890123456789${ean13CheckDigit("890123456789")}`;
    const modules = encodeEan13(code);
    expect(modules).not.toBeNull();
    expect(modules?.length).toBe(95);
    expect(modules?.startsWith("101")).toBe(true);
    expect(modules?.endsWith("101")).toBe(true);
    expect(modules?.slice(45, 50)).toBe("01010");
    expect(encodeEan13("12345")).toBeNull();
  });

  it("encodes printable ASCII SKUs into Code 128B and falls back cleanly", () => {
    const c128 = encodeCode128B("RICE-1KG");
    expect(c128).not.toBeNull();
    // Start B (11) + 8 chars (88) + checksum (11) + stop (13) = 123 modules
    expect(c128?.length).toBe(123);
    expect(encodeCode128B("চাল")).toBeNull();

    const validEan = `200000000001${ean13CheckDigit("200000000001")}`;
    expect(encodeBarcodeModules(validEan, "ean13")?.format).toBe("ean13");
    expect(encodeBarcodeModules("POLO-M", "ean13")?.format).toBe("code128");

    const bars = barcodeBars("1011001");
    expect(bars).toEqual([
      { x: 0, width: 1 },
      { x: 2, width: 2 },
      { x: 6, width: 1 },
    ]);
  });

  it("expands label data by requested copy counts and clamps bounds", () => {
    const labels: LabelOut[] = [
      {
        variant_id: "v1",
        name: "Miniket Rice",
        name_bn: "মিনিকেট চাল",
        sku: "RICE-1KG",
        barcode: "8901234567893",
        barcode_format: "ean13",
        price: "78.00",
      },
      {
        variant_id: "v2",
        name: "Polo Shirt",
        name_bn: "পোলো শার্ট",
        sku: "POLO-M",
        barcode: null,
        barcode_format: null,
        price: "650.00",
      },
    ];
    const tiles = expandLabelSheet(labels, { v1: 3, v2: 0 });
    expect(tiles).toHaveLength(4);
    expect(tiles.filter((t) => t.label.variant_id === "v1")).toHaveLength(3);
    expect(tiles.filter((t) => t.label.variant_id === "v2")).toHaveLength(1);
  });
});

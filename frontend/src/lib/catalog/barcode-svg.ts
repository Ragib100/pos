import { isValidEan13 } from "@/lib/hardware/scanner";
import type { components } from "@contracts/schema";

export type LabelOut = components["schemas"]["LabelOut"];

export type LabelPresetId = "50x25" | "38x25" | "a4_3x8";

export type LabelPreset = {
  id: LabelPresetId;
  colsClass: string;
  widthMm: number;
  heightMm: number;
};

export const LABEL_PRESETS: readonly LabelPreset[] = [
  { id: "50x25", colsClass: "grid-cols-2 sm:grid-cols-3", widthMm: 50, heightMm: 25 },
  { id: "38x25", colsClass: "grid-cols-2 sm:grid-cols-4", widthMm: 38, heightMm: 25 },
  { id: "a4_3x8", colsClass: "grid-cols-3", widthMm: 70, heightMm: 37 },
] as const;

// ---------------------------------------------------------------------------
// EAN-13 (ISO/IEC 15420): 95 modules
// ---------------------------------------------------------------------------

const EAN_L = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];

const EAN_G = [
  "0100111",
  "0110011",
  "0011011",
  "0100001",
  "0011101",
  "0111001",
  "0000101",
  "0010001",
  "0001001",
  "0010111",
];

const EAN_R = [
  "1110010",
  "1100110",
  "1101100",
  "1000010",
  "1011100",
  "1001110",
  "1010000",
  "1000100",
  "1001000",
  "1110100",
];

const EAN_PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

/** Encodes a valid 13-digit EAN-13 string into a 95-module bit string ("1" = bar, "0" = space). */
export function encodeEan13(code: string): string | null {
  if (!isValidEan13(code)) return null;
  const first = Number(code[0]);
  const parity = EAN_PARITY[first];
  let bits = "101";
  for (let i = 1; i <= 6; i += 1) {
    const d = Number(code[i]);
    bits += parity[i - 1] === "L" ? EAN_L[d] : EAN_G[d];
  }
  bits += "01010";
  for (let i = 7; i <= 12; i += 1) {
    bits += EAN_R[Number(code[i])];
  }
  bits += "101";
  return bits;
}

// ---------------------------------------------------------------------------
// Code 128B (ISO/IEC 15417): printable ASCII 32..126
// ---------------------------------------------------------------------------

const CODE128_PATTERNS = [
  "11011001100",
  "11001101100",
  "11001100110",
  "10010011000",
  "10010001100",
  "10001001100",
  "10011001000",
  "10011000100",
  "10001100100",
  "11001001000",
  "11001000100",
  "11000100100",
  "10110011100",
  "10011011100",
  "10011001110",
  "10111001100",
  "10011101100",
  "10011100110",
  "11001110010",
  "11001011100",
  "11001001110",
  "11011100100",
  "11001110100",
  "11101101110",
  "11101001100",
  "11100101100",
  "11100100110",
  "11101100100",
  "11100110100",
  "11100110010",
  "11011011000",
  "11011000110",
  "11000110110",
  "10100011000",
  "10001011000",
  "10001000110",
  "10110001000",
  "10001101000",
  "10001100010",
  "11010001000",
  "11000101000",
  "11000100010",
  "10110111000",
  "10110001110",
  "10001101110",
  "10111011000",
  "10111000110",
  "10001110110",
  "11101110110",
  "11010001110",
  "11000101110",
  "11011101000",
  "11011100010",
  "11011101110",
  "11101011000",
  "11101000110",
  "11100010110",
  "11101101000",
  "11101100010",
  "11100011010",
  "11101111010",
  "11001000010",
  "11110001010",
  "10100110000",
  "10100001100",
  "10010110000",
  "10010000110",
  "10000101100",
  "10000100110",
  "10110010000",
  "10110000100",
  "10011010000",
  "10011000010",
  "10000110100",
  "10000110010",
  "11000010010",
  "11001010000",
  "11110111010",
  "11000010100",
  "10001111010",
  "10100111100",
  "10010111100",
  "10010011110",
  "10111100100",
  "10011110100",
  "10011110010",
  "11110100100",
  "11110010100",
  "11110010010",
  "11011011110",
  "11011110110",
  "11110110110",
  "10101111000",
  "10100011110",
  "10001011110",
  "10111101000",
  "10111100010",
  "11110101000",
  "11110100010",
  "10111011110",
  "10111101110",
  "11101011110",
  "11110101110",
  "11010000100",
  "11010010000",
  "11010011100",
  "1100011101011",
];

/** Encodes printable ASCII text as Code 128B modules ("1" = bar, "0" = space). */
export function encodeCode128B(text: string): string | null {
  if (!text) return null;
  const codes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const charCode = text.charCodeAt(i);
    if (charCode < 32 || charCode > 126) return null;
    codes.push(charCode - 32);
  }
  const startB = 104;
  let checksum = startB;
  let bits = CODE128_PATTERNS[startB];
  for (let i = 0; i < codes.length; i += 1) {
    checksum += codes[i] * (i + 1);
    bits += CODE128_PATTERNS[codes[i]];
  }
  bits += CODE128_PATTERNS[checksum % 103];
  bits += CODE128_PATTERNS[106]; // Stop
  return bits;
}

export type EncodedBarcode = {
  format: "ean13" | "code128";
  modules: string;
  text: string;
};

/** Picks EAN-13 when requested and valid, otherwise falls back to Code 128B. */
export function encodeBarcodeModules(
  value: string | null | undefined,
  preferredFormat?: string | null,
): EncodedBarcode | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (preferredFormat === "ean13") {
    const ean = encodeEan13(trimmed);
    if (ean) return { format: "ean13", modules: ean, text: trimmed };
  }
  const c128 = encodeCode128B(trimmed);
  if (c128) return { format: "code128", modules: c128, text: trimmed };
  return null;
}

/** Converts a module bit-string into `{ x, width }` bar runs for compact SVG rendering. */
export function barcodeBars(modules: string): { x: number; width: number }[] {
  const bars: { x: number; width: number }[] = [];
  let i = 0;
  while (i < modules.length) {
    if (modules[i] === "1") {
      const start = i;
      while (i < modules.length && modules[i] === "1") i += 1;
      bars.push({ x: start, width: i - start });
    } else {
      i += 1;
    }
  }
  return bars;
}

export type LabelTile = {
  key: string;
  label: LabelOut;
};

/** Expands label data by per-variant copy counts (clamped 1..200). */
export function expandLabelSheet(
  labels: LabelOut[],
  copiesByVariant: Record<string, number>,
): LabelTile[] {
  const tiles: LabelTile[] = [];
  for (const label of labels) {
    const raw = copiesByVariant[label.variant_id] ?? 1;
    const count = Math.max(1, Math.min(200, Math.floor(raw) || 1));
    for (let i = 0; i < count; i += 1) {
      tiles.push({ key: `${label.variant_id}-${i}`, label });
    }
  }
  return tiles;
}

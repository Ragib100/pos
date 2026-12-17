import { toAsciiDigits } from "@/lib/decimal";

export type ScaleBarcodeConfig = {
  /** 2-digit prefix (default "21", must differ from "20", D-046). */
  prefix: string;
  /** Number of PLU/item digits (item_digits + value_digits === 10). */
  item_digits: number;
  /** "weight" in grams (3 decimals kg) or "price" in poisha (2 decimals taka). */
  value_type: "weight" | "price";
  value_digits: number;
};

export type ParsedScaleBarcode = {
  barcode: string;
  plu: string;
  valueType: "weight" | "price";
  /** Weight in kg (e.g. "0.750") when valueType === "weight", otherwise null. */
  weightKg: string | null;
  /** Encoded price in taka (e.g. "125.50") when valueType === "price", otherwise null. */
  priceTaka: string | null;
};

export type ClassifiedBarcode =
  | { kind: "scale"; normalized: string; scale: ParsedScaleBarcode }
  | { kind: "in_store"; normalized: string }
  | { kind: "standard"; normalized: string };

/** Computes the EAN-13 check digit for the first 12 ASCII digits. */
export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = first12.charCodeAt(i) - 48;
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return (10 - (sum % 10)) % 10;
}

/** True when `code` is a 13-digit EAN-13 barcode with a valid check digit. */
export function isValidEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  return ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

function scaleDigitsToDecimal(rawDigits: string, places: number): string {
  const units = BigInt(rawDigits);
  const text = units.toString().padStart(places + 1, "0");
  const intPart = text.slice(0, text.length - places);
  const fracPart = text.slice(text.length - places);
  return `${intPart}.${fracPart}`;
}

/**
 * Decodes a weighing-scale EAN-13 label (D-046):
 * `[2-digit prefix][item_digits PLU][value_digits grams/poisha][check digit]`.
 */
export function parseScaleBarcode(
  raw: string,
  config: ScaleBarcodeConfig,
): ParsedScaleBarcode | null {
  const code = toAsciiDigits(raw).trim();
  if (!isValidEan13(code)) return null;
  if (config.prefix === "20" || !/^\d{2}$/.test(config.prefix)) return null;
  if (config.item_digits + config.value_digits !== 10) return null;
  if (!code.startsWith(config.prefix)) return null;

  const plu = code.slice(2, 2 + config.item_digits);
  const valueDigits = code.slice(2 + config.item_digits, 12);

  return {
    barcode: code,
    plu,
    valueType: config.value_type,
    weightKg: config.value_type === "weight" ? scaleDigitsToDecimal(valueDigits, 3) : null,
    priceTaka: config.value_type === "price" ? scaleDigitsToDecimal(valueDigits, 2) : null,
  };
}

/** Classifies a scanned or typed barcode (accepting Bangla digits) for PG-43 and counter checks. */
export function classifyBarcode(
  raw: string,
  scaleConfig?: ScaleBarcodeConfig | null,
): ClassifiedBarcode {
  const normalized = toAsciiDigits(raw).trim();
  if (scaleConfig) {
    const scale = parseScaleBarcode(normalized, scaleConfig);
    if (scale) return { kind: "scale", normalized, scale };
  }
  if (isValidEan13(normalized) && normalized.startsWith("20")) {
    return { kind: "in_store", normalized };
  }
  return { kind: "standard", normalized };
}

/**
 * Detects USB/Bluetooth keyboard-wedge scanner bursts: >= 6 keys typed at < 60 ms average gap.
 * Used on PG-43 Hardware test scanner so cashiers can confirm their scanner works.
 */
export function isRapidScannerInput(timestampsMs: number[]): boolean {
  if (timestampsMs.length < 6) return false;
  const duration = timestampsMs[timestampsMs.length - 1] - timestampsMs[0];
  if (duration < 0) return false;
  const averageGap = duration / (timestampsMs.length - 1);
  return averageGap <= 60;
}

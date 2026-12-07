/**
 * Decimal strings for money and quantity (CLAUDE.md rule 4, API.md section 5).
 * The browser never turns these into floats: it validates and pads text, and the server does the
 * arithmetic (`sales.preview`). Money has 2 decimal places, quantity 3, percent up to 2.
 */

export const MONEY_PLACES = 2;
export const QUANTITY_PLACES = 3;

const BANGLA_ZERO = 0x09e6;

/** Turns Bangla digits (০-৯) into ASCII digits; everything else is kept. */
export function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - BANGLA_ZERO));
}

/** Turns ASCII digits into Bangla digits; everything else is kept. */
export function toBanglaDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => String.fromCharCode(BANGLA_ZERO + Number(d)));
}

export type DecimalError = "invalid" | "too_many_decimals" | "negative";

export type DecimalParseResult =
  { ok: true; value: string | null } | { ok: false; error: DecimalError };

/**
 * Reads what a person typed: Bangla or ASCII digits, optional thousands separators and spaces.
 * Returns a canonical decimal string ("1234.5"), `null` for an empty field, or an error code.
 */
export function parseDecimalInput(
  raw: string,
  { places, allowNegative = false }: { places: number; allowNegative?: boolean },
): DecimalParseResult {
  const text = toAsciiDigits(raw).replace(/[\s,]/g, "").replace(/[−–]/g, "-");
  if (text === "") return { ok: true, value: null };

  const match = /^(-?)(\d*)(?:\.(\d*))?$/.exec(text);
  if (!match || (match[2] === "" && (match[3] ?? "") === ""))
    return { ok: false, error: "invalid" };

  const [, sign, intPart, fraction = ""] = match;
  if (sign && !allowNegative) return { ok: false, error: "negative" };
  if (fraction.length > places) return { ok: false, error: "too_many_decimals" };

  const int = intPart.replace(/^0+(?=\d)/, "") || "0";
  const value = fraction ? `${int}.${fraction}` : int;
  const isZero = /^0(\.0*)?$/.test(value);
  return { ok: true, value: sign && !isZero ? `-${value}` : value };
}

/** Pads or checks a canonical decimal string to exactly `places` decimals ("12.5" → "12.50"). */
export function toFixedPlaces(value: string, places: number): string {
  const match = /^(-?\d+)(?:\.(\d*))?$/.exec(value);
  if (!match) throw new Error(`Not a decimal string: ${value}`);
  const [, int, fraction = ""] = match;
  if (fraction.length > places) {
    throw new Error(`"${value}" has more than ${places} decimal places`);
  }
  return places === 0 ? int : `${int}.${fraction.padEnd(places, "0")}`;
}

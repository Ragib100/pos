import type { AppLocale } from "@/i18n/config";

/**
 * Display formatting for numbers, money and quantities. Values arrive as decimal strings and are
 * passed to Intl as strings, which formats them exactly (no float conversion).
 * Grouping follows Bangladesh usage (lakh and crore: 12,34,567.50) in both languages.
 * Digits follow the language unless the shop setting overrides them (F2-01).
 */
export type DigitStyle = "bangla" | "latin";

export type NumberFormatOptions = {
  locale: AppLocale;
  digits?: DigitStyle;
};

const TAKA = "৳";

function intlLocale(locale: AppLocale) {
  return locale === "bn" ? "bn-BD" : "en-IN";
}

function numberingSystem(locale: AppLocale, digits?: DigitStyle) {
  const style = digits ?? (locale === "bn" ? "bangla" : "latin");
  return style === "bangla" ? "beng" : "latn";
}

type Numeric = `${number}` | string;

function format(
  value: Numeric,
  { locale, digits }: NumberFormatOptions,
  fraction: { min: number; max: number },
): string {
  const formatter = new Intl.NumberFormat(intlLocale(locale), {
    numberingSystem: numberingSystem(locale, digits),
    minimumFractionDigits: fraction.min,
    maximumFractionDigits: fraction.max,
  });
  // Intl accepts numeric strings and keeps their exact decimal value.
  return formatter.format(value as Intl.StringNumericLiteral);
}

/** "1234567.5" → "৳12,34,567.50" (or "৳১২,৩৪,৫৬৭.৫০"). Negative amounts get a leading minus. */
export function formatMoney(value: Numeric, options: NumberFormatOptions): string {
  const negative = value.trim().startsWith("-");
  const body = format(negative ? value.trim().slice(1) : value, options, { min: 2, max: 2 });
  return `${negative ? "−" : ""}${TAKA}${body}`;
}

/** Quantities keep up to 3 decimals and drop trailing zeros: "1.250" → "1.25", "2.000" → "2". */
export function formatQuantity(value: Numeric, options: NumberFormatOptions): string {
  return format(value, options, { min: 0, max: 3 });
}

/** Plain numbers such as counts and percentages. */
export function formatNumber(
  value: Numeric | number,
  options: NumberFormatOptions & { maxFractionDigits?: number },
): string {
  return format(String(value), options, { min: 0, max: options.maxFractionDigits ?? 2 });
}

/**
 * Bangla and English (D-062). The language lives in a cookie, not in the URL: switching is
 * client only (PAGES.md section 2) and later API calls send it as Accept-Language.
 */
export const locales = ["bn", "en"] as const;
export type AppLocale = (typeof locales)[number];

export const defaultLocale: AppLocale = "bn";
export const LOCALE_COOKIE = "NEXT_LOCALE";

/** Shops are in Bangladesh; the shop's own time zone replaces this once auth.me is loaded. */
export const defaultTimeZone = "Asia/Dhaka";

export function isLocale(value: unknown): value is AppLocale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

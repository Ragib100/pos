import { LOCALE_COOKIE, type AppLocale } from "./config";

/** Stores the chosen language for a year. The caller refreshes the route to re-render. */
export function writeLocaleCookie(locale: AppLocale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

import type messages from "../messages/en.json";
import type { AppLocale } from "./i18n/config";

// Typed message keys and locales for next-intl: a missing key is a type error.
declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale;
    Messages: typeof messages;
  }
}

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: { skipGlobalErrors?: boolean };
  }
}

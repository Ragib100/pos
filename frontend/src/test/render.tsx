import { render, type RenderOptions } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import type { AppLocale } from "@/i18n/config";
import bn from "../../messages/bn.json";
import en from "../../messages/en.json";

/** Renders with translations, as the app does. English by default so tests read naturally. */
export function renderWithIntl(
  ui: ReactElement,
  { locale = "en", ...options }: RenderOptions & { locale?: AppLocale } = {},
) {
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "bn" ? bn : en}
      timeZone="Asia/Dhaka"
    >
      {children}
    </NextIntlClientProvider>
  );
  return render(ui, { wrapper: Wrapper, ...options });
}

import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";

import { DigitStyleProvider } from "@/lib/number-format";
import { ShortcutProvider } from "@/lib/shortcuts/shortcut-provider";

import { HtmlLang } from "./html-lang";
import { QueryProvider } from "./query-provider";

/**
 * Providers for every page. It reads the language cookie (through next-intl's request config),
 * so the root layout renders it inside <Suspense> as Cache Components requires.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider>
      <HtmlLang />
      <DigitStyleProvider>
        <QueryProvider>
          <ShortcutProvider>{children}</ShortcutProvider>
        </QueryProvider>
      </DigitStyleProvider>
    </NextIntlClientProvider>
  );
}

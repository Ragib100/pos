"use client";

import { useLocale } from "next-intl";
import { createContext, useContext, useMemo, type ReactNode } from "react";

import { formatMoney, formatNumber, formatQuantity, type DigitStyle } from "./format";

/**
 * The shop can choose Bangla or English digits (shop settings, F2-01). Until a shop is loaded,
 * digits follow the interface language.
 */
const DigitStyleContext = createContext<DigitStyle | undefined>(undefined);

export function DigitStyleProvider({
  digits,
  children,
}: {
  digits?: DigitStyle;
  children: ReactNode;
}) {
  return <DigitStyleContext.Provider value={digits}>{children}</DigitStyleContext.Provider>;
}

/** Formatters bound to the current language and the shop's digit style. */
export function useNumberFormat() {
  const locale = useLocale();
  const digits = useContext(DigitStyleContext);
  return useMemo(() => {
    const options = { locale, digits };
    return {
      money: (value: string) => formatMoney(value, options),
      quantity: (value: string) => formatQuantity(value, options),
      number: (value: string | number, maxFractionDigits?: number) =>
        formatNumber(value, { ...options, maxFractionDigits }),
    };
  }, [locale, digits]);
}

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { api, call } from "@/lib/api/client";
import { MONEY_PLACES, toAsciiDigits } from "@/lib/decimal";
import type { components } from "@contracts/schema";

import { addMoney, compareMoney, formatScaled, parseScaled } from "./pos-cart";

export type CustomerLookup = components["schemas"]["CustomerLookupOut"];
export type CustomerOut = components["schemas"]["CustomerOut"];
export type GiftCardLookup = components["schemas"]["GiftCardByCodeOut"];

export const customerKeys = {
  all: ["customers"] as const,
  lookup: (query: string) => [...customerKeys.all, "lookup", query] as const,
  giftCard: (code: string) => ["gift-cards", "by-code", code] as const,
};

/** True when the typed query looks like a mobile/phone number rather than a name. */
export function looksLikePhone(text: string): boolean {
  const normalized = toAsciiDigits(text).trim();
  return /^\+?\d[\d\s-]{2,}$/.test(normalized);
}

/** Calls `customers.lookup` with `phone` for digits or `q` for names (API.md 4.11). */
export function lookupCustomers(raw: string): Promise<CustomerLookup[]> {
  const text = toAsciiDigits(raw).trim();
  const query = looksLikePhone(text) ? { phone: text.replace(/[\s-]/g, "") } : { q: text };
  return call(api.GET("/api/v1/customers/lookup", { params: { query } }));
}

/** Debounced `customers.lookup` query for the shared CustomerPicker (PG-40, PG-54, PG-55). */
export function useCustomerLookup(raw: string, delayMs = 250) {
  const [debounced, setDebounced] = useState(raw.trim());

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(raw.trim()), delayMs);
    return () => window.clearTimeout(timer);
  }, [raw, delayMs]);

  return useQuery<CustomerLookup[]>({
    queryKey: customerKeys.lookup(debounced),
    queryFn: () => lookupCustomers(debounced),
    enabled: debounced.length >= 2,
    staleTime: 10_000,
  });
}

/** Looks up a gift card by code (`gift_cards.by_code`, PG-40). */
export function lookupGiftCard(code: string): Promise<GiftCardLookup> {
  const normalized = toAsciiDigits(code).trim().toUpperCase();
  return call(
    api.GET("/api/v1/gift-cards/by-code/{code}", {
      params: { path: { code: normalized } },
    }),
  );
}

/** Converts a newly created `CustomerOut` into the `CustomerLookup` shape used at the counter. */
export function toCustomerLookup(customer: CustomerOut): CustomerLookup {
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    group: customer.group,
    loyalty_points: customer.loyalty_points,
    due_balance: customer.due_balance,
    store_credit_balance: customer.store_credit_balance,
    credit_limit: customer.credit_limit,
  };
}

/** Exact taka value of `points` whole loyalty points at `pointValue` taka per point (D-050, D-102). */
export function loyaltyPointsWorth(points: number, pointValue = "1.00"): string {
  const whole = Math.max(0, Math.floor(points) || 0);
  const perPoint = parseScaled(pointValue, MONEY_PLACES) ?? BigInt(100);
  return formatScaled(BigInt(whole) * perPoint, MONEY_PLACES);
}

/** Largest whole number of loyalty points redeemable without exceeding available points or remaining total. */
export function maxRedeemablePoints(
  availablePoints: number,
  remainingAmount: string,
  pointValue = "1.00",
): number {
  const perPoint = parseScaled(pointValue, MONEY_PLACES) ?? BigInt(100);
  const remaining = parseScaled(remainingAmount, MONEY_PLACES) ?? BigInt(0);
  if (perPoint <= BigInt(0) || remaining <= BigInt(0) || availablePoints <= 0) return 0;
  const byRemaining = Number(remaining / perPoint);
  return Math.max(0, Math.min(availablePoints, byRemaining));
}

/** True when adding `creditAmount` to the customer's due exceeds their `credit_limit` (D-102). */
export function isCreditOverLimit(
  customer: Pick<CustomerLookup, "due_balance" | "credit_limit">,
  creditAmount: string,
): boolean {
  const nextDue = addMoney(customer.due_balance, creditAmount);
  return compareMoney(nextDue, customer.credit_limit) > 0;
}

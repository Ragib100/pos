"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { api, call, results } from "@/lib/api/client";
import type { components } from "@contracts/schema";

import type { PaymentMethodOut, PreviewIn, PreviewOut, SaleOut } from "./pos-cart";

export type SaleStatusFilter = "held" | "completed" | "voided" | "partially_returned" | "returned";

export type SalesListQuery = {
  mine?: boolean;
  status?: SaleStatusFilter;
  branch_id?: string;
  cashier_id?: string;
  customer_id?: string;
  shift_id?: string;
  date_from?: string;
  date_to?: string;
  q?: string;
  bill_no?: string;
};

export const salesKeys = {
  all: ["sales"] as const,
  held: (mine: boolean) => [...salesKeys.all, "held", { mine }] as const,
  list: (query: SalesListQuery) => [...salesKeys.all, "list", query] as const,
  detail: (id: string) => [...salesKeys.all, "detail", id] as const,
  preview: (body: PreviewIn) => [...salesKeys.all, "preview", body] as const,
  paymentMethods: ["payment-methods", { is_active: true }] as const,
};

/** Active payment methods (`payment_methods.list`, D-092 paged). */
export function useActivePaymentMethods(enabled = true) {
  return useQuery<PaymentMethodOut[]>({
    queryKey: salesKeys.paymentMethods,
    queryFn: () =>
      call(api.GET("/api/v1/payment-methods", { params: { query: { is_active: true } } })).then(
        results,
      ),
    enabled,
    staleTime: 60_000,
  });
}

/** Held bills (`sales.list` with `status=held`). */
export function useHeldSales(mine: boolean, enabled = true) {
  return useQuery({
    queryKey: salesKeys.held(mine),
    queryFn: () =>
      call(
        api.GET("/api/v1/sales", {
          params: { query: { status: "held", mine: mine ? true : undefined } },
        }),
      ).then(results),
    enabled,
    staleTime: 10_000,
  });
}

/**
 * Debounced live bill pricing (`sales.preview`).
 * Fires immediately when the first item enters an empty cart (for < 1 s scan latency, F1-14)
 * and debounces rapid subsequent edits at `delayMs`.
 */
export function useSalePreview(body: PreviewIn, enabled: boolean, delayMs = 100) {
  const serialized = JSON.stringify(body);
  const [debounced, setDebounced] = useState(serialized);

  useEffect(() => {
    if (!enabled) return;
    const prev = JSON.parse(debounced) as PreviewIn;
    const immediate = prev.lines.length === 0 && body.lines.length > 0;
    const handle = window.setTimeout(() => setDebounced(serialized), immediate ? 0 : delayMs);
    return () => window.clearTimeout(handle);
  }, [serialized, debounced, body.lines.length, enabled, delayMs]);

  const parsed = JSON.parse(debounced) as PreviewIn;

  return useQuery<PreviewOut>({
    queryKey: salesKeys.preview(parsed),
    queryFn: () => call(api.POST("/api/v1/sales/preview", { body: parsed })),
    enabled: enabled && body.lines.length > 0 && parsed.lines.length > 0,
    placeholderData: (previous) => (body.lines.length > 0 ? previous : undefined),
    retry: false,
  });
}

/** Cursor-paginated sales list (`sales.list`, PG-41). */
export function useSalesList(query: SalesListQuery, enabled = true) {
  return useInfiniteQuery<components["schemas"]["SaleSummaryOutCursorPage"]>({
    queryKey: salesKeys.list(query),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/sales", {
          params: {
            query: {
              mine: query.mine,
              status: query.status,
              branch_id: query.branch_id || undefined,
              cashier_id: query.cashier_id || undefined,
              customer_id: query.customer_id || undefined,
              shift_id: query.shift_id || undefined,
              date_from: query.date_from || undefined,
              date_to: query.date_to || undefined,
              q: query.q || undefined,
              bill_no: query.bill_no || undefined,
              cursor: pageParam as string | undefined,
            },
          },
        }),
      ),
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
    enabled,
  });
}

/** Single sale detail (`sales.get`). */
export function useSaleDetail(saleId: string | null) {
  return useQuery<SaleOut>({
    queryKey: salesKeys.detail(saleId ?? ""),
    queryFn: () =>
      call(api.GET("/api/v1/sales/{sale_id}", { params: { path: { sale_id: saleId! } } })),
    enabled: Boolean(saleId),
  });
}

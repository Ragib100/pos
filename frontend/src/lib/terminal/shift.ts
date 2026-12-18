import { useQuery } from "@tanstack/react-query";

import { api, call } from "@/lib/api/client";
import { subMoney } from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

type S = components["schemas"];
export type Shift = S["ShiftOut"];
export type ShiftSummary = S["ShiftSummaryOut"];
export type ZReport = S["ZReportOut"];
export type CashMove = S["CashMoveOut"];

export const shiftKeys = {
  current: ["shifts", "current"] as const,
  summary: (id: string) => ["shifts", id, "summary"] as const,
  cashMoves: (id: string) => ["shifts", id, "cash-moves"] as const,
  zReport: (id: string) => ["shifts", id, "z-report"] as const,
};

/** The user's open shift anywhere, or null (`shifts.current`, D-083). */
export function useCurrentShift() {
  return useQuery({
    queryKey: shiftKeys.current,
    queryFn: async () => (await call(api.GET("/api/v1/shifts/current"))).shift ?? null,
    staleTime: 0,
  });
}

/** Where the user's open shift is, seen from this register (PG-34). */
export function shiftPlace(shift: Shift | null | undefined, registerId: string | null | undefined) {
  if (!shift) return "none" as const;
  return shift.register.id === registerId ? ("here" as const) : ("elsewhere" as const);
}

/** Notes and coins of the taka, largest first, for the cash count (PG-36). */
export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

export type Counts = Partial<Record<(typeof DENOMINATIONS)[number], string>>;

/** Whole pieces typed for one denomination; blanks count as zero, anything else is invalid. */
export function pieces(value: string | undefined): number | null {
  const text = (value ?? "").trim();
  if (text === "") return 0;
  return /^\d{1,6}$/.test(text) ? Number(text) : null;
}

/**
 * Total of a note-and-coin count as a decimal string, or null when a box is not a whole number.
 * Whole taka only, so the sum is exact.
 */
export function countTotal(counts: Counts): string | null {
  let total = 0;
  for (const note of DENOMINATIONS) {
    const n = pieces(counts[note]);
    if (n === null) return null;
    total += n * note;
  }
  return `${total}.00`;
}

export type Difference = "exact" | "short" | "over";

/** Counted minus expected: below zero the drawer is short, above it is over. */
export function differenceKind(cashDifference: string | null | undefined): Difference | null {
  if (cashDifference === null || cashDifference === undefined) return null;
  const value = Number(cashDifference);
  if (value === 0) return "exact";
  return value < 0 ? "short" : "over";
}

/** Payment-method rows with a known label key; other methods show their code. */
export const PAYMENT_METHODS = [
  "cash",
  "card",
  "bkash",
  "nagad",
  "rocket",
  "mobile",
  "bank",
  "credit",
  "gift_card",
  "loyalty",
  "store_credit",
] as const;

/** Sales total less returns, using exact decimal math (PG-42). */
export function netShiftSales(
  summary: Pick<ShiftSummary, "sales_total" | "returns_total">,
): string {
  return subMoney(summary.sales_total, summary.returns_total);
}

/** Net drawer cash movement (`cash_in - cash_out`), using exact decimal math (PG-42). */
export function netCashMovement(summary: Pick<ShiftSummary, "cash_in" | "cash_out">): string {
  return subMoney(summary.cash_in, summary.cash_out);
}

export type ShiftListFilters = {
  branch_id?: string;
  register_id?: string;
  user_id?: string;
  status?: "open" | "closed";
  date_from?: string;
  date_to?: string;
};

/** URL filters as `shifts.list` parameters (PG-37); a register belongs to the chosen branch. */
export function shiftListQuery(
  filters: Record<
    "branch_id" | "register_id" | "user_id" | "status" | "date_from" | "date_to",
    string
  >,
): ShiftListFilters {
  return {
    branch_id: filters.branch_id || undefined,
    register_id: filters.register_id || undefined,
    user_id: filters.user_id || undefined,
    status: filters.status === "open" || filters.status === "closed" ? filters.status : undefined,
    date_from: filters.date_from || undefined,
    date_to: filters.date_to || undefined,
  };
}

/** Sum of the cash differences of closed shifts in a list (the list footer). */
export function totalDifference(shifts: Pick<Shift, "cash_difference">[]): string {
  const cents = shifts.reduce(
    (sum, s) => sum + Math.round(Number(s.cash_difference ?? 0) * 100),
    0,
  );
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

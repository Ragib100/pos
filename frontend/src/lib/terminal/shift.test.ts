import { describe, expect, it } from "vitest";

import {
  countTotal,
  differenceKind,
  netCashMovement,
  netShiftSales,
  pieces,
  shiftListQuery,
  shiftPlace,
  totalDifference,
  type Shift,
} from "./shift";

const shift = (registerId: string) =>
  ({ id: "s1", register: { id: registerId, name: "Counter 1" } }) as unknown as Shift;

describe("shiftPlace", () => {
  it("tells none, this register, or another register", () => {
    expect(shiftPlace(null, "r1")).toBe("none");
    expect(shiftPlace(undefined, "r1")).toBe("none");
    expect(shiftPlace(shift("r1"), "r1")).toBe("here");
    expect(shiftPlace(shift("r2"), "r1")).toBe("elsewhere");
    expect(shiftPlace(shift("r1"), null)).toBe("elsewhere");
  });
});

describe("cash count", () => {
  it("reads whole pieces; blank is zero; anything else is invalid", () => {
    expect(pieces(undefined)).toBe(0);
    expect(pieces(" ")).toBe(0);
    expect(pieces("12")).toBe(12);
    expect(pieces("1.5")).toBeNull();
    expect(pieces("-1")).toBeNull();
    expect(pieces("abc")).toBeNull();
  });

  it("adds notes and coins exactly", () => {
    expect(countTotal({})).toBe("0.00");
    expect(countTotal({ 1000: "3", 500: "1", 100: "7", 20: "2", 5: "1", 1: "3" })).toBe("4248.00");
    expect(countTotal({ 1000: "999999" })).toBe("999999000.00");
    expect(countTotal({ 100: "2", 50: "x" })).toBeNull();
  });
});

describe("differenceKind", () => {
  it("is short below zero and over above it", () => {
    expect(differenceKind("0.00")).toBe("exact");
    expect(differenceKind("-50.00")).toBe("short");
    expect(differenceKind("20.00")).toBe("over");
    expect(differenceKind(null)).toBeNull();
  });
});

describe("shift history helpers", () => {
  it("turns URL filters into list parameters", () => {
    expect(
      shiftListQuery({
        branch_id: "b1",
        register_id: "",
        user_id: "u1",
        status: "closed",
        date_from: "2026-12-01",
        date_to: "",
      }),
    ).toEqual({
      branch_id: "b1",
      register_id: undefined,
      user_id: "u1",
      status: "closed",
      date_from: "2026-12-01",
      date_to: undefined,
    });
    expect(
      shiftListQuery({
        branch_id: "",
        register_id: "",
        user_id: "",
        status: "odd",
        date_from: "",
        date_to: "",
      }).status,
    ).toBeUndefined();
  });

  it("adds differences exactly, skipping open shifts", () => {
    expect(
      totalDifference([
        { cash_difference: "-50.10" },
        { cash_difference: "20.20" },
        { cash_difference: null },
      ]),
    ).toBe("-29.90");
    expect(totalDifference([{ cash_difference: "0.10" }, { cash_difference: "0.20" }])).toBe(
      "0.30",
    );
    expect(totalDifference([])).toBe("0.00");
  });
});

describe("shift summary helpers (PG-42)", () => {
  it("computes net sales and net cash movement without float drift", () => {
    expect(netShiftSales({ sales_total: "18450.30", returns_total: "300.10" })).toBe("18150.20");
    expect(netCashMovement({ cash_in: "500.00", cash_out: "1200.50" })).toBe("-700.50");
    expect(netCashMovement({ cash_in: "500.00", cash_out: "200.00" })).toBe("300.00");
  });
});

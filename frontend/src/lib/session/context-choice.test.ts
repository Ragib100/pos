import { describe, expect, it } from "vitest";

import {
  initialChoice,
  isValidChoice,
  registersOf,
  singleContextChoice,
  type Membership,
} from "./context-choice";

const membership = (overrides: Partial<Membership> = {}): Membership => ({
  membership_id: "m1",
  shop: { id: "s1", name: "Demo Grocery", type: "grocery" },
  role: { id: "r", name: "Cashier" },
  all_branches: false,
  branches: [{ id: "b1", name: "Mirpur" }],
  registers: [{ id: "reg1", name: "Counter 1", branch_id: "b1" }],
  ...overrides,
});

describe("registersOf", () => {
  it("lists only the chosen branch's registers", () => {
    const m = membership({
      branches: [
        { id: "b1", name: "Mirpur" },
        { id: "b2", name: "Uttara" },
      ],
      registers: [
        { id: "reg1", name: "Counter 1", branch_id: "b1" },
        { id: "reg2", name: "Counter 1", branch_id: "b2" },
      ],
    });
    expect(registersOf(m, "b2").map((r) => r.id)).toEqual(["reg2"]);
    expect(registersOf(m, null)).toEqual([]);
  });
});

describe("initialChoice", () => {
  it("fills in the only shop, branch and register", () => {
    expect(initialChoice([membership()], null)).toEqual({
      membership_id: "m1",
      branch_id: "b1",
      register_id: "reg1",
    });
  });

  it("leaves a level open when there is a choice to make", () => {
    const twoShops = [membership(), membership({ membership_id: "m2" })];
    expect(initialChoice(twoShops, null)).toEqual({
      membership_id: null,
      branch_id: null,
      register_id: null,
    });
    const twoRegisters = membership({
      registers: [
        { id: "reg1", name: "Counter 1", branch_id: "b1" },
        { id: "reg2", name: "Counter 2", branch_id: "b1" },
      ],
    });
    expect(initialChoice([twoRegisters], null).register_id).toBeNull();
  });

  it("restores the last choice while it is still allowed", () => {
    const memberships = [membership(), membership({ membership_id: "m2" })];
    const last = { membership_id: "m2", branch_id: "b1", register_id: null };
    expect(initialChoice(memberships, last)).toEqual(last);
    expect(initialChoice(memberships, { ...last, branch_id: "gone" }).membership_id).toBeNull();
  });
});

describe("isValidChoice", () => {
  it("rejects registers of another branch", () => {
    expect(
      isValidChoice([membership()], { membership_id: "m1", branch_id: "b1", register_id: "x" }),
    ).toBe(false);
    expect(isValidChoice([membership()], null)).toBe(false);
  });
});

describe("singleContextChoice", () => {
  it("chooses for one shop, one branch and at most one register", () => {
    expect(singleContextChoice([membership()])).toEqual({
      membership_id: "m1",
      branch_id: "b1",
      register_id: "reg1",
    });
    expect(singleContextChoice([membership({ registers: [] })])).toEqual({
      membership_id: "m1",
      branch_id: "b1",
      register_id: null,
    });
  });

  it("returns null when there is anything to choose", () => {
    expect(singleContextChoice([])).toBeNull();
    expect(singleContextChoice([membership(), membership({ membership_id: "m2" })])).toBeNull();
    expect(
      singleContextChoice([
        membership({
          branches: [
            { id: "b1", name: "Mirpur" },
            { id: "b2", name: "Uttara" },
          ],
        }),
      ]),
    ).toBeNull();
    expect(
      singleContextChoice([
        membership({
          registers: [
            { id: "reg1", name: "Counter 1", branch_id: "b1" },
            { id: "reg2", name: "Counter 2", branch_id: "b1" },
          ],
        }),
      ]),
    ).toBeNull();
  });
});

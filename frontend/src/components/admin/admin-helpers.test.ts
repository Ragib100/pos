import { describe, expect, it } from "vitest";

import { parseJsonField } from "@/components/platform/shop-types-page";

import { diffRows } from "./audit-log-page";
import { pinIsLocked } from "./members-page";

describe("pinIsLocked", () => {
  const now = Date.parse("2026-12-12T08:00:00Z");
  it("is locked only until the given time", () => {
    expect(pinIsLocked({ pin_locked_until: "2026-12-12T08:05:00Z" }, now)).toBe(true);
    expect(pinIsLocked({ pin_locked_until: "2026-12-12T07:55:00Z" }, now)).toBe(false);
    expect(pinIsLocked({ pin_locked_until: null }, now)).toBe(false);
  });
});

describe("diffRows", () => {
  it("lists every key, marking the changed ones", () => {
    expect(
      diffRows({ name: "Old", phone: "1" }, { name: "New", phone: "1", email: "a@b.c" }),
    ).toEqual([
      { key: "email", before: "", after: "a@b.c", changed: true },
      { key: "name", before: "Old", after: "New", changed: true },
      { key: "phone", before: "1", after: "1", changed: false },
    ]);
  });

  it("handles a created or deleted record", () => {
    expect(diffRows(null, { n: 1 })).toEqual([{ key: "n", before: "", after: "1", changed: true }]);
    expect(diffRows(null, null)).toEqual([]);
  });
});

describe("parseJsonField", () => {
  it("checks JSON and its shape", () => {
    expect(parseJsonField("[1]", "list")).toEqual({ ok: true, value: [1] });
    expect(parseJsonField("{}", "list")).toEqual({ ok: false, error: "jsonList" });
    expect(parseJsonField("[]", "object")).toEqual({ ok: false, error: "jsonObject" });
    expect(parseJsonField("{", "object")).toEqual({ ok: false, error: "invalidJson" });
  });
});

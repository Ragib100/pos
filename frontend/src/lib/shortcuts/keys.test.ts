import { describe, expect, it } from "vitest";

import {
  formatShortcut,
  isEditableTarget,
  matchesShortcut,
  parseShortcut,
  worksWhileTyping,
} from "./keys";

const key = (
  k: string,
  mods: Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>> = {},
) => ({
  key: k,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe("parseShortcut and matchesShortcut", () => {
  it("matches function keys and named keys exactly", () => {
    expect(matchesShortcut(parseShortcut("F2"), key("F2"))).toBe(true);
    expect(matchesShortcut(parseShortcut("f2"), key("F2"))).toBe(true);
    expect(matchesShortcut(parseShortcut("F2"), key("F2", { ctrlKey: true }))).toBe(false);
    expect(matchesShortcut(parseShortcut("shift+F1"), key("F1", { shiftKey: true }))).toBe(true);
    expect(matchesShortcut(parseShortcut("esc"), key("Escape"))).toBe(true);
  });

  it("matches modifier combinations and ignores shift for printable keys", () => {
    expect(matchesShortcut(parseShortcut("ctrl+/"), key("/", { ctrlKey: true }))).toBe(true);
    expect(
      matchesShortcut(parseShortcut("ctrl+k"), key("K", { ctrlKey: true, shiftKey: true })),
    ).toBe(true);
    expect(matchesShortcut(parseShortcut("ctrl+k"), key("k"))).toBe(false);
  });

  it("rejects unknown modifiers", () => {
    expect(() => parseShortcut("hyper+x")).toThrow();
  });
});

describe("worksWhileTyping", () => {
  it("allows function keys, Escape and Ctrl/Alt combinations, not plain keys", () => {
    expect(worksWhileTyping(parseShortcut("F12"))).toBe(true);
    expect(worksWhileTyping(parseShortcut("Escape"))).toBe(true);
    expect(worksWhileTyping(parseShortcut("ctrl+/"))).toBe(true);
    expect(worksWhileTyping(parseShortcut("h"))).toBe(false);
  });
});

describe("isEditableTarget", () => {
  it("treats text fields as editable and buttons as not", () => {
    expect(isEditableTarget(document.createElement("textarea"))).toBe(true);
    expect(isEditableTarget(document.createElement("input"))).toBe(true);
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    expect(isEditableTarget(checkbox)).toBe(false);
    expect(isEditableTarget(document.createElement("button"))).toBe(false);
  });
});

describe("formatShortcut", () => {
  it("formats for the help overlay", () => {
    expect(formatShortcut("ctrl+/")).toBe("Ctrl + /");
    expect(formatShortcut("F2")).toBe("F2");
    expect(formatShortcut("shift+F1")).toBe("Shift + F1");
  });
});

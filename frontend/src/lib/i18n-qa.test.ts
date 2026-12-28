import { describe, expect, it } from "vitest";

import bnMessages from "../../messages/bn.json";
import enMessages from "../../messages/en.json";

function flatten(obj: Record<string, unknown>, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [subKey, subVal] of flatten(value as Record<string, unknown>, path)) {
        out.set(subKey, subVal);
      }
    } else {
      out.set(path, String(value ?? ""));
    }
  }
  return out;
}

/** Extracts top-level ICU placeholder variable names (e.g. `{name}`, `{count, plural, ...}`). */
function placeholders(template: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  let token = "";
  let capturing = false;
  for (let i = 0; i < template.length; i += 1) {
    const ch = template[i];
    if (ch === "{") {
      depth += 1;
      if (depth === 1) {
        capturing = true;
        token = "";
      }
      continue;
    }
    if (ch === "}") {
      if (depth === 1 && capturing && token.trim()) {
        names.add(token.trim());
      }
      depth = Math.max(0, depth - 1);
      capturing = false;
      continue;
    }
    if (depth === 1 && capturing) {
      if (ch === ",") {
        if (token.trim()) names.add(token.trim());
        capturing = false;
      } else {
        token += ch;
      }
    }
  }
  return [...names].sort();
}

describe("Bangla & English i18n QA parity (F2-14)", () => {
  const en = flatten(enMessages as Record<string, unknown>);
  const bn = flatten(bnMessages as Record<string, unknown>);

  it("keeps exact 1:1 key parity with no empty translations", () => {
    const missingInBn = [...en.keys()].filter((key) => !bn.has(key));
    const missingInEn = [...bn.keys()].filter((key) => !en.has(key));
    const emptyInBn = [...bn.entries()].filter(([, val]) => !val.trim()).map(([key]) => key);
    const emptyInEn = [...en.entries()].filter(([, val]) => !val.trim()).map(([key]) => key);

    expect(missingInBn).toEqual([]);
    expect(missingInEn).toEqual([]);
    expect(emptyInBn).toEqual([]);
    expect(emptyInEn).toEqual([]);
  });

  it("preserves identical ICU placeholder variables in every translation", () => {
    const mismatches: string[] = [];
    for (const [key, enVal] of en.entries()) {
      const bnVal = bn.get(key) ?? "";
      const enVars = placeholders(enVal).join(",");
      const bnVars = placeholders(bnVal).join(",");
      if (enVars !== bnVars) {
        mismatches.push(`${key} (en=[${enVars}] bn=[${bnVars}])`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("contains genuine Bangla script across primary counter and admin namespaces", () => {
    const bengali = /[\u0980-\u09FF]/;
    for (const ns of [
      "shell",
      "nav",
      "posSale",
      "reports",
      "notifications",
      "expenses",
      "dataExport",
    ]) {
      const values = [...bn.entries()].filter(([k]) => k.startsWith(`${ns}.`)).map(([, v]) => v);
      expect(values.length).toBeGreaterThan(0);
      expect(values.some((v) => bengali.test(v))).toBe(true);
    }
  });
});

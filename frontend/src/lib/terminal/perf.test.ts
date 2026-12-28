import { describe, expect, it } from "vitest";

import {
  BILL_TARGET_MS,
  evaluateCounterTiming,
  runHardwareDiagnosticMatrix,
  SCAN_TARGET_MS,
} from "./perf";

describe("counter performance and hardware QA helpers (F1-14)", () => {
  it("evaluates scan (< 1 s) and bill (< 3 s) latency budgets", () => {
    expect(SCAN_TARGET_MS).toBe(1000);
    expect(BILL_TARGET_MS).toBe(3000);

    expect(evaluateCounterTiming(240, 1150)).toEqual({
      scanMs: 240,
      billMs: 1150,
      scanOk: true,
      billOk: true,
      passed: true,
    });
    expect(evaluateCounterTiming(1200, 1500).passed).toBe(false);
    expect(evaluateCounterTiming(300, 3400).passed).toBe(false);
  });

  it("verifies 58 mm and 80 mm ESC/POS diagnostics (ASCII, columns, QR, cut, drawer kick)", () => {
    const matrix = runHardwareDiagnosticMatrix("Bismillah Store");
    expect(matrix).toHaveLength(2);
    expect(matrix.map((row) => [row.paperWidth, row.columns, row.passed])).toEqual([
      ["58mm", 32, true],
      ["80mm", 48, true],
    ]);
    for (const row of matrix) {
      expect(row.asciiOk).toBe(true);
      expect(row.columnsOk).toBe(true);
      expect(row.qrOk).toBe(true);
      expect(row.cutOk).toBe(true);
      expect(row.drawerOk).toBe(true);
      expect(row.bytesLength).toBeGreaterThan(20);
      expect(row.previewText).toContain("Bismillah Store");
    }
  });
});

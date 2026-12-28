import {
  buildTestPrintBytes,
  emulateEscPos,
  type PaperWidth,
} from "../../../print-service/escpos.mjs";

/** Launch counter performance budgets (F1-14, REQUIREMENTS.md NFR-01). */
export const SCAN_TARGET_MS = 1000;
export const BILL_TARGET_MS = 3000;

export type CounterTimingResult = {
  scanMs: number;
  billMs: number;
  scanOk: boolean;
  billOk: boolean;
  passed: boolean;
};

/** Evaluates measured scan-to-cart and full-bill timings against NFR-01 budgets. */
export function evaluateCounterTiming(scanMs: number, billMs: number): CounterTimingResult {
  const scanOk = Number.isFinite(scanMs) && scanMs >= 0 && scanMs <= SCAN_TARGET_MS;
  const billOk = Number.isFinite(billMs) && billMs >= 0 && billMs <= BILL_TARGET_MS;
  return {
    scanMs,
    billMs,
    scanOk,
    billOk,
    passed: scanOk && billOk,
  };
}

export type WidthDiagnostic = {
  paperWidth: PaperWidth;
  columns: number;
  bytesLength: number;
  asciiOk: boolean;
  columnsOk: boolean;
  qrOk: boolean;
  cutOk: boolean;
  drawerOk: boolean;
  passed: boolean;
  previewText: string;
};

/**
 * Runs the D-059 ESC/POS emulator QA check for both 58 mm (32 cols) and 80 mm (48 cols):
 * printable English ASCII, strict column wrapping, native QR command, partial cut, and drawer kick.
 */
export function runHardwareDiagnosticMatrix(shopName?: string): WidthDiagnostic[] {
  const widths: PaperWidth[] = ["58mm", "80mm"];
  return widths.map((paperWidth) => {
    const bytes = buildTestPrintBytes({
      paperWidth,
      openDrawer: true,
      shopName: shopName || "POS Counter",
    });
    const out = emulateEscPos(bytes, paperWidth);
    const asciiOk = /^[\x20-\x7e\n]*$/.test(out.text);
    const columnsOk = out.lines.every(
      (line) => line.startsWith("[QR:") || line.length <= out.columns,
    );
    const qrOk = out.qrPayloads.includes("POS-TEST-OK");
    const cutOk = out.cutCount >= 1;
    const drawerOk = out.drawerKickCount >= 1;

    return {
      paperWidth: out.paperWidth,
      columns: out.columns,
      bytesLength: bytes.length,
      asciiOk,
      columnsOk,
      qrOk,
      cutOk,
      drawerOk,
      passed: asciiOk && columnsOk && qrOk && cutOk && drawerOk,
      previewText: out.text,
    };
  });
}

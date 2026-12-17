import type { components } from "../../contracts/schema";

export type ReceiptOut = components["schemas"]["ReceiptOut"];
export type PaperWidth = "58mm" | "80mm";

export interface BuildReceiptOptions {
  paperWidth?: PaperWidth | string;
  openDrawer?: boolean;
  cut?: boolean;
}

export interface TestPrintOptions {
  paperWidth?: PaperWidth | string;
  openDrawer?: boolean;
  shopName?: string;
  timestamp?: string;
}

export interface EmulatedReceipt {
  paperWidth: PaperWidth;
  columns: number;
  lines: string[];
  text: string;
  qrPayloads: string[];
  cutCount: number;
  drawerKickCount: number;
  byteLength: number;
}

export declare const PAPER_COLUMNS: Record<PaperWidth, number>;
export declare const COMMANDS: {
  readonly INIT: readonly number[];
  readonly ALIGN_LEFT: readonly number[];
  readonly ALIGN_CENTER: readonly number[];
  readonly ALIGN_RIGHT: readonly number[];
  readonly BOLD_ON: readonly number[];
  readonly BOLD_OFF: readonly number[];
  readonly SIZE_NORMAL: readonly number[];
  readonly SIZE_DOUBLE_HEIGHT: readonly number[];
  readonly CUT_PARTIAL: readonly number[];
  readonly DRAWER_KICK: readonly number[];
};

export declare function normalizePaperWidth(width?: string): PaperWidth;
export declare function columnsForWidth(width?: string): number;
export declare function toPrintableAscii(value: unknown): string;
export declare function buildQrCommands(payload: string): number[];
export declare function buildDrawerKickBytes(): Uint8Array;
export declare function buildReceiptBytes(
  receipt: ReceiptOut,
  options?: BuildReceiptOptions,
): Uint8Array;
export declare function buildTestPrintBytes(options?: TestPrintOptions): Uint8Array;
export declare function emulateEscPos(
  bytes: Uint8Array | number[],
  paperWidth?: PaperWidth | string,
): EmulatedReceipt;

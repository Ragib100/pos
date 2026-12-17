import { api, call } from "@/lib/api/client";
import type { components } from "@contracts/schema";

import {
  buildReceiptBytes,
  emulateEscPos,
  normalizePaperWidth,
  type PaperWidth,
} from "../../../print-service/escpos.mjs";
import {
  isServiceConfigured,
  loadHardwareSettings,
  type HardwareSettings,
} from "./device-settings";

export type ReceiptOut = components["schemas"]["ReceiptOut"];
export type PrintedOut = components["schemas"]["PrintedOut"];

export type ServiceTarget = {
  type: "emulator" | "network" | "usb";
  host?: string;
  port?: number;
  devicePath?: string;
};

export type ServicePrintResult = {
  ok: boolean;
  transport: string;
  text?: string;
  lines?: string[];
  qrPayloads?: string[];
  cutCount?: number;
  drawerKickCount?: number;
  byteLength?: number;
  error?: string;
};

export type PrintSaleResult = {
  receipt: ReceiptOut;
  printed: PrintedOut | null;
  transport: "service" | "browser";
  previewText: string;
  cutCount: number;
  drawerKickCount: number;
};

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function buildTarget(settings: HardwareSettings): ServiceTarget {
  if (settings.targetType === "network") {
    return {
      type: "network",
      host: settings.networkHost.trim(),
      port: settings.networkPort || 9100,
    };
  }
  if (settings.targetType === "usb") {
    return {
      type: "usb",
      devicePath: settings.usbDevice.trim(),
    };
  }
  return { type: "emulator" };
}

async function serviceFetch<T>(
  settings: HardwareSettings,
  path: string,
  init: RequestInit = {},
  timeoutMs = 3500,
): Promise<T> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (settings.pairingToken.trim()) {
      headers["X-Print-Token"] = settings.pairingToken.trim();
    }
    const response = await globalThis.fetch(`${normalizeBaseUrl(settings.serviceUrl)}${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
      signal: controller.signal,
    });
    const body = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) {
      throw new Error(body.error || `Print service returned ${response.status}`);
    }
    return body;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function checkServiceHealth(
  settings: HardwareSettings,
): Promise<{ ok: boolean; version: string }> {
  return serviceFetch<{ ok: boolean; version: string }>(settings, "/health", { method: "GET" });
}

export async function printReceiptToService(
  settings: HardwareSettings,
  receipt: ReceiptOut,
  options: { openDrawer?: boolean; paperWidth?: PaperWidth } = {},
): Promise<ServicePrintResult> {
  const paperWidth =
    options.paperWidth ??
    (receipt.template.paper_width
      ? normalizePaperWidth(receipt.template.paper_width)
      : settings.paperWidth);
  return serviceFetch<ServicePrintResult>(settings, "/print/receipt", {
    method: "POST",
    body: JSON.stringify({
      receipt,
      paperWidth,
      openDrawer: Boolean(options.openDrawer),
      cut: true,
      target: buildTarget(settings),
    }),
  });
}

export async function printTestToService(
  settings: HardwareSettings,
  options: { openDrawer?: boolean; shopName?: string } = {},
): Promise<ServicePrintResult> {
  return serviceFetch<ServicePrintResult>(settings, "/print/test", {
    method: "POST",
    body: JSON.stringify({
      paperWidth: settings.paperWidth,
      openDrawer: Boolean(options.openDrawer),
      shopName: options.shopName,
      target: buildTarget(settings),
    }),
  });
}

export async function openCashDrawer(settings: HardwareSettings): Promise<ServicePrintResult> {
  return serviceFetch<ServicePrintResult>(settings, "/drawer/open", {
    method: "POST",
    body: JSON.stringify({ target: buildTarget(settings) }),
  });
}

/** Fetches receipt data in English (`receipts.get`, D-040). */
export function fetchSaleReceipt(saleId: string): Promise<ReceiptOut> {
  return call(
    api.GET("/api/v1/sales/{sale_id}/receipt", {
      params: { path: { sale_id: saleId }, query: { lang: "en" } },
    }),
  );
}

/** Records that a copy was printed so subsequent copies are marked duplicate (`receipts.printed`). */
export function markReceiptPrinted(saleId: string): Promise<PrintedOut> {
  return call(
    api.POST("/api/v1/sales/{sale_id}/receipt/printed", {
      params: { path: { sale_id: saleId } },
    }),
  );
}

/**
 * End-to-end receipt print flow (PG-40, PG-41, PG-47):
 * 1. `receipts.get` (lang=en, D-040)
 * 2. Sends ESC/POS commands to the local print service when configured, or falls back to browser print.
 * 3. Calls `receipts.printed` so later reprints carry `is_duplicate: true`.
 */
export async function printSaleReceipt(
  saleId: string,
  options: {
    settings?: HardwareSettings;
    onBrowserPrint?: (receipt: ReceiptOut) => void;
    allowDrawer?: boolean;
  } = {},
): Promise<PrintSaleResult> {
  const settings = options.settings ?? loadHardwareSettings();
  const receipt = await fetchSaleReceipt(saleId);
  const paperWidth: PaperWidth = receipt.template.paper_width
    ? normalizePaperWidth(receipt.template.paper_width)
    : settings.paperWidth;
  const hasCash = receipt.payments.some((p) => p.method === "cash");
  const openDrawer =
    Boolean(options.allowDrawer) && settings.openDrawerOnCash && hasCash && !receipt.is_duplicate;

  if (isServiceConfigured(settings)) {
    try {
      const result = await printReceiptToService(settings, receipt, {
        paperWidth,
        openDrawer,
      });
      const printed = await markReceiptPrinted(saleId);
      const localEmulated =
        result.text !== undefined
          ? {
              text: result.text,
              cutCount: result.cutCount ?? 1,
              drawerKickCount: result.drawerKickCount ?? (openDrawer ? 1 : 0),
            }
          : emulateEscPos(buildReceiptBytes(receipt, { paperWidth, openDrawer }), paperWidth);
      return {
        receipt,
        printed,
        transport: "service",
        previewText: localEmulated.text,
        cutCount: localEmulated.cutCount,
        drawerKickCount: localEmulated.drawerKickCount,
      };
    } catch {
      // Fall back to browser print when the local print service is unreachable (D-027).
    }
  }

  const emulated = emulateEscPos(
    buildReceiptBytes(receipt, { paperWidth, openDrawer: false }),
    paperWidth,
  );
  options.onBrowserPrint?.(receipt);
  const printed = await markReceiptPrinted(saleId);
  return {
    receipt,
    printed,
    transport: "browser",
    previewText: emulated.text,
    cutCount: emulated.cutCount,
    drawerKickCount: 0,
  };
}

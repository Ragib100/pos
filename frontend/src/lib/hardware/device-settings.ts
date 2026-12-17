import type { PaperWidth } from "../../../print-service/escpos.mjs";

export type PrintTransportMode = "service" | "browser";
export type PrinterTargetType = "emulator" | "network" | "usb";

export type HardwareSettings = {
  /** "service" sends ESC/POS to the local print service; "browser" uses window.print(). */
  mode: PrintTransportMode;
  serviceUrl: string;
  pairingToken: string;
  paperWidth: PaperWidth;
  targetType: PrinterTargetType;
  networkHost: string;
  networkPort: number;
  usbDevice: string;
  autoPrint: boolean;
  openDrawerOnCash: boolean;
};

export const HARDWARE_STORAGE_KEY = "pos:hardware:v1";

export const DEFAULT_HARDWARE_SETTINGS: HardwareSettings = {
  mode: "service",
  serviceUrl: "http://127.0.0.1:19100",
  pairingToken: "",
  paperWidth: "80mm",
  targetType: "emulator",
  networkHost: "",
  networkPort: 9100,
  usbDevice: "",
  autoPrint: true,
  openDrawerOnCash: true,
};

/** Loads per-device hardware settings from localStorage (PG-43: kept on this device only). */
export function loadHardwareSettings(): HardwareSettings {
  if (typeof window === "undefined") return { ...DEFAULT_HARDWARE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(HARDWARE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HARDWARE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<HardwareSettings>;
    return {
      ...DEFAULT_HARDWARE_SETTINGS,
      ...parsed,
      paperWidth: parsed.paperWidth === "58mm" ? "58mm" : "80mm",
      mode: parsed.mode === "browser" ? "browser" : "service",
      targetType:
        parsed.targetType === "network" || parsed.targetType === "usb"
          ? parsed.targetType
          : "emulator",
      networkPort:
        typeof parsed.networkPort === "number" && parsed.networkPort > 0
          ? parsed.networkPort
          : 9100,
    };
  } catch {
    return { ...DEFAULT_HARDWARE_SETTINGS };
  }
}

export function saveHardwareSettings(settings: HardwareSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(HARDWARE_STORAGE_KEY, JSON.stringify(settings));
}

export function isServiceConfigured(settings: HardwareSettings): boolean {
  return (
    settings.mode === "service" &&
    Boolean(settings.serviceUrl.trim()) &&
    Boolean(settings.pairingToken.trim())
  );
}

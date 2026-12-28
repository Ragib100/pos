# POS Hardware Compatibility & QA Guide

References: `D-027` (delivery format and receipt printing, gate G5), `D-040` (English thermal text at launch), `D-046` (weighing-scale barcodes), `D-059` (real-printer verification in M14), `D-065` (print service, Android relay, labels and scales).

---

## 1. Architecture Summary

- **Delivery (`D-027`)**: Installable web app (PWA, `/manifest.webmanifest`) running in Chromium / Edge on Windows desktops and Chrome on Android tablets.
- **Local ESC/POS Print Service (`frontend/print-service/`)**:
  - Listens on `127.0.0.1` only (`server.mjs`), enforces origin allow-list + `X-Print-Token` device pairing, supports `emulator`, `network` (RAW TCP port 9100), and `usb` (Windows shared printer / USB device path) targets, includes a Windows startup installer (`install-windows.ps1`) and GitHub Releases updater (`updater.mjs`).
  - **Android tablets (`D-065`)**: print to LAN receipt printers by pointing PG-43 (`/pos/settings/hardware`) at the shop's Windows PC running the print service as a relay. Bluetooth printing is post-launch.
  - **Browser fallback**: if the local print service is unavailable or unconfigured, receipts fall back to clean browser printing (`window.print()`) with 58 mm / 80 mm print stylesheets. Note that plain browser printing cannot kick a cash drawer or trigger a partial cut reliably.

---

## 2. Verified ESC/POS Command Subset (`frontend/print-service/escpos.mjs`)

All ESC/POS byte generation lives in a single module (`frontend/print-service/escpos.mjs`) targeting the standard Epson / Xprinter / Rongta subset:

| Capability | ESC/POS Command | 58 mm (32 cols) | 80 mm (48 cols) | Automated Emulator QA |
|---|---|---|---|---|
| Printer reset | `ESC @` (`1B 40`) | Verified | Verified | Pass (`escpos.test.ts`, `perf.test.ts`, PG-43 QA) |
| Alignment (L/C/R) | `ESC a n` (`1B 61 00/01/02`) | Verified | Verified | Pass |
| Bold & double height | `ESC E n`, `GS ! n` | Verified | Verified | Pass |
| Printable English ASCII (`D-040`) | `0x20–0x7E`, `৳` → `Tk ` | <= 32 chars/line | <= 48 chars/line | Pass |
| Native QR code | `GS ( k` (Model 2, size 5, EC level M) | Verified | Verified | Pass (`POS-TEST-OK` & bill QR payload) |
| Logo raster | `GS v 0` (when logo configured & supported) | Supported | Supported | Verify per physical model below |
| Partial paper cut | `GS V 66 0` (`1D 56 42 00`) | Verified | Verified | Pass (`cutCount === 1`) |
| Cash drawer kick (Pin 2) | `ESC p 0 25 250` (`1B 70 00 19 FA`) | Verified | Verified | Pass (`drawerKickCount === 1`) |

---

## 3. Tested & Supported Hardware Matrix (`D-059`, `D-065`)

### 3.1 Thermal Receipt Printers (58 mm & 80 mm)

> **Status key:** `Emulator Verified` = automated unit + PG-43 diagnostic pass against `escpos.mjs` emulator. Physical unit field sign-off is recorded on staging commissioning before production rollout (`D-059`). If a real printer fails text, QR, logo, cut or drawer kick, fall back to browser printing for that shop and revisit `D-027`.

| Category | Reference Models (BD Market) | Paper Width | Connection | Emulator QA | Physical Sign-off Checklist (`D-059`) |
|---|---|---|---|---|---|
| 80 mm LAN / USB | Xprinter XP-N160II / XP-Q200, Rongta RP326, Epson TM-T82III | 80 mm (48 cols) | USB / LAN `:9100` | Pass | [ ] Text  [ ] QR  [ ] Logo  [ ] Cut  [ ] Drawer |
| 58 mm USB | Xprinter XP-58IIH, Rongta RP58 | 58 mm (32 cols) | USB | Pass | [ ] Text  [ ] QR  [ ] Logo  [ ] Cut (if cutter)  [ ] Drawer |

### 3.2 Cash Drawers

- **Interface**: Standard RJ-11 / RJ-12 12V/24V drawer connected to the receipt printer's DK port (Pin 2 kick via `ESC p 0 25 250`).
- **Counter controls**:
  - Automatic kick on cash sale completion when **Open cash drawer on cash sales** is ticked in PG-43.
  - Manual kick button on PG-43 (`Open drawer`) and on completed receipt preview.

### 3.3 Barcode Scanners

- **Interface**: USB HID or Bluetooth keyboard-wedge 1D/2D scanners (e.g. Honeywell Voyager 1250g/1470g, Zebra/Symbol LS2208, generic USB HID laser/CCD scanners) configured with trailing `Enter` (`CR`).
- **Verified behaviour (`scanner.test.ts`, `pos-lookup.spec.ts`, `counter-qa.spec.ts`)**:
  - Rapid keystroke burst detection (`< 50 ms` inter-key interval) verified on PG-43 scanner test.
  - Bangla keyboard digits (`০-৯`) automatically normalized to ASCII (`0-9`) before barcode lookup.
  - Unknown barcodes show an inline alert and select the box text so the next scan overwrites cleanly.
  - Multi-variant barcodes open the variant picker directly when `enabled_modules.variants` is on (`F1-13`).

### 3.4 Weighing Scales (`D-046`, `D-065`)

- **Launch policy**: Label-printing scales outputting EAN-13 variable weight or price barcodes (e.g. Rongta RLS1000, Digi SM-100, Mettler Toledo bCom), or manual weight entry in PG-40's `WeightPromptDialog`. Direct serial/USB live scale polling is post-launch.
- **Verified behaviour (`scanner.test.ts`, `pos-presets.spec.ts`, `receipt-hardware.spec.ts`)**:
  - Configurable 2-digit prefix (excluding in-store `20`), PLU digit length, weight/price value digits (`item_digits + value_digits === 10`), and EAN-13 check digit.
  - Scanned scale labels add directly to the cart with exact 3-decimal kg weight and `"Weight from the scale label"` badge without opening the weight prompt.

### 3.5 Barcode Label Printers (`PG-25`, `D-065`)

- **Method**: Browser PDF print sheet (`.print-area.print-sheet`) rendering pure SVG **EAN-13** and **Code 128B** barcodes (`barcode-svg.ts`).
- **Verified templates**: `50 × 25 mm` thermal roll, `38 × 25 mm` thermal roll, and `A4` multi-column sticker sheet (`receipt-labels.spec.ts`).

---

## 4. Counter Performance, Power-Cut & Usability QA (`F1-14`)

Verified automatically in `frontend/e2e/counter-qa.spec.ts` and `frontend/src/lib/terminal/perf.test.ts`:

| Check | Requirement | Target / Rule | Verification |
|---|---|---|---|
| Barcode scan to priced cart | `NFR-01` / `F1-14` | `< 1,000 ms` | Zero-delay first-scan `sales.preview` + Playwright timing assertion |
| Full bill completion | `NFR-01` / `F1-14` | `< 3,000 ms` | Scan → Pay → `sales.create` Playwright timing assertion |
| Draft persistence & power cut | `NFR-04` / `FR-S-13` | Survives refresh/crash | IndexedDB (`pos-drafts`) restores lines, discount, customer & `client_request_id` after abrupt reload |
| Idempotent retry after drop | `D-032` | Single bill created | Network 503 on first `sales.create` retries with the exact same `client_request_id` |
| Touch target sizing | `D-023` | `>= 48 px` height | Primary counter buttons, cart `−`/`+`/remove (`size="icon-touch"`), and toolbar controls verified `>= 48 px` |
| Keyboard-only checkout | `FR-S-12` | Full sale without mouse | `F3` scan → `F2` discount → `F9` pay → `Enter` complete → `Esc` close verified in Playwright |

---

## 5. Field Commissioning Steps (Per Terminal)

1. Install the Windows local print service (`frontend/print-service/install-windows.ps1`) and copy its generated pairing token.
2. Open `/pos/settings/hardware` (PG-43) on the terminal, select `Local print service`, enter the pairing token and printer target (USB path or LAN IP `:9100`), and click **Save**.
3. Click **Check connection**, then **Run 58 mm & 80 mm check**, then **Test print** and **Open drawer**.
4. Scan one standard product barcode and (for grocery) one weighing-scale label in the PG-43 scanner test box to confirm hardware detection and PLU/weight decoding.
5. Record the physical printer, scanner and scale model in section 3 above and tick the physical sign-off checkboxes. If a printer fails ESC/POS output, switch that register to **Browser print** fallback and log the model for `D-027` review.

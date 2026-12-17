import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_HARDWARE_SETTINGS } from "./device-settings";
import { printSaleReceipt } from "./print-client";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const RECEIPT = {
  shop: {
    name: "Demo Grocery",
    name_bn: "",
    bin_number: "000123456-0101",
    phone: "",
    email: "",
    address: "Dhaka",
    vat_regime: "standard",
  },
  branch: { name: "Mirpur", name_bn: "", bin_number: "", phone: "", email: "", address: "" },
  buyer: null,
  template: {
    paper_width: "80",
    header_text: "",
    footer_text: "",
    show_qr: true,
    logo_url: null,
    layout: {},
  },
  bill_no: "MIR-01-00005",
  status: "completed",
  sold_at: "2026-12-17T10:00:00+06:00",
  cashier_name: "Rahim",
  register_name: "Counter 1",
  customer: null,
  lines: [
    {
      name: "Miniket Rice",
      name_bn: "",
      quantity: "1",
      unit: "kg",
      unit_price: "78.00",
      discount: "0.00",
      sd_amount: "0.00",
      tax_rate_percent: "0.00",
      tax_amount: "0.00",
      line_total: "78.00",
    },
  ],
  totals: {
    subtotal: "78.00",
    discount_total: "0.00",
    sd_total: "0.00",
    tax_total: "0.00",
    service_charge: "0.00",
    grand_total: "78.00",
    paid_total: "78.00",
    due_amount: "0.00",
  },
  sd_total: "0.00",
  tax_breakdown: [],
  payments: [{ method: "cash", amount: "78.00", tendered: "100.00", transaction_ref: "" }],
  change_given: "22.00",
  qr_payload: "POS|MIR-01-00005",
  is_duplicate: false,
  print_count: 0,
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("printSaleReceipt", () => {
  it("fetches English receipt, sends to paired local print service with token, and marks printed", async () => {
    const serviceHeaders: Record<string, string>[] = [];
    const serviceBodies: unknown[] = [];
    let markedPrinted = 0;

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/api/v1/sales/s1/receipt/printed")) {
        markedPrinted += 1;
        return json({ print_count: 1, is_duplicate: false });
      }
      if (url.includes("/api/v1/sales/s1/receipt")) {
        return json(RECEIPT);
      }
      if (url === "http://127.0.0.1:19100/print/receipt") {
        serviceHeaders.push((init?.headers as Record<string, string>) ?? {});
        serviceBodies.push(JSON.parse(String(init?.body ?? "{}")));
        return json({
          ok: true,
          transport: "emulator",
          text: "Demo Grocery",
          cutCount: 1,
          drawerKickCount: 1,
        });
      }
      return json({}, 404);
    });

    const result = await printSaleReceipt("s1", {
      allowDrawer: true,
      settings: { ...DEFAULT_HARDWARE_SETTINGS, pairingToken: "tok-secret" },
    });

    expect(result.transport).toBe("service");
    expect(result.cutCount).toBe(1);
    expect(result.drawerKickCount).toBe(1);
    expect(markedPrinted).toBe(1);
    expect(serviceHeaders[0]["X-Print-Token"]).toBe("tok-secret");
    expect((serviceBodies[0] as { openDrawer: boolean }).openDrawer).toBe(true);
  });

  it("falls back to browser print when local service is unreachable and still calls receipts.printed", async () => {
    const onBrowserPrint = vi.fn();
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/api/v1/sales/s2/receipt/printed")) {
        return json({ print_count: 2, is_duplicate: true });
      }
      if (url.includes("/api/v1/sales/s2/receipt")) {
        return json({ ...RECEIPT, is_duplicate: true, print_count: 1 });
      }
      throw new Error("ECONNREFUSED");
    });

    const result = await printSaleReceipt("s2", {
      allowDrawer: false,
      onBrowserPrint,
      settings: { ...DEFAULT_HARDWARE_SETTINGS, pairingToken: "tok-secret" },
    });

    expect(result.transport).toBe("browser");
    expect(result.receipt.is_duplicate).toBe(true);
    expect(result.previewText).toContain("*** DUPLICATE COPY ***");
    expect(onBrowserPrint).toHaveBeenCalledTimes(1);
  });
});

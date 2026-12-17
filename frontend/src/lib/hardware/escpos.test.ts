import { describe, expect, it } from "vitest";

import {
  buildDrawerKickBytes,
  buildReceiptBytes,
  buildTestPrintBytes,
  emulateEscPos,
  type ReceiptOut,
} from "../../../print-service/escpos.mjs";

function sampleReceipt(overrides: Partial<ReceiptOut> = {}): ReceiptOut {
  return {
    shop: {
      name: "Demo Grocery",
      name_bn: "ডেমো মুদি দোকান",
      bin_number: "000123456-0101",
      phone: "+8801711000001",
      email: "shop@example.com",
      address: "House 12, Mirpur 10, Dhaka",
      vat_regime: "standard",
    },
    branch: {
      name: "Mirpur Branch",
      name_bn: "মিরপুর শাখা",
      bin_number: "",
      phone: "+8801711000002",
      email: "",
      address: "Mirpur 10, Dhaka",
    },
    buyer: null,
    template: {
      paper_width: "80",
      header_text: "Welcome to Demo Grocery",
      footer_text: "Thank you for shopping!",
      show_qr: true,
      logo_url: null,
      layout: {},
    },
    bill_no: "MIR-01-00042",
    status: "completed",
    sold_at: "2026-12-17T10:30:00+06:00",
    cashier_name: "Rahim Uddin",
    register_name: "Counter 1",
    customer: null,
    lines: [
      {
        name: "Miniket Rice",
        name_bn: "মিনিকেট চাল",
        quantity: "2.000",
        unit: "kg",
        unit_price: "78.00",
        discount: "6.00",
        sd_amount: "0.00",
        tax_rate_percent: "5.00",
        tax_amount: "7.50",
        line_total: "150.00",
      },
    ],
    totals: {
      subtotal: "156.00",
      discount_total: "6.00",
      sd_total: "0.00",
      tax_total: "8.00",
      service_charge: "0.00",
      grand_total: "158.00",
      paid_total: "158.00",
      due_amount: "0.00",
    },
    sd_total: "0.00",
    tax_breakdown: [{ rate: "5.00", taxable: "150.00", tax: "7.50" }],
    payments: [{ method: "cash", amount: "158.00", tendered: "200.00", transaction_ref: "" }],
    change_given: "42.00",
    qr_payload: "POS|MIR-01-00042|158.00",
    is_duplicate: false,
    print_count: 1,
    ...overrides,
  };
}

describe("ESC/POS encoder and emulator (D-040, D-059)", () => {
  it("renders an 80 mm English receipt with QR, cut, and cash drawer kick within 48 columns", () => {
    const bytes = buildReceiptBytes(sampleReceipt(), {
      paperWidth: "80",
      openDrawer: true,
      cut: true,
    });
    const out = emulateEscPos(bytes, "80mm");

    expect(out.paperWidth).toBe("80mm");
    expect(out.columns).toBe(48);
    expect(out.cutCount).toBe(1);
    expect(out.drawerKickCount).toBe(1);
    expect(out.qrPayloads).toEqual(["POS|MIR-01-00042|158.00"]);
    expect(out.text).toContain("Demo Grocery");
    expect(out.text).toContain("BIN: 000123456-0101");
    expect(out.text).toContain("Bill: MIR-01-00042");
    expect(out.text).toContain("Miniket Rice");
    expect(out.text).toContain("2 kg x 78.00");
    expect(out.text).toContain("TOTAL");
    expect(out.text).toContain("Tk 158.00");
    expect(out.text).toContain("Change");
    expect(out.text).toContain("42.00");
    expect(out.text).toContain("VAT 5.00% (on 150.00)");
    expect(out.text).toContain("Thank you for shopping!");
    for (const line of out.lines) {
      if (!line.startsWith("[QR:")) {
        expect(line.length).toBeLessThanOrEqual(48);
      }
    }
  });

  it("renders a 58 mm receipt strictly within 32 columns with Mushak 6.3, duplicate and void markers", () => {
    const receipt = sampleReceipt({
      template: {
        paper_width: "58",
        header_text: "",
        footer_text: "",
        show_qr: false,
        logo_url: null,
        layout: {},
      },
      buyer: { name: "Padma Traders", address: "Dhaka", bin: "000999888-0101" },
      is_duplicate: true,
      status: "voided",
      qr_payload: null,
    });
    const bytes = buildReceiptBytes(receipt, { paperWidth: "58", openDrawer: false });
    const out = emulateEscPos(bytes, "58mm");

    expect(out.paperWidth).toBe("58mm");
    expect(out.columns).toBe(32);
    expect(out.cutCount).toBe(1);
    expect(out.drawerKickCount).toBe(0);
    expect(out.qrPayloads).toEqual([]);
    expect(out.text).toContain("TAX INVOICE (MUSHAK 6.3)");
    expect(out.text).toContain("*** DUPLICATE COPY ***");
    expect(out.text).toContain("*** VOIDED ***");
    expect(out.text).toContain("Buyer: Padma Traders");
    expect(out.text).toContain("Buyer BIN: 000999888-0101");
    for (const line of out.lines) {
      expect(line.length).toBeLessThanOrEqual(32);
    }
  });

  it("builds standalone drawer kick and diagnostic test print bytes", () => {
    const kick = emulateEscPos(buildDrawerKickBytes(), "80mm");
    expect(kick.drawerKickCount).toBe(1);
    expect(kick.cutCount).toBe(0);

    const test58 = emulateEscPos(
      buildTestPrintBytes({ paperWidth: "58mm", openDrawer: true }),
      "58mm",
    );
    expect(test58.paperWidth).toBe("58mm");
    expect(test58.cutCount).toBe(1);
    expect(test58.drawerKickCount).toBe(1);
    expect(test58.qrPayloads).toEqual(["POS-TEST-OK"]);
  });
});

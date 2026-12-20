import { describe, expect, it } from "vitest";

import { pickFromSearch } from "@/lib/catalog/lookup";
import { addPickedToCart, emptyPosDraft, type PaymentMethodOut } from "@/lib/terminal/pos-cart";
import { makeLookupItem } from "@/test/fixtures";

import {
  buildReturnLineDrafts,
  estimateReturnLineAmount,
  estimateReturnTotal,
  exchangeDifference,
  formatSlipText,
  returnsTotals,
  toReturnCreateBody,
  validateReturnLines,
  type ReturnSummaryOut,
  type SlipOut,
} from "./returns";

const CASH: PaymentMethodOut = {
  id: "pm-cash",
  code: "cash",
  name: "Cash",
  name_bn: "নগদ",
  requires_reference: false,
  is_active: true,
};

describe("returns calculations and payload builders", () => {
  it("estimates line and total refund amounts with exact decimal arithmetic", () => {
    expect(estimateReturnLineAmount("1.500", "75.00")).toBe("112.50");
    expect(estimateReturnLineAmount("0.333", "100.00")).toBe("33.30");
    expect(estimateReturnLineAmount("0", "100.00")).toBe("0.00");

    const drafts = buildReturnLineDrafts([
      {
        sale_item_id: "si-1",
        name: "Rice",
        sold_qty: "3.000",
        returned_qty: "1.000",
        returnable_qty: "2.000",
        unit_price: "78.50",
      },
      {
        sale_item_id: "si-2",
        name: "Oil",
        sold_qty: "2.000",
        returned_qty: "0.000",
        returnable_qty: "2.000",
        unit_price: "150.00",
      },
    ]);
    drafts[0].quantity = "1.5";
    drafts[1].quantity = "1";
    expect(estimateReturnTotal(drafts)).toBe("267.75");
  });

  it("validates return quantities against returnable_qty", () => {
    const drafts = buildReturnLineDrafts([
      {
        sale_item_id: "si-1",
        name: "Rice",
        sold_qty: "2.000",
        returned_qty: "1.000",
        returnable_qty: "1.000",
        unit_price: "80.00",
      },
    ]);
    drafts[0].quantity = "1.5";
    expect(validateReturnLines(drafts)).toEqual({ selected: [], exceededIds: ["si-1"] });

    drafts[0].quantity = "1";
    drafts[0].condition = "damaged";
    expect(validateReturnLines(drafts)).toEqual({
      selected: [{ sale_item_id: "si-1", quantity: "1", item_condition: "damaged" }],
      exceededIds: [],
    });
  });

  it("builds exchange return body with difference payment when replacement costs more", () => {
    expect(exchangeDifference("200.00", "120.00")).toBe("80.00");
    expect(exchangeDifference("90.00", "120.00")).toBe("-30.00");

    const draft = addPickedToCart(
      emptyPosDraft("ex-req-1"),
      pickFromSearch(makeLookupItem({ variant_id: "v-oil", price: "200.00" })),
    ).draft;
    const methodsById = new Map([[CASH.id, CASH]]);

    const body = toReturnCreateBody({
      clientRequestId: "ret-req-1",
      sale: { id: "sale-1", customer: { id: "cust-1", name: "Karim" } },
      lines: [{ sale_item_id: "si-1", quantity: "1", item_condition: "good" }],
      refundType: "exchange",
      cashMethodId: CASH.id,
      reason: "Size swap",
      approvalId: "appr-1",
      exchange: {
        clientRequestId: draft.clientRequestId,
        lines: draft.lines,
        paymentLines: [
          {
            id: "p1",
            methodId: CASH.id,
            amount: "80.00",
            tendered: "100.00",
            transactionRef: "",
            confirmed: false,
          },
        ],
        methodsById,
      },
    });

    expect(body).toEqual({
      client_request_id: "ret-req-1",
      sale_id: "sale-1",
      lines: [{ sale_item_id: "si-1", quantity: "1", item_condition: "good" }],
      refund_type: "exchange",
      reason: "Size swap",
      approval_id: "appr-1",
      exchange_sale: {
        client_request_id: "ex-req-1",
        status: "completed",
        customer_id: "cust-1",
        lines: [{ variant_id: "v-oil", unit_id: "u-kg", quantity: "1" }],
        payments: [
          { payment_method_id: "pm-cash", amount: "80.00", tendered: "100.00", confirmed: false },
        ],
      },
    });
  });

  it("formats a Mushak 6.7 credit note slip in English (D-059, D-060)", () => {
    const slip: SlipOut = {
      shop: {
        name: "Bismillah Store",
        name_bn: "বিসমিল্লাহ",
        bin_number: "001234567-0101",
        phone: "01700000000",
        email: "shop@example.com",
        address: "Mirpur 10",
        vat_regime: "standard",
      },
      branch: {
        name: "Mirpur",
        name_bn: "মিরপুর",
        bin_number: "001234567-0101",
        address: "Mirpur 10",
        phone: "01700000000",
        email: "",
      },
      buyer: { name: "Acme Ltd", address: "Dhaka", bin: "009876543-0101" },
      return_no: "RET-0001",
      credit_note_no: "CN-0001",
      bill_no: "C1-00010",
      sold_at: "2026-12-10T10:00:00Z",
      returned_at: "2026-12-20T12:00:00Z",
      processed_by_name: "Rahim",
      register_name: "Counter 1",
      lines: [
        {
          name: "Miniket Rice",
          name_bn: "মিনিকেট চাল",
          quantity: "1.000",
          unit: "kg",
          unit_price: "100.00",
          item_condition: "damaged",
          sd_amount: "0.00",
          tax_rate_percent: "15.00",
          tax_amount: "15.00",
          refund_amount: "115.00",
        },
      ],
      sd_total: "0.00",
      tax_total: "15.00",
      refund_total: "115.00",
      refund_type: "cash_back",
      paid_out: "115.00",
      exchange_bill_no: null,
      reason: "Damaged pack",
    };

    const text = formatSlipText(slip);
    expect(text).toContain("CREDIT NOTE (MUSHAK 6.7)");
    expect(text).toContain("CN-0001");
    expect(text).toContain("Buyer BIN: 009876543-0101");
    expect(text).toContain("Tk 115.00");
  });

  it("aggregates return totals and refund type counts exactly", () => {
    const rows: ReturnSummaryOut[] = [
      {
        id: "r1",
        return_no: "RET-1",
        credit_note_no: null,
        sale_id: "s1",
        bill_no: "B-1",
        refund_total: "120.50",
        refund_type: "cash_back",
        processed_by: { id: "u1", name: "Rahim" },
        created_at: "2026-12-20T10:00:00Z",
      },
      {
        id: "r2",
        return_no: "RET-2",
        credit_note_no: "CN-1",
        sale_id: "s2",
        bill_no: "B-2",
        refund_total: "79.50",
        refund_type: "exchange",
        processed_by: { id: "u1", name: "Rahim" },
        created_at: "2026-12-20T11:00:00Z",
      },
    ];
    expect(returnsTotals(rows)).toEqual({
      count: 2,
      refundTotal: "200.00",
      cashBackCount: 1,
      storeCreditCount: 0,
      exchangeCount: 1,
    });
  });
});

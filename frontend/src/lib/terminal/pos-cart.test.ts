import { describe, expect, it } from "vitest";

import { pickFromBarcode, pickFromSearch } from "@/lib/catalog/lookup";
import { makeLookupItem } from "@/test/fixtures";

import {
  addMoney,
  addPickedToCart,
  addQuantity,
  compareMoney,
  counterPaymentMethods,
  draftFromHeldSale,
  emptyPosDraft,
  lineUnits,
  multiplyPriceQuantity,
  removeCartLine,
  subMoney,
  subQuantity,
  summarizePayments,
  todayInTimeZone,
  toPaymentsIn,
  toPreviewBody,
  toSaleCreateBody,
  toSaleUpdateBody,
  updateCartLine,
  type PaymentLineDraft,
  type PaymentMethodOut,
  type SaleOut,
} from "./pos-cart";

const CASH: PaymentMethodOut = {
  id: "pm-cash",
  code: "cash",
  name: "Cash",
  name_bn: "নগদ",
  requires_reference: false,
  is_active: true,
};

const BKASH: PaymentMethodOut = {
  id: "pm-bkash",
  code: "bkash",
  name: "bKash",
  name_bn: "বিকাশ",
  requires_reference: true,
  is_active: true,
};

const CREDIT: PaymentMethodOut = {
  id: "pm-credit",
  code: "credit",
  name: "Credit",
  name_bn: "বাকি",
  requires_reference: false,
  is_active: true,
};

const GIFT_CARD: PaymentMethodOut = {
  id: "pm-gc",
  code: "gift_card",
  name: "Gift card",
  name_bn: "গিফট কার্ড",
  requires_reference: false,
  is_active: true,
};

const LOYALTY: PaymentMethodOut = {
  id: "pm-loyalty",
  code: "loyalty",
  name: "Loyalty points",
  name_bn: "লয়্যালটি পয়েন্ট",
  requires_reference: false,
  is_active: true,
};

const STORE_CREDIT: PaymentMethodOut = {
  id: "pm-sc",
  code: "store_credit",
  name: "Store credit",
  name_bn: "স্টোর ক্রেডিট",
  requires_reference: false,
  is_active: true,
};

const methodsById = new Map<string, PaymentMethodOut>([
  [CASH.id, CASH],
  [BKASH.id, BKASH],
  [CREDIT.id, CREDIT],
  [GIFT_CARD.id, GIFT_CARD],
  [LOYALTY.id, LOYALTY],
  [STORE_CREDIT.id, STORE_CREDIT],
]);

describe("exact decimal helpers", () => {
  it("adds and subtracts money without floating-point drift", () => {
    expect(addMoney("0.10", "0.20")).toBe("0.30");
    expect(subMoney("100.00", "33.33")).toBe("66.67");
    expect(subMoney("50.00", "75.25")).toBe("-25.25");
    expect(compareMoney("12.50", "12.5")).toBe(0);
    expect(compareMoney("12.49", "12.50")).toBe(-1);
    expect(compareMoney("12.51", "12.50")).toBe(1);
  });

  it("adds and subtracts 3-decimal quantities cleanly", () => {
    expect(addQuantity("0.750", "0.250")).toBe("1");
    expect(addQuantity("1", "0.125")).toBe("1.125");
    expect(subQuantity("2", "1")).toBe("1");
    expect(subQuantity("1", "1")).toBe("0");
  });
});

describe("cart reducers and payloads", () => {
  const rice = makeLookupItem();
  const sackRice = makeLookupItem({
    units: [
      {
        unit_id: "u-sack",
        code: "sack",
        allows_decimal: false,
        factor_to_base: "25.000",
        price: "1900.00",
      },
    ],
    barcode_unit_id: "u-sack",
  });

  it("merges repeated scans of the same unmodified non-weighted item", () => {
    const start = emptyPosDraft("req-1");
    const first = addPickedToCart(start, pickFromSearch(rice));
    const second = addPickedToCart(first.draft, pickFromSearch(rice));

    expect(second.draft.lines).toHaveLength(1);
    expect(second.draft.lines[0].quantity).toBe("2");
    expect(second.selectedLineId).toBe(first.selectedLineId);
  });

  it("keeps separate lines for different pack units or weighted scale labels", () => {
    const weighed = makeLookupItem({ is_weighted: true, scale_quantity: "0.750" });
    let draft = emptyPosDraft("req-2");
    draft = addPickedToCart(draft, pickFromSearch(sackRice)).draft;
    draft = addPickedToCart(draft, pickFromBarcode(sackRice)).draft;
    draft = addPickedToCart(draft, pickFromBarcode(weighed)).draft;

    expect(draft.lines).toHaveLength(3);
    expect(draft.lines[0].unitId).toBe("u-kg");
    expect(draft.lines[1].unitId).toBe("u-sack");
    expect(draft.lines[2].quantity).toBe("0.75");
    expect(lineUnits(sackRice)).toHaveLength(2);
  });

  it("builds preview and create payloads with optional buyer, batch and discounts", () => {
    const napa = makeLookupItem({ variant_id: "v-napa", track_batches: true });
    let draft = emptyPosDraft("req-3");
    const added = addPickedToCart(draft, pickFromSearch(napa));
    draft = updateCartLine(added.draft, added.selectedLineId, {
      quantity: "3",
      batchId: "b-1",
      discount: { type: "percent", value: "5" },
      unitPriceOverride: "12.5",
    });
    draft = {
      ...draft,
      billDiscount: { type: "amount", value: "10" },
      buyer: { name: "Acme Ltd", address: "Dhaka", bin: "000999888-0101" },
      note: "Urgent",
    };

    expect(toPreviewBody(draft)).toEqual({
      lines: [
        {
          variant_id: "v-napa",
          unit_id: "u-kg",
          quantity: "3",
          batch_id: "b-1",
          discount: { type: "percent", value: "5.00" },
          unit_price: "12.50",
        },
      ],
      bill_discount: { type: "amount", value: "10.00" },
    });

    expect(toSaleCreateBody(draft, "held")).toEqual({
      client_request_id: "req-3",
      status: "held",
      lines: [
        {
          variant_id: "v-napa",
          unit_id: "u-kg",
          quantity: "3",
          batch_id: "b-1",
          discount: { type: "percent", value: "5.00" },
          unit_price: "12.50",
        },
      ],
      bill_discount: { type: "amount", value: "10.00" },
      buyer: { name: "Acme Ltd", address: "Dhaka", bin: "000999888-0101" },
      note: "Urgent",
    });

    const removed = removeCartLine(draft, added.selectedLineId);
    expect(removed.lines).toHaveLength(0);
  });

  it("reconstructs a draft from a recalled held sale and tracks edits", () => {
    const held: SaleOut = {
      id: "sale-held-1",
      bill_no: null,
      status: "held",
      branch: { id: "b1", name: "Mirpur" },
      register: { id: "r1", name: "Counter 1" },
      shift_id: "sh1",
      cashier: { id: "u1", name: "Rahim" },
      customer: null,
      lines: [
        {
          id: "sl-1",
          variant_id: "v-rice",
          name: "Miniket Rice",
          name_bn: "মিনিকেট চাল",
          sku: "RICE-1KG",
          unit: { id: "u-kg", code: "kg" },
          quantity: "2.000",
          unit_price: "78.00",
          discount_amount: "0.00",
          tax_type: "exempt",
          sd_percent: "0.00",
          sd_amount: "0.00",
          tax_rate_percent: "0.00",
          tax_amount: "0.00",
          line_total: "156.00",
          promotions: [],
          batch: null,
        },
      ],
      subtotal: "156.00",
      discount_total: "0.00",
      sd_total: "0.00",
      tax_total: "0.00",
      service_charge: "0.00",
      grand_total: "156.00",
      paid_total: "0.00",
      change_given: "0.00",
      due_amount: "0.00",
      payments: [],
      coupon_code: null,
      promotions: [],
      buyer: { name: "Karim", address: "Mirpur", bin: "123456" },
      print_count: 0,
      note: "Waiting for customer",
      sold_at: null,
      voided_by: null,
      voided_at: null,
      void_reason: "",
    };

    const recalled = draftFromHeldSale(held);
    expect(recalled.heldSaleId).toBe("sale-held-1");
    expect(recalled.heldDirty).toBe(false);
    expect(recalled.lines[0].quantity).toBe("2");
    expect(recalled.buyer.bin).toBe("123456");

    const edited = updateCartLine(recalled, "sl-1", { quantity: "3" });
    expect(edited.heldDirty).toBe(true);
    expect(toSaleUpdateBody(edited).lines[0].quantity).toBe("3");
  });
});

describe("payment summary and D-042 rules", () => {
  it("filters to M5 counter payment methods only", () => {
    expect(counterPaymentMethods([CASH, BKASH, CREDIT]).map((m) => m.code)).toEqual([
      "cash",
      "bkash",
    ]);
  });

  it("computes cash change and exact remaining balance", () => {
    const lines: PaymentLineDraft[] = [
      {
        id: "p1",
        methodId: CASH.id,
        amount: "156.00",
        tendered: "200.00",
        transactionRef: "",
        confirmed: false,
      },
    ];
    const summary = summarizePayments("156.00", lines, methodsById);
    expect(summary.canSubmit).toBe(true);
    expect(summary.remaining).toBe("0.00");
    expect(summary.changeGiven).toBe("44.00");
    expect(toPaymentsIn(lines, methodsById)).toEqual([
      {
        payment_method_id: "pm-cash",
        amount: "156.00",
        tendered: "200.00",
        confirmed: false,
      },
    ]);
  });

  it("rejects tendered cash below payment amount", () => {
    const lines: PaymentLineDraft[] = [
      {
        id: "p1",
        methodId: CASH.id,
        amount: "156.00",
        tendered: "100.00",
        transactionRef: "",
        confirmed: false,
      },
    ];
    const summary = summarizePayments("156.00", lines, methodsById);
    expect(summary.canSubmit).toBe(false);
    expect(summary.lineIssues.p1).toContain("tendered_short");
  });

  it("requires transaction_ref and confirmed tick for MFS/card split payments (D-042)", () => {
    const unconfirmed: PaymentLineDraft[] = [
      {
        id: "p1",
        methodId: CASH.id,
        amount: "56.00",
        tendered: "",
        transactionRef: "",
        confirmed: false,
      },
      {
        id: "p2",
        methodId: BKASH.id,
        amount: "100.00",
        tendered: "",
        transactionRef: "",
        confirmed: false,
      },
    ];
    const first = summarizePayments("156.00", unconfirmed, methodsById);
    expect(first.canSubmit).toBe(false);
    expect(first.lineIssues.p2).toEqual(["reference_required", "confirm_required"]);

    const confirmed: PaymentLineDraft[] = [
      unconfirmed[0],
      { ...unconfirmed[1], transactionRef: "TRX998877", confirmed: true },
    ];
    const second = summarizePayments("156.00", confirmed, methodsById);
    expect(second.canSubmit).toBe(true);
    expect(toPaymentsIn(confirmed, methodsById)).toEqual([
      { payment_method_id: "pm-cash", amount: "56.00", tendered: "56.00", confirmed: false },
      {
        payment_method_id: "pm-bkash",
        amount: "100.00",
        transaction_ref: "TRX998877",
        confirmed: true,
      },
    ]);
  });

  it("gates M8 payment methods on attached customer and enabled modules (D-102)", () => {
    const all = [CASH, BKASH, CREDIT, GIFT_CARD, LOYALTY, STORE_CREDIT];
    expect(
      counterPaymentMethods(all, {
        hasCustomer: false,
        enabledModules: { credit_sales: true, loyalty: true },
        includeGiftCard: true,
      }).map((m) => m.code),
    ).toEqual(["cash", "bkash", "gift_card"]);

    expect(
      counterPaymentMethods(all, {
        hasCustomer: true,
        enabledModules: { credit_sales: true, loyalty: false },
        includeGiftCard: true,
      }).map((m) => m.code),
    ).toEqual(["cash", "bkash", "credit", "gift_card", "store_credit"]);

    expect(
      counterPaymentMethods(all, {
        hasCustomer: true,
        enabledModules: { credit_sales: true, loyalty: true },
        includeGiftCard: true,
      }).map((m) => m.code),
    ).toEqual(["cash", "bkash", "credit", "gift_card", "loyalty", "store_credit"]);
  });

  it("validates and serializes gift_card, loyalty, store_credit and credit payments (D-102)", () => {
    const missing: PaymentLineDraft[] = [
      {
        id: "p1",
        methodId: GIFT_CARD.id,
        amount: "50.00",
        tendered: "",
        transactionRef: "",
        confirmed: false,
        giftCardCode: "",
      },
      {
        id: "p2",
        methodId: LOYALTY.id,
        amount: "30.00",
        tendered: "",
        transactionRef: "",
        confirmed: false,
        points: "0",
      },
    ];
    const invalid = summarizePayments("80.00", missing, methodsById);
    expect(invalid.canSubmit).toBe(false);
    expect(invalid.lineIssues.p1).toContain("gift_card_required");
    expect(invalid.lineIssues.p2).toContain("points_positive");

    const valid: PaymentLineDraft[] = [
      { ...missing[0], giftCardCode: "gc-100" },
      { ...missing[1], points: "30" },
      {
        id: "p3",
        methodId: CREDIT.id,
        amount: "20.00",
        tendered: "",
        transactionRef: "",
        confirmed: false,
      },
    ];
    const ok = summarizePayments("100.00", valid, methodsById);
    expect(ok.canSubmit).toBe(true);
    expect(toPaymentsIn(valid, methodsById)).toEqual([
      {
        payment_method_id: "pm-gc",
        amount: "50.00",
        gift_card_code: "GC-100",
        confirmed: false,
      },
      {
        payment_method_id: "pm-loyalty",
        amount: "30.00",
        points: 30,
        confirmed: false,
      },
      {
        payment_method_id: "pm-credit",
        amount: "20.00",
        confirmed: false,
      },
    ]);
  });
});

describe("todayInTimeZone", () => {
  it("formats a UTC timestamp into the shop timezone date", () => {
    // 2026-12-16T20:30:00Z is already 2026-12-17 02:30 in Asia/Dhaka (+06:00).
    expect(todayInTimeZone("Asia/Dhaka", new Date("2026-12-16T20:30:00Z"))).toBe("2026-12-17");
  });
});

describe("multiplyPriceQuantity", () => {
  it("computes exact half-up totals for weighed items without float rounding drift", () => {
    expect(multiplyPriceQuantity("78.00", "1.250")).toBe("97.50");
    expect(multiplyPriceQuantity("199.99", "0.333")).toBe("66.60");
    expect(multiplyPriceQuantity("120.00", "0.5")).toBe("60.00");
  });
});

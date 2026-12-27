import type { LookupItem, PickedVariant } from "@/lib/catalog/lookup";
import { MONEY_PLACES, QUANTITY_PLACES, parseDecimalInput, toFixedPlaces } from "@/lib/decimal";
import { newClientRequestId } from "@/lib/draft/draft-store";
import type { components } from "@contracts/schema";

export type SaleOut = components["schemas"]["SaleOut"];
export type SaleSummaryOut = components["schemas"]["SaleSummaryOut"];
export type SaleLineIn = components["schemas"]["SaleLineIn"];
export type SaleCreateIn = components["schemas"]["SaleCreateIn"];
export type SaleUpdateIn = components["schemas"]["SaleUpdateIn"];
export type SaleCompleteIn = components["schemas"]["SaleCompleteIn"];
export type PreviewIn = components["schemas"]["PreviewIn"];
export type PreviewOut = components["schemas"]["PreviewOut"];
export type PaymentMethodOut = components["schemas"]["PaymentMethodOut"];
export type PaymentIn = components["schemas"]["PaymentIn"];
export type PaymentOut = components["schemas"]["PaymentOut"];
export type BuyerIn = components["schemas"]["BuyerIn"];
export type DiscountIn = components["schemas"]["DiscountIn"];
export type CustomerLookupOut = components["schemas"]["CustomerLookupOut"];

/** Core counter payment method codes (cash, card, MFS). */
export const COUNTER_METHOD_CODES = new Set(["cash", "card", "bkash", "nagad", "rocket"]);

export type CounterMethodOptions = {
  hasCustomer?: boolean;
  enabledModules?: Record<string, unknown>;
  includeGiftCard?: boolean;
};

export type DiscountDraft = {
  type: "percent" | "amount";
  value: string;
};

export type BuyerDraft = {
  name: string;
  address: string;
  bin: string;
};

export type CartLine = {
  lineId: string;
  item: LookupItem;
  unitId: string;
  /** Positive canonical decimal string in `unitId`. */
  quantity: string;
  /** Chosen batch UUID; empty string = default (first-expiring). */
  batchId: string;
  discount: DiscountDraft | null;
  /** Only set when the user has `sale.price_override`. */
  unitPriceOverride: string | null;
};

export type PosDraft = {
  /** Reused across retries and reloads so a sale is created once (D-032). */
  clientRequestId: string;
  /** Non-null when editing a recalled held bill. */
  heldSaleId: string | null;
  /** True when the recalled held bill was modified locally and needs `sales.update_held`. */
  heldDirty: boolean;
  lines: CartLine[];
  customer?: CustomerLookupOut | null;
  couponCode?: string | null;
  billDiscount: DiscountDraft | null;
  buyer: BuyerDraft;
  note: string;
};

export type PaymentLineDraft = {
  id: string;
  methodId: string;
  amount: string;
  /** Cash only: cash handed over by the customer. Blank means exact `amount`. */
  tendered: string;
  transactionRef: string;
  /** Card / MFS: cashier checked the slip or MFS confirmation (D-042). */
  confirmed: boolean;
  /** Gift card code (D-102). */
  giftCardCode?: string;
  /** Loyalty points to redeem (whole number, D-102). */
  points?: string;
};

export type PaymentLineIssue =
  | "method_required"
  | "amount_positive"
  | "tendered_short"
  | "reference_required"
  | "confirm_required"
  | "gift_card_required"
  | "points_positive";

export type PaymentSummary = {
  paidTotal: string;
  /** `grandTotal - paidTotal`. "0.00" means exact match; negative means overpaid. */
  remaining: string;
  changeGiven: string;
  lineIssues: Record<string, PaymentLineIssue[]>;
  canSubmit: boolean;
};

// ---------------------------------------------------------------------------
// Exact integer-scaled decimal math (CLAUDE.md rule 4: never use floats)
// ---------------------------------------------------------------------------

const ZERO = BigInt(0);

/** Turns a canonical decimal string into scaled integer units (`places` decimals). */
export function parseScaled(value: string, places: number): bigint | null {
  const parsed = parseDecimalInput(value, { places, allowNegative: true });
  if (!parsed.ok || parsed.value === null) return null;
  const negative = parsed.value.startsWith("-");
  const unsigned = negative ? parsed.value.slice(1) : parsed.value;
  const [intPart, fracPart = ""] = unsigned.split(".");
  const digits = `${intPart}${fracPart.padEnd(places, "0")}`;
  const scaled = BigInt(digits);
  return negative ? -scaled : scaled;
}

/** Formats scaled integer units back to a fixed-decimal string. */
export function formatScaled(units: bigint, places: number): string {
  const negative = units < ZERO;
  const abs = negative ? -units : units;
  const raw = abs.toString().padStart(places + 1, "0");
  const intPart = raw.slice(0, raw.length - places);
  const fracPart = raw.slice(raw.length - places);
  const text = places === 0 ? intPart : `${intPart}.${fracPart}`;
  return negative && abs !== ZERO ? `-${text}` : text;
}

export function addMoney(a: string, b: string): string {
  const left = parseScaled(a, MONEY_PLACES) ?? ZERO;
  const right = parseScaled(b, MONEY_PLACES) ?? ZERO;
  return formatScaled(left + right, MONEY_PLACES);
}

export function subMoney(a: string, b: string): string {
  const left = parseScaled(a, MONEY_PLACES) ?? ZERO;
  const right = parseScaled(b, MONEY_PLACES) ?? ZERO;
  return formatScaled(left - right, MONEY_PLACES);
}

export function compareMoney(a: string, b: string): -1 | 0 | 1 {
  const left = parseScaled(a, MONEY_PLACES) ?? ZERO;
  const right = parseScaled(b, MONEY_PLACES) ?? ZERO;
  return left < right ? -1 : left > right ? 1 : 0;
}

export function addQuantity(a: string, b: string): string {
  const left = parseScaled(a, QUANTITY_PLACES) ?? ZERO;
  const right = parseScaled(b, QUANTITY_PLACES) ?? ZERO;
  return trimTrailingZeros(formatScaled(left + right, QUANTITY_PLACES));
}

export function subQuantity(a: string, b: string): string {
  const left = parseScaled(a, QUANTITY_PLACES) ?? ZERO;
  const right = parseScaled(b, QUANTITY_PLACES) ?? ZERO;
  return trimTrailingZeros(formatScaled(left - right, QUANTITY_PLACES));
}

const QTY_SCALE = BigInt(1000);
const HALF_QTY_SCALE = BigInt(500);

/**
 * Multiplies a 2-decimal unit price by a 3-decimal quantity using exact BigInt arithmetic
 * (half-up rounding to 2 decimals) for live weighted-item totals in PG-40.
 */
export function multiplyPriceQuantity(unitPrice: string, quantity: string): string {
  const priceUnits = parseScaled(unitPrice, MONEY_PLACES);
  const qtyUnits = parseScaled(quantity, QUANTITY_PLACES);
  if (priceUnits === null || qtyUnits === null) return "0.00";
  const product = priceUnits * qtyUnits;
  const rounded =
    product >= ZERO
      ? (product + HALF_QTY_SCALE) / QTY_SCALE
      : -((-product + HALF_QTY_SCALE) / QTY_SCALE);
  return formatScaled(rounded, MONEY_PLACES);
}

export function isPositiveDecimal(value: string | null | undefined, places: number): boolean {
  if (!value) return false;
  const scaled = parseScaled(value, places);
  return scaled !== null && scaled > ZERO;
}

export function trimTrailingZeros(value: string): string {
  if (!value.includes(".")) return value;
  return value.replace(/\.?0+$/, "") || "0";
}

// ---------------------------------------------------------------------------
// Draft & cart helpers
// ---------------------------------------------------------------------------

export function emptyBuyer(): BuyerDraft {
  return { name: "", address: "", bin: "" };
}

export function emptyPosDraft(clientRequestId = newClientRequestId()): PosDraft {
  return {
    clientRequestId,
    heldSaleId: null,
    heldDirty: false,
    lines: [],
    customer: null,
    couponCode: null,
    billDiscount: null,
    buyer: emptyBuyer(),
    note: "",
  };
}

export function hasBuyerDetails(buyer: BuyerDraft): boolean {
  return Boolean(buyer.name.trim() || buyer.address.trim() || buyer.bin.trim());
}

export type LineUnitInfo = {
  id: string;
  code: string;
  allowsDecimal: boolean;
  price: string;
  factorToBase: string;
};

/** All units available for a cart line: the base unit plus any pack units. */
export function lineUnits(item: LookupItem): LineUnitInfo[] {
  const base: LineUnitInfo = {
    id: item.unit.id,
    code: item.unit.code,
    allowsDecimal: item.unit.allows_decimal,
    price: item.price,
    factorToBase: "1",
  };
  const packs: LineUnitInfo[] = item.units.map((u) => ({
    id: u.unit_id,
    code: u.code,
    allowsDecimal: u.allows_decimal,
    price: u.price,
    factorToBase: u.factor_to_base,
  }));
  return [base, ...packs];
}

export function lineUnitInfo(item: LookupItem, unitId: string): LineUnitInfo {
  const all = lineUnits(item);
  return all.find((u) => u.id === unitId) ?? all[0];
}

function nextLineId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `line-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Adds a picked variant to the cart. For non-weighted items without a custom quantity, increments
 * an existing unmodified line with the same variant, unit and default batch.
 */
export function addPickedToCart(
  draft: PosDraft,
  picked: PickedVariant,
  quantityOverride?: string,
): { draft: PosDraft; selectedLineId: string } {
  const qty = trimTrailingZeros(quantityOverride ?? picked.quantity ?? "1");
  const canMerge = !picked.item.is_weighted && picked.quantity === null && !quantityOverride;

  if (canMerge) {
    const existing = draft.lines.find(
      (line) =>
        line.item.variant_id === picked.item.variant_id &&
        line.unitId === picked.unitId &&
        line.batchId === "" &&
        line.discount === null &&
        line.unitPriceOverride === null,
    );
    if (existing) {
      const nextQty = addQuantity(existing.quantity, qty);
      return {
        draft: {
          ...draft,
          heldDirty: draft.heldSaleId ? true : draft.heldDirty,
          lines: draft.lines.map((line) =>
            line.lineId === existing.lineId ? { ...line, quantity: nextQty } : line,
          ),
        },
        selectedLineId: existing.lineId,
      };
    }
  }

  const lineId = nextLineId();
  const nextLine: CartLine = {
    lineId,
    item: picked.item,
    unitId: picked.unitId,
    quantity: qty,
    batchId: "",
    discount: null,
    unitPriceOverride: null,
  };
  return {
    draft: {
      ...draft,
      heldDirty: draft.heldSaleId ? true : draft.heldDirty,
      lines: [...draft.lines, nextLine],
    },
    selectedLineId: lineId,
  };
}

export function updateCartLine(
  draft: PosDraft,
  lineId: string,
  patch: Partial<
    Pick<CartLine, "quantity" | "unitId" | "batchId" | "discount" | "unitPriceOverride">
  >,
): PosDraft {
  return {
    ...draft,
    heldDirty: draft.heldSaleId ? true : draft.heldDirty,
    lines: draft.lines.map((line) => (line.lineId === lineId ? { ...line, ...patch } : line)),
  };
}

export function removeCartLine(draft: PosDraft, lineId: string): PosDraft {
  return {
    ...draft,
    heldDirty: draft.heldSaleId ? true : draft.heldDirty,
    lines: draft.lines.filter((line) => line.lineId !== lineId),
  };
}

/** Builds a local draft from a recalled held sale (`GET /sales/{id}`). */
export function draftFromHeldSale(sale: SaleOut): PosDraft {
  const lines: CartLine[] = sale.lines.map((line) => {
    const trimmedQty = trimTrailingZeros(line.quantity);
    const hasFraction = trimmedQty.includes(".");
    const item: LookupItem = {
      variant_id: line.variant_id,
      product_id: line.variant_id,
      name: line.name,
      name_bn: line.name_bn,
      sku: line.sku,
      option_values: {},
      unit: { id: line.unit.id, code: line.unit.code, allows_decimal: hasFraction },
      units: [],
      price: line.unit_price,
      price_source: "default",
      tax: { rate_percent: line.tax_rate_percent, is_inclusive: false },
      is_weighted: hasFraction,
      track_batches: Boolean(line.batch),
      has_expiry: Boolean(line.batch?.expiry_date),
      stock_on_hand: null,
      image_url: null,
    };
    const hasDiscount = isPositiveDecimal(line.discount_amount, MONEY_PLACES);
    return {
      lineId: line.id,
      item,
      unitId: line.unit.id,
      quantity: trimmedQty,
      batchId: line.batch?.id ?? "",
      discount: hasDiscount ? { type: "amount", value: line.discount_amount } : null,
      unitPriceOverride: null,
    };
  });

  return {
    clientRequestId: newClientRequestId(),
    heldSaleId: sale.id,
    heldDirty: false,
    lines,
    customer: sale.customer
      ? {
          id: sale.customer.id,
          name: sale.customer.name,
          phone: "",
          group: null,
          loyalty_points: 0,
          due_balance: "0.00",
          store_credit_balance: "0.00",
          credit_limit: "0.00",
        }
      : null,
    couponCode: sale.coupon_code ?? null,
    billDiscount: null,
    buyer: sale.buyer
      ? {
          name: sale.buyer.name ?? "",
          address: sale.buyer.address ?? "",
          bin: sale.buyer.bin ?? "",
        }
      : emptyBuyer(),
    note: sale.note ?? "",
  };
}

// ---------------------------------------------------------------------------
// API payload builders
// ---------------------------------------------------------------------------

function toDiscountIn(discount: DiscountDraft | null): DiscountIn | null {
  if (!discount) return null;
  if (!isPositiveDecimal(discount.value, MONEY_PLACES)) return null;
  return {
    type: discount.type,
    value: toFixedPlaces(discount.value, MONEY_PLACES),
  };
}

export function toBuyerIn(buyer: BuyerDraft): BuyerIn | null {
  const name = buyer.name.trim();
  const address = buyer.address.trim();
  const bin = buyer.bin.trim();
  if (!name && !address && !bin) return null;
  return { name, address, bin };
}

export function toSaleLines(lines: CartLine[]): SaleLineIn[] {
  return lines.map((line) => {
    const discount = toDiscountIn(line.discount);
    const body: SaleLineIn = {
      variant_id: line.item.variant_id,
      unit_id: line.unitId,
      quantity: line.quantity,
    };
    if (line.item.track_batches && line.batchId) {
      body.batch_id = line.batchId;
    }
    if (discount) {
      body.discount = discount;
    }
    if (line.unitPriceOverride && isPositiveDecimal(line.unitPriceOverride, MONEY_PLACES)) {
      body.unit_price = toFixedPlaces(line.unitPriceOverride, MONEY_PLACES);
    }
    return body;
  });
}

export function toPreviewBody(draft: PosDraft): PreviewIn {
  const body: PreviewIn = { lines: toSaleLines(draft.lines) };
  if (draft.customer) body.customer_id = draft.customer.id;
  if (draft.couponCode?.trim()) body.coupon_code = draft.couponCode.trim().toUpperCase();
  const billDiscount = toDiscountIn(draft.billDiscount);
  if (billDiscount) body.bill_discount = billDiscount;
  return body;
}

export function toSaleCreateBody(
  draft: PosDraft,
  status: "completed" | "held",
  options: { payments?: PaymentIn[]; approvalId?: string | null } = {},
): SaleCreateIn {
  const body: SaleCreateIn = {
    client_request_id: draft.clientRequestId,
    status,
    lines: toSaleLines(draft.lines),
  };
  if (draft.customer) body.customer_id = draft.customer.id;
  if (draft.couponCode?.trim()) body.coupon_code = draft.couponCode.trim().toUpperCase();
  const billDiscount = toDiscountIn(draft.billDiscount);
  if (billDiscount) body.bill_discount = billDiscount;
  const buyer = toBuyerIn(draft.buyer);
  if (buyer) body.buyer = buyer;
  if (draft.note.trim()) body.note = draft.note.trim();
  if (options.payments) body.payments = options.payments;
  if (options.approvalId) body.approval_id = options.approvalId;
  return body;
}

export function toSaleUpdateBody(draft: PosDraft, approvalId?: string | null): SaleUpdateIn {
  const body: SaleUpdateIn = {
    lines: toSaleLines(draft.lines),
    bill_discount: toDiscountIn(draft.billDiscount),
    note: draft.note.trim(),
  };
  if (draft.customer) body.customer_id = draft.customer.id;
  if (draft.couponCode?.trim()) body.coupon_code = draft.couponCode.trim().toUpperCase();
  if (approvalId) body.approval_id = approvalId;
  return body;
}

export function toSaleCompleteBody(
  payments: PaymentIn[],
  approvalId?: string | null,
): SaleCompleteIn {
  const body: SaleCompleteIn = { payments };
  if (approvalId) body.approval_id = approvalId;
  return body;
}

// ---------------------------------------------------------------------------
// Payment calculation & validation (D-042, D-090)
// ---------------------------------------------------------------------------

/** Filters active payment methods allowed for the current counter context (D-102, PAGES.md 18). */
export function counterPaymentMethods(
  methods: PaymentMethodOut[],
  options?: CounterMethodOptions,
): PaymentMethodOut[] {
  return methods.filter((m) => {
    if (!m.is_active) return false;
    if (COUNTER_METHOD_CODES.has(m.code)) return true;
    if (!options) return false;
    if (m.code === "gift_card" && options.includeGiftCard !== false) return true;
    if (!options.hasCustomer) return false;
    if (m.code === "store_credit") return true;
    if (m.code === "credit" && options.enabledModules?.credit_sales === true) return true;
    if (m.code === "loyalty" && options.enabledModules?.loyalty === true) return true;
    return false;
  });
}

export function summarizePayments(
  grandTotal: string,
  lines: PaymentLineDraft[],
  methodsById: Map<string, PaymentMethodOut>,
): PaymentSummary {
  const totalUnits = parseScaled(grandTotal, MONEY_PLACES) ?? ZERO;
  let paidUnits = ZERO;
  let changeUnits = ZERO;
  const lineIssues: Record<string, PaymentLineIssue[]> = {};
  let hasLineIssue = false;

  for (const line of lines) {
    const issues: PaymentLineIssue[] = [];
    const method = methodsById.get(line.methodId);
    if (!method) issues.push("method_required");

    const amountUnits = parseScaled(line.amount, MONEY_PLACES);
    if (amountUnits === null || amountUnits <= ZERO) {
      issues.push("amount_positive");
    } else {
      paidUnits += amountUnits;
    }

    if (method?.code === "cash" && amountUnits !== null && amountUnits > ZERO) {
      const tenderedUnits = line.tendered.trim()
        ? parseScaled(line.tendered, MONEY_PLACES)
        : amountUnits;
      if (tenderedUnits === null || tenderedUnits < amountUnits) {
        issues.push("tendered_short");
      } else {
        changeUnits += tenderedUnits - amountUnits;
      }
    }

    if (method?.requires_reference) {
      if (!line.transactionRef.trim()) issues.push("reference_required");
      if (!line.confirmed) issues.push("confirm_required");
    }

    if (method?.code === "gift_card") {
      if (!(line.giftCardCode ?? "").trim()) issues.push("gift_card_required");
    }

    if (method?.code === "loyalty") {
      const pts = (line.points ?? "").trim();
      if (!/^[1-9]\d*$/.test(pts)) issues.push("points_positive");
    }

    if (issues.length > 0) {
      lineIssues[line.id] = issues;
      hasLineIssue = true;
    }
  }

  const remainingUnits = totalUnits - paidUnits;
  return {
    paidTotal: formatScaled(paidUnits, MONEY_PLACES),
    remaining: formatScaled(remainingUnits, MONEY_PLACES),
    changeGiven: formatScaled(changeUnits, MONEY_PLACES),
    lineIssues,
    canSubmit: lines.length > 0 && !hasLineIssue && remainingUnits === ZERO,
  };
}

export function toPaymentsIn(
  lines: PaymentLineDraft[],
  methodsById: Map<string, PaymentMethodOut>,
): PaymentIn[] {
  return lines.map((line) => {
    const method = methodsById.get(line.methodId);
    const amountUnits = parseScaled(line.amount, MONEY_PLACES) ?? ZERO;
    const amount = formatScaled(amountUnits, MONEY_PLACES);

    if (method?.code === "cash") {
      const tenderedUnits = line.tendered.trim()
        ? (parseScaled(line.tendered, MONEY_PLACES) ?? amountUnits)
        : amountUnits;
      return {
        payment_method_id: line.methodId,
        amount,
        tendered: formatScaled(tenderedUnits, MONEY_PLACES),
        confirmed: false,
      };
    }

    if (method?.requires_reference) {
      return {
        payment_method_id: line.methodId,
        amount,
        transaction_ref: line.transactionRef.trim(),
        confirmed: true,
      };
    }

    if (method?.code === "gift_card") {
      return {
        payment_method_id: line.methodId,
        amount,
        gift_card_code: (line.giftCardCode ?? "").trim().toUpperCase(),
        confirmed: false,
      };
    }

    if (method?.code === "loyalty") {
      return {
        payment_method_id: line.methodId,
        amount,
        points: Number((line.points ?? "").trim()),
        confirmed: false,
      };
    }

    return {
      payment_method_id: line.methodId,
      amount,
      confirmed: false,
    };
  });
}

// ---------------------------------------------------------------------------
// Timezone date helper (PG-41 date_from = today in shop time zone)
// ---------------------------------------------------------------------------

export function todayInTimeZone(timeZone: string | undefined, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }
}

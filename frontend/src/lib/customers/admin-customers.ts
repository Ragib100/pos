import { MONEY_PLACES, toAsciiDigits, toFixedPlaces } from "@/lib/decimal";
import { compareMoney, isPositiveDecimal, parseScaled } from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

export type CustomerOut = components["schemas"]["CustomerOut"];
export type CustomerIn = components["schemas"]["CustomerIn"];
export type CustomerPatch = components["schemas"]["PatchedCustomerPatch"];
export type CustomerGroupOut = components["schemas"]["CustomerGroupOut"];
export type CustomerGroupIn = components["schemas"]["CustomerGroupIn"];
export type GroupPriceOut = components["schemas"]["GroupPriceOut"];
export type GroupPriceIn = components["schemas"]["GroupPriceIn"];
export type DueOut = components["schemas"]["DueOut"];
export type DueCollectionOut = components["schemas"]["DueCollectionOut"];
export type LedgerOut = components["schemas"]["LedgerOut"];
export type LoyaltyOut = components["schemas"]["LoyaltyOut"];
export type GiftCardOut = components["schemas"]["GiftCardOut"];
export type GiftCardDetailOut = components["schemas"]["GiftCardDetailOut"];
export type GiftCardIn = components["schemas"]["GiftCardIn"];
export type GiftCardPatch = components["schemas"]["PatchedGiftCardPatch"];
export type SaleSummaryOut = components["schemas"]["SaleSummaryOut"];
export type VariantOut = components["schemas"]["VariantOut"];

export const adminCustomerKeys = {
  all: ["admin-customers"] as const,
  list: (filters: Record<string, string>) => [...adminCustomerKeys.all, "list", filters] as const,
  detail: (id: string) => [...adminCustomerKeys.all, "detail", id] as const,
  sales: (id: string) => [...adminCustomerKeys.all, "sales", id] as const,
  ledger: (id: string, filters: { date_from?: string; date_to?: string }) =>
    [...adminCustomerKeys.all, "ledger", id, filters] as const,
  loyalty: (id: string) => [...adminCustomerKeys.all, "loyalty", id] as const,
  duesList: (id: string) => [...adminCustomerKeys.all, "due-collections", id] as const,
  overdue: (filters: Record<string, string>) =>
    [...adminCustomerKeys.all, "overdue", filters] as const,
  groups: ["customer-groups"] as const,
  groupPrices: (groupId: string) => ["customer-groups", "prices", groupId] as const,
  giftCards: ["gift-cards"] as const,
  giftCardList: (filters: Record<string, string>) => ["gift-cards", "list", filters] as const,
  giftCardDetail: (cardId: string) => ["gift-cards", "detail", cardId] as const,
};

export type CustomerFormValues = {
  name: string;
  phone: string;
  email: string;
  address: string;
  birthday: string;
  customerGroupId: string;
  creditLimit: string;
  status: "active" | "inactive";
};

export function emptyCustomerForm(): CustomerFormValues {
  return {
    name: "",
    phone: "",
    email: "",
    address: "",
    birthday: "",
    customerGroupId: "",
    creditLimit: "0.00",
    status: "active",
  };
}

export function customerFormFromOut(customer: CustomerOut): CustomerFormValues {
  return {
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    address: customer.address,
    birthday: customer.birthday ?? "",
    customerGroupId: customer.group?.id ?? "",
    creditLimit: customer.credit_limit,
    status: customer.status === "inactive" ? "inactive" : "active",
  };
}

export function toCustomerCreateBody(values: CustomerFormValues): CustomerIn {
  const limit = values.creditLimit.trim()
    ? toFixedPlaces(values.creditLimit, MONEY_PLACES)
    : "0.00";
  return {
    name: values.name.trim(),
    phone: toAsciiDigits(values.phone).trim(),
    email: values.email.trim(),
    address: values.address.trim(),
    birthday: values.birthday.trim() || null,
    customer_group_id: values.customerGroupId || null,
    credit_limit: limit,
    status: values.status,
  };
}

export function toCustomerPatchBody(values: CustomerFormValues): CustomerPatch {
  return toCustomerCreateBody(values);
}

/** D-054: a customer can only be anonymized when both due and store credit are zero. */
export function canAnonymizeCustomer(
  customer: Pick<CustomerOut, "due_balance" | "store_credit_balance" | "status">,
): boolean {
  if (customer.status === "deleted") return false;
  return (
    compareMoney(customer.due_balance, "0.00") === 0 &&
    compareMoney(customer.store_credit_balance, "0.00") === 0
  );
}

/** Parses a signed non-zero whole integer points adjustment (e.g. "+50", "-20", "10"). */
export function parseSignedPoints(raw: string): number | null {
  const normalized = toAsciiDigits(raw).trim();
  if (!/^[+-]?\d+$/.test(normalized)) return null;
  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed === 0) return null;
  return parsed;
}

/** Validates a customer group discount percent (0.00 to 100.00 inclusive). */
export function isValidDiscountPercent(raw: string): boolean {
  const scaled = parseScaled(raw.trim() || "0", MONEY_PLACES);
  if (scaled === null) return false;
  return scaled >= BigInt(0) && scaled <= BigInt(10000);
}

export type GroupPriceRowDraft = {
  variantId: string;
  sku: string;
  name: string;
  productName: string;
  price: string;
};

export function toGroupPricesPut(rows: GroupPriceRowDraft[]): GroupPriceIn[] {
  return rows
    .filter((row) => isPositiveDecimal(row.price, MONEY_PLACES))
    .map((row) => ({
      variant_id: row.variantId,
      price: toFixedPlaces(row.price, MONEY_PLACES),
    }));
}

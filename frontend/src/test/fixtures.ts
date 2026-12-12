import type { Me, MeContext } from "@/lib/session/me";
import type { LookupItem } from "@/lib/catalog/lookup";

/**
 * A cashier with a chosen context, shaped like auth.me in contracts/schema.yml.
 * `context: null` gives a session before the context is chosen.
 */
export function makeMe({
  user = {},
  context = {},
  permissions = ["sale.create"],
}: {
  user?: Partial<Me["user"]>;
  context?: Partial<MeContext> | null;
  permissions?: string[];
} = {}): Me {
  return {
    user: {
      id: "u1",
      full_name: "Rahim Uddin",
      phone: "+8801711000001",
      is_platform_admin: false,
      must_change_password: false,
      ...user,
    },
    context:
      context === null
        ? null
        : {
            shop: {
              id: "s1",
              name: "Demo Grocery",
              name_bn: "ডেমো মুদি দোকান",
              type: "grocery",
              currency_code: "BDT",
              timezone: "Asia/Dhaka",
              default_language: "bn",
              enabled_modules: {},
              bin_number: "000123456-0101",
              terms_accepted: true,
            },
            branch: { id: "b1", name: "Mirpur" },
            register: { id: "r1", name: "Counter 1" },
            role: { id: "role1", name: "Cashier", max_discount_percent: "5.00", is_owner: false },
            permissions,
            open_shift_id: null,
            ...context,
          },
  };
}

/** A `variants.lookup` result row (API.md 4.5): 1 kg of rice unless overridden. */
export function makeLookupItem(overrides: Partial<LookupItem> = {}): LookupItem {
  return {
    variant_id: "v-rice",
    product_id: "p-rice",
    name: "Miniket Rice",
    name_bn: "মিনিকেট চাল",
    sku: "RICE-1KG",
    option_values: {},
    unit: { id: "u-kg", code: "kg", allows_decimal: true },
    units: [],
    price: "78.00",
    price_source: "default",
    tax: { rate_percent: "0.00", is_inclusive: false },
    is_weighted: false,
    track_batches: false,
    has_expiry: false,
    stock_on_hand: "40.000",
    image_url: null,
    ...overrides,
  };
}

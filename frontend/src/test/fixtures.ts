import type { Me, MeContext } from "@/lib/session/me";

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

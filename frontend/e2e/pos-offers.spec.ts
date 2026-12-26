import { expect, test } from "@playwright/test";

import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F1-11: Offers banner, automatic promotion breakdown, and coupon entry on PG-40 (`/pos`).

const RICE = makeLookupItem({
  variant_id: "v-rice",
  product_id: "p-rice",
  name: "Miniket Rice",
  name_bn: "মিনিকেট চাল",
  sku: "RICE-1KG",
  price: "100.00",
  unit: { id: "u-kg", code: "kg", allows_decimal: true },
  stock_on_hand: "50.000",
});

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-40 shows active offers banner, automatic promotion breakdown, and validates/applies coupons", async ({
  page,
}) => {
  await stub(
    page,
    "auth/me",
    200,
    makeMe({
      context: {
        shop: {
          id: "s1",
          name: "Bismillah Store",
          name_bn: "বিসমিল্লাহ স্টোর",
          type: "grocery",
          currency_code: "BDT",
          timezone: "Asia/Dhaka",
          default_language: "bn",
          enabled_modules: { variants: true },
          bin_number: "",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Cashier", max_discount_percent: "5.00", is_owner: false },
        permissions: ["sale.create"],
        open_shift_id: "sh1",
      },
    }),
  );

  await stub(
    page,
    "payment-methods*",
    200,
    paged([
      {
        id: "pm-cash",
        code: "cash",
        name: "Cash",
        name_bn: "নগদ",
        requires_reference: false,
        is_active: true,
      },
    ]),
  );
  await stub(page, "sales?*", 200, { results: [], next: null });
  await stub(page, "stock/lookup?*", 200, {
    variant_id: "v-rice",
    track_inventory: true,
    track_batches: false,
    stock_policy: "warn_allow",
    on_hand: "50.000",
    batches: [],
  });
  await stub(page, "variants/lookup?*", 200, [RICE]);

  await stub(page, "promotions/active*", 200, [
    {
      id: "promo-auto-1",
      name: "Weekend 10% Off Rice",
      promo_type: "percent",
      scope: "item",
      ends_at: "2026-12-31T23:59:59Z",
    },
  ]);

  const previewBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/sales/preview", (route) => {
    const body = route.request().postDataJSON() as { coupon_code?: string };
    previewBodies.push(body);
    const hasCoupon = body.coupon_code === "SAVE15";
    const promotions = [
      { promotion_id: "promo-auto-1", name: "Weekend 10% Off Rice", discount_amount: "10.00" },
      ...(hasCoupon
        ? [{ promotion_id: "promo-coupon-1", name: "Eid Coupon 15 Tk", discount_amount: "15.00" }]
        : []),
    ];
    const discountTotal = hasCoupon ? "25.00" : "10.00";
    const grandTotal = hasCoupon ? "75.00" : "90.00";
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        subtotal: "100.00",
        discount_total: discountTotal,
        sd_total: "0.00",
        tax_total: "0.00",
        service_charge: "0.00",
        grand_total: grandTotal,
        lines: [
          {
            variant_id: RICE.variant_id,
            name: RICE.name,
            name_bn: RICE.name_bn,
            sku: RICE.sku,
            unit: { id: "u-kg", code: "kg" },
            quantity: "1",
            unit_price: "100.00",
            discount_amount: "10.00",
            tax_type: "exempt",
            sd_percent: "0.00",
            sd_amount: "0.00",
            tax_rate_percent: "0.00",
            tax_amount: "0.00",
            line_total: "90.00",
            promotions: [
              {
                promotion_id: "promo-auto-1",
                name: "Weekend 10% Off Rice",
                discount_amount: "10.00",
              },
            ],
          },
        ],
        coupon_code: hasCoupon ? "SAVE15" : null,
        promotions,
        warnings: [],
      }),
    });
  });

  await page.route("**/api/v1/coupons/validate", (route) => {
    const body = route.request().postDataJSON() as { code: string };
    if (body.code === "OLD2025") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          valid: false,
          promotion: null,
          estimated_discount: null,
          reason_code: "EXPIRED",
        }),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        valid: true,
        promotion: { id: "promo-coupon-1", name: "Eid Coupon 15 Tk" },
        estimated_discount: "15.00",
        reason_code: null,
      }),
    });
  });

  const saleBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/sales", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    saleBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: "sale-offer-1",
        bill_no: "C1-00099",
        status: "completed",
        grand_total: "75.00",
        paid_total: "75.00",
        change_given: "0.00",
        due_amount: "0.00",
      }),
    });
  });

  await page.goto("/pos");

  // 1. Active offers banner shows automatic promotion
  await expect(page.getByTestId("active-offers-banner")).toContainText("Weekend 10% Off Rice");

  // 2. Scan item -> automatic promotion appears on line & bill breakdown
  const searchBox = page.getByLabel("Search or scan a product");
  await searchBox.fill("8901234567890");
  await searchBox.press("Enter");
  await expect(page.getByTestId("line-promotions")).toContainText("Weekend 10% Off Rice");
  await expect(page.getByTestId("applied-promotions")).toContainText("Weekend 10% Off Rice");
  await expect(page.getByTestId("pos-grand-total")).toContainText("90.00");

  // 3. Expired coupon shows clear reason and is not applied
  await page.getByTestId("coupon-input").fill("old2025");
  await page.getByTestId("apply-coupon-btn").click();
  await expect(page.getByTestId("coupon-error")).toContainText("expired");

  // 4. Valid coupon applies, updates preview, and is sent in sales.create
  await page.getByTestId("coupon-input").fill("save15");
  await page.getByTestId("apply-coupon-btn").click();
  await expect(page.getByTestId("applied-coupon")).toContainText("SAVE15");
  await expect(page.getByTestId("coupon-estimate")).toContainText("15.00");
  await expect(page.getByTestId("applied-promotions")).toContainText("Eid Coupon 15 Tk");
  await expect(page.getByTestId("pos-grand-total")).toContainText("75.00");
  expect(previewBodies.some((b) => b.coupon_code === "SAVE15")).toBe(true);

  await page.getByTestId("pay-btn").click();
  await page.getByTestId("complete-sale-btn").click();
  await expect(page.getByTestId("sale-completed")).toContainText("C1-00099");
  expect(saleBodies[0]).toMatchObject({ coupon_code: "SAVE15" });
});

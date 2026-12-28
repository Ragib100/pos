import { expect, test } from "@playwright/test";

import { makeProduct, makeVariant } from "../src/test/catalog-fixtures";
import { makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F2-13: Preset-specific admin forms & views (PG-12, PG-21, PG-23, PG-32):
// Pharmacy custom fields + expiring stock write-off, clothing variant matrix generator,
// and grocery pack-size conversion editing + PG-12 module hints.

const ADMIN_PERMS = [
  "shop.settings.update",
  "catalog.view",
  "catalog.manage",
  "product.cost.view",
  "product.price.update",
  "stock.view",
  "stock.adjust",
  "branch.manage",
];

function adminMe(enabledModules: Record<string, boolean>, type: string) {
  return makeMe({
    context: {
      shop: {
        id: "s1",
        name: "Preset Shop",
        name_bn: "প্রিসেট দোকান",
        type,
        currency_code: "BDT",
        timezone: "Asia/Dhaka",
        default_language: "bn",
        enabled_modules: enabledModules,
        bin_number: "",
        terms_accepted: true,
      },
      branch: { id: "b1", name: "Mirpur" },
      register: { id: "r1", name: "Counter 1" },
      role: { id: "role-owner", name: "Owner", max_discount_percent: "100.00", is_owner: true },
      permissions: ADMIN_PERMS,
      open_shift_id: null,
    },
  });
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("Pharmacy preset: custom fields on PG-23 and PG-32 expiring stock write-off prefill to PG-29", async ({
  page,
}) => {
  await stub(
    page,
    "auth/me",
    200,
    adminMe(
      {
        batch_expiry: true,
        variants: false,
        weighted: false,
        combos: false,
        credit_sales: false,
        loyalty: true,
      },
      "pharmacy",
    ),
  );
  await stub(page, "branches*", 200, paged([{ id: "b1", name: "Mirpur" }]));
  await stub(page, "categories*", 200, paged([]));
  await stub(page, "brands*", 200, paged([]));
  await stub(
    page,
    "units*",
    200,
    paged([{ id: "u-pcs", code: "pcs", name: "Piece", name_bn: "পিস", allows_decimal: false }]),
  );
  await stub(
    page,
    "tax-rates*",
    200,
    paged([
      {
        id: "tx-0",
        name: "Exempt",
        tax_type: "exempt",
        rate_percent: "0.00",
        sd_percent: "0.00",
        is_inclusive: false,
        status: "active",
      },
    ]),
  );
  await stub(
    page,
    "attribute-definitions*",
    200,
    paged([
      {
        id: "attr-1",
        key: "generic_name",
        label: "Generic name",
        label_bn: "জেনেরিক নাম",
        data_type: "text",
        is_required: true,
        options: null,
        is_searchable: true,
        sort_order: 1,
      },
      {
        id: "attr-2",
        key: "dosage_form",
        label: "Dosage form",
        label_bn: "ডোজ ফর্ম",
        data_type: "select",
        is_required: false,
        options: ["Tablet", "Syrup"],
        is_searchable: false,
        sort_order: 2,
      },
    ]),
  );

  // 1. PG-23 product form renders pharmacy custom fields & batch/expiry switches, hides weighted
  await page.goto("/admin/catalog/products/new");
  await expect(page.getByLabel(/^Generic name/)).toBeVisible();
  await expect(page.getByLabel(/^Dosage form/)).toBeVisible();
  await expect(page.getByLabel("Track batches")).toBeVisible();
  await expect(page.getByLabel("Has expiry date")).toBeVisible();
  await expect(page.getByLabel("Sold by weight")).toHaveCount(0);

  // 2. PG-32 Expiring stock page -> Expired only filter -> Write off prefills PG-29
  await page.route("**/api/v1/stock/batches*", (route) => {
    const expired = new URL(route.request().url()).searchParams.get("expired");
    const rows =
      expired === "true"
        ? [
            {
              batch_id: "bt-exp-1",
              batch_no: "N-EXP-01",
              expiry_date: "2026-12-15",
              quantity: "12.000",
              days_to_expiry: -14,
              variant: {
                id: "v-napa",
                sku: "NAPA-500",
                name: "",
                product_name: "Napa 500mg",
                product_name_bn: "নাপা ৫০০",
                unit_code: "pcs",
              },
            },
          ]
        : [
            {
              batch_id: "bt-soon-1",
              batch_no: "N-SOON-01",
              expiry_date: "2027-01-10",
              quantity: "40.000",
              days_to_expiry: 12,
              variant: {
                id: "v-napa",
                sku: "NAPA-500",
                name: "",
                product_name: "Napa 500mg",
                product_name_bn: "নাপা ৫০০",
                unit_code: "pcs",
              },
            },
          ];
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(rows),
    });
  });
  await stub(page, "adjustments*", 200, paged([]));
  await stub(
    page,
    "adjustment-reasons*",
    200,
    paged([
      { id: "r-shrink", name: "Shrinkage", name_bn: "" },
      { id: "r-exp", name: "Expired stock", name_bn: "মেয়াদোত্তীর্ণ" },
    ]),
  );
  await stub(page, "stock/lookup?*", 200, {
    variant_id: "v-napa",
    quantity_on_hand: "12.000",
    batches: [
      { batch_id: "bt-exp-1", batch_no: "N-EXP-01", expiry_date: "2026-12-15", quantity: "12.000" },
    ],
  });

  await page.goto("/admin/stock/expiring");
  await expect(page.getByRole("link", { name: "Expiring" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText("N-SOON-01")).toBeVisible();

  await page.getByLabel("Expired only").click();
  await expect(page.getByText("N-EXP-01")).toBeVisible();
  await expect(page.getByText("Expired 14d ago")).toBeVisible();

  await page.getByTestId("write-off-N-EXP-01").click();
  await expect(page).toHaveURL(/\/admin\/stock\/adjustments/);
  const dialog = page.getByRole("dialog", { name: "New adjustment" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/^Reason/)).toHaveValue("r-exp");
  await expect(dialog.getByLabel(/^Note/)).toHaveValue("Write off expired batch N-EXP-01");
  await expect(dialog.getByTestId("adjust-NAPA-500")).toBeVisible();
});

test("Clothing preset: PG-23 size × colour variant matrix generator creates all combinations", async ({
  page,
}) => {
  await stub(
    page,
    "auth/me",
    200,
    adminMe(
      {
        variants: true,
        weighted: false,
        batch_expiry: false,
        combos: false,
        credit_sales: false,
        loyalty: true,
      },
      "clothing",
    ),
  );
  await stub(page, "categories*", 200, paged([]));
  await stub(page, "brands*", 200, paged([]));
  await stub(
    page,
    "units*",
    200,
    paged([{ id: "u-pcs", code: "pcs", name: "Piece", name_bn: "পিস", allows_decimal: false }]),
  );
  await stub(page, "tax-rates*", 200, paged([]));
  await stub(page, "attribute-definitions*", 200, paged([]));

  const createdBodies: Array<{
    variants: Array<{ sku: string; option_values: Record<string, string> }>;
  }> = [];
  await page.route("**/api/v1/products", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as {
      variants: Array<{ sku: string; option_values: Record<string, string> }>;
    };
    createdBodies.push(body);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(makeProduct({ id: "p-panjabi", name: "Cotton Panjabi" })),
    });
  });
  await stub(
    page,
    "products/p-panjabi",
    200,
    makeProduct({ id: "p-panjabi", name: "Cotton Panjabi" }),
  );
  await stub(page, "branches*", 200, paged([{ id: "b1", name: "Mirpur" }]));
  await stub(page, "branch-variants*", 200, paged([]));

  await page.goto("/admin/catalog/products/new");
  await page
    .getByLabel(/^Name\b/)
    .first()
    .fill("Cotton Panjabi");
  await page.getByLabel(/^Product type/).selectOption("variable");
  await page.getByLabel(/^Option names/).fill("Size, Colour");

  const matrix = page.getByTestId("variant-matrix-builder");
  await expect(matrix).toBeVisible();
  await matrix.getByLabel("Size values").fill("S, M");
  await matrix.getByLabel("Colour values").fill("Red, Blue");
  await matrix.getByLabel("SKU prefix").fill("PANJ");
  await matrix.getByLabel("Default sale price").fill("1200.00");
  await expect(matrix).toContainText("4 combinations");
  await matrix.getByTestId("generate-matrix-btn").click();

  await expect(page.getByTestId("variant-rows").locator("[data-testid^='variant-']")).toHaveCount(
    4,
  );
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog\/products\/p-panjabi/);

  expect(createdBodies).toHaveLength(1);
  expect(createdBodies[0].variants.map((v) => v.sku)).toEqual([
    "PANJ-S-RED",
    "PANJ-S-BLUE",
    "PANJ-M-RED",
    "PANJ-M-BLUE",
  ]);
});

test("Grocery preset: PG-12 links & module badges and PG-23 inline pack-size conversion edit", async ({
  page,
}) => {
  const groceryModules = {
    weighted: true,
    combos: true,
    variants: false,
    batch_expiry: false,
    credit_sales: true,
    loyalty: false,
  };
  await stub(page, "auth/me", 200, adminMe(groceryModules, "grocery"));
  await stub(page, "shop", 200, {
    id: "s1",
    name: "Bismillah Grocery",
    name_bn: "বিসমিল্লাহ মুদি",
    type: "grocery",
    enabled_modules: groceryModules,
  });
  await stub(page, "settings", 200, {
    vat_regime: "standard",
    turnover_tax_percent: "4.00",
    service_charge_percent: "0.00",
    return_days: 7,
    stock_policy: "warn_allow",
    expiry_warning_days: 30,
    idle_lock_minutes: 5,
    approval_minutes: 5,
    digits: "bn",
    loyalty_rule: {
      points_per_amount: "100.00",
      point_value: "1.00",
    },
    scale_barcode: {
      prefix: "22",
      item_digits: 5,
      value_type: "weight",
      value_digits: 5,
    },
  });

  // 1. PG-12 shows links to Custom fields & Units, and Module off badge on Loyalty
  await page.goto("/admin/settings/general");
  await expect(page.getByRole("link", { name: "Custom fields" })).toHaveAttribute(
    "href",
    "/admin/catalog/attributes",
  );
  await expect(page.getByRole("link", { name: "Units" })).toHaveAttribute(
    "href",
    "/admin/catalog/units",
  );
  await expect(page.getByText("Module off")).toHaveCount(1);

  // 2. PG-23 inline edit pack-size conversion (`conversions.update`)
  const product = makeProduct({
    id: "p-biscuit",
    name: "Energy Biscuit",
    base_unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
    variants: [
      makeVariant({
        id: "v-biscuit",
        product_id: "p-biscuit",
        sku: "BISC-1",
        sale_price: "20.00",
        conversions: [
          {
            id: "conv-1",
            unit: {
              id: "u-ctn",
              code: "ctn",
              allows_decimal: false,
            },
            factor_to_base: "12.000",
            sale_price: "230.00",
          },
        ],
      }),
    ],
  });

  await stub(page, "categories*", 200, paged([]));
  await stub(page, "brands*", 200, paged([]));
  await stub(
    page,
    "units*",
    200,
    paged([
      { id: "u-pcs", code: "pcs", name: "Piece", name_bn: "পিস", allows_decimal: false },
      { id: "u-ctn", code: "ctn", name: "Carton", name_bn: "কার্টন", allows_decimal: false },
    ]),
  );
  await stub(page, "tax-rates*", 200, paged([]));
  await stub(page, "attribute-definitions*", 200, paged([]));
  await stub(page, "branches*", 200, paged([{ id: "b1", name: "Mirpur" }]));
  await stub(page, "branch-variants*", 200, paged([]));

  const currentProduct = structuredClone(product);
  await page.route("**/api/v1/products/p-biscuit", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(currentProduct),
    }),
  );

  const patchBodies: unknown[] = [];
  await page.route("**/api/v1/conversions/conv-1", (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    const body = route.request().postDataJSON() as {
      factor_to_base?: string;
      sale_price?: string | null;
    };
    patchBodies.push(body);
    currentProduct.variants[0].conversions[0] = {
      ...currentProduct.variants[0].conversions[0],
      factor_to_base: body.factor_to_base ?? "12.000",
      sale_price: body.sale_price ?? null,
    };
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(currentProduct.variants[0].conversions[0]),
    });
  });

  await page.goto("/admin/catalog/products/p-biscuit");
  await expect(page.getByTestId("pack-list")).toContainText("1 ctn = 12 pcs");
  await page.getByRole("button", { name: "Edit ctn" }).click();
  const editRow = page.getByTestId("pack-edit-ctn");
  await editRow.getByLabel(/^How many pcs/).fill("24");
  await editRow.getByLabel(/^Pack price/).fill("460.00");
  await editRow.getByRole("button", { name: "Save ctn" }).click();

  await expect(page.getByTestId("pack-list")).toContainText("1 ctn = 24 pcs");
  await expect(page.getByTestId("pack-list")).toContainText("460.00");
  expect(patchBodies).toEqual([{ factor_to_base: "24", sale_price: "460.00" }]);
});

import { expect, test } from "@playwright/test";

import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { stub } from "./helpers/api";

// F1-10: Receive stock at the counter (PG-63, /pos/receive) — receive against an open PO
// and direct receipt with barcode scan + batch & expiry validation.

const NAPA = makeLookupItem({
  variant_id: "v-napa",
  product_id: "p-napa",
  name: "Napa 500mg",
  name_bn: "নাপা ৫০০ মিগ্রা",
  sku: "NAPA-500",
  price: "12.00",
  unit: { id: "u-box", code: "box", allows_decimal: false },
  track_batches: true,
  has_expiry: true,
  stock_on_hand: "5.000",
});

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-63 receive stock: pre-fill from open PO, add scanned batch item, and post receipt", async ({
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
          type: "pharmacy",
          currency_code: "BDT",
          timezone: "Asia/Dhaka",
          default_language: "bn",
          enabled_modules: { batch_expiry: true },
          bin_number: "",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Stock keeper", max_discount_percent: "0.00", is_owner: false },
        permissions: ["purchase.receive", "sale.create"],
        open_shift_id: "sh1",
      },
    }),
  );

  await stub(page, "suppliers?*", 200, {
    results: [
      {
        id: "sup-1",
        name: "Square Distributors",
        contact_person: "Kamal",
        phone: "01711000001",
        email: "",
        address: "Dhaka",
        bin_number: "",
        payable_balance: "0.00",
        status: "active",
        created_at: "2026-12-01T00:00:00Z",
      },
    ],
    next: null,
  });

  await stub(page, "purchase-orders?*", 200, {
    results: [
      {
        id: "po-1",
        po_no: "PO-0005",
        status: "sent",
        branch: { id: "b1", name: "Mirpur" },
        supplier: { id: "sup-1", name: "Square Distributors" },
        order_date: "2026-12-19",
        expected_date: "2026-12-21",
        total: "700.00",
        note: "",
        items: [],
        created_at: "2026-12-19T10:00:00Z",
      },
      {
        id: "po-draft",
        po_no: "PO-DRAFT",
        status: "draft",
        branch: { id: "b1", name: "Mirpur" },
        supplier: { id: "sup-1", name: "Square Distributors" },
        order_date: "2026-12-19",
        expected_date: null,
        total: "100.00",
        note: "",
        items: [],
        created_at: "2026-12-19T11:00:00Z",
      },
    ],
    next: null,
  });

  await stub(page, "purchase-orders/po-1", 200, {
    id: "po-1",
    po_no: "PO-0005",
    status: "sent",
    branch: { id: "b1", name: "Mirpur" },
    supplier: { id: "sup-1", name: "Square Distributors" },
    order_date: "2026-12-19",
    expected_date: "2026-12-21",
    total: "700.00",
    note: "",
    created_at: "2026-12-19T10:00:00Z",
    items: [
      {
        id: "poi-1",
        variant: { id: "v-rice", sku: "RICE-1KG", name: "Miniket Rice" },
        unit: { id: "u-kg", code: "kg" },
        qty_ordered: "10.000",
        qty_received: "0.000",
        unit_cost: "70.00",
        line_total: "700.00",
      },
    ],
  });

  await stub(page, "variants/lookup?*", 200, [NAPA]);

  const postedBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/goods-receipts", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    postedBodies.push(body);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: "gr-1",
        receipt_no: "GR-0001",
        branch: { id: "b1", name: "Mirpur" },
        supplier: { id: "sup-1", name: "Square Distributors" },
        purchase_order_id: "po-1",
        supplier_invoice_no: "INV-55",
        subtotal: "800.00",
        discount_total: "0.00",
        sd_total: "0.00",
        vat_total: "0.00",
        total: "800.00",
        received_by: { id: "u1", name: "Stock keeper" },
        received_at: "2026-12-20T12:00:00Z",
        items: [{ id: "gri-1" }, { id: "gri-2" }],
      }),
    });
  });

  await page.goto("/pos/receive");

  // 1. Choose supplier -> draft PO is hidden, sent PO is selectable
  await page
    .getByLabel(/Supplier/)
    .first()
    .selectOption("sup-1");
  const poSelect = page.getByLabel(/Purchase order/);
  await expect(poSelect).not.toContainText("PO-DRAFT");
  await poSelect.selectOption("po-1");

  await expect(page.getByTestId("gr-line-0")).toContainText("Miniket Rice");
  await expect(page.getByTestId("gr-total")).toContainText("700.00");

  // 2. Scan a batch-tracked item -> missing cost/batch/expiry blocks posting
  const search = page.getByLabel("Search or scan a product");
  await search.fill("NAPA-500");
  await search.press("Enter");
  const line1 = page.getByTestId("gr-line-1");
  await expect(line1).toContainText("Napa 500mg");

  await page.getByTestId("post-gr-btn").click();
  await expect(line1).toContainText("Enter a valid cost");
  expect(postedBodies).toHaveLength(0);

  await line1.getByLabel(/Quantity/).fill("10");
  await line1.getByLabel(/Unit cost/).fill("10");
  await line1.getByLabel(/Batch number/).fill("BATCH-9");
  await line1.getByLabel(/Expiry date/).fill("2027-09-30");
  await page.getByLabel("Supplier invoice #").fill("INV-55");

  await expect(page.getByTestId("gr-total")).toContainText("800.00");
  await page.getByTestId("post-gr-btn").click();

  await expect(page.getByTestId("gr-completed")).toContainText("GR-0001");
  expect(postedBodies).toHaveLength(1);
  expect(postedBodies[0]).toMatchObject({
    supplier_id: "sup-1",
    purchase_order_id: "po-1",
    supplier_invoice_no: "INV-55",
    items: [
      {
        variant_id: "v-rice",
        unit_id: "u-kg",
        quantity: "10",
        unit_cost: "70.00",
        purchase_order_item_id: "poi-1",
      },
      {
        variant_id: "v-napa",
        unit_id: "u-box",
        quantity: "10",
        unit_cost: "10.00",
        batch_no: "BATCH-9",
        expiry_date: "2027-09-30",
      },
    ],
  });
  expect(typeof postedBodies[0].client_request_id).toBe("string");
});

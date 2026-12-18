import { expect, test } from "@playwright/test";

import { ean13CheckDigit } from "../src/lib/hardware/scanner";
import { makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F2-06: Receipt template editor (PG-44) and Barcode labels designer (PG-25).

const OWNER_PERMS = ["shop.settings.update", "catalog.view", "catalog.manage"];

const BRANCHES = [
  { id: "b1", name: "Mirpur", address: "Dhaka", phone: "+8801", is_active: true },
  { id: "b2", name: "Banani", address: "Dhaka", phone: "+8802", is_active: true },
];

const SHOP_TEMPLATE = {
  level: "shop",
  branch_id: null,
  paper_width: "80",
  language: "en",
  header_text: "Welcome to Demo Grocery",
  footer_text: "Thank you!",
  show_qr: true,
  logo_url: null,
  layout: { show_cashier: true, show_register: true, show_tax_breakdown: true },
};

const BRANCH_TEMPLATE = {
  level: "default",
  branch_id: "b2",
  paper_width: "80",
  language: "en",
  header_text: "",
  footer_text: "",
  show_qr: true,
  logo_url: null,
  layout: {},
};

const VALID_EAN13 = `200000000001${ean13CheckDigit("200000000001")}`;

const VARIANTS = [
  {
    id: "v-rice",
    product_id: "p-rice",
    sku: "RICE-1KG",
    name: "Miniket Rice",
    option_values: {},
    sale_price: "78.00",
    cost_price: "60.00",
    is_default: true,
    scale_plu: null,
    status: "active",
    barcodes: [{ id: "bc1", barcode: VALID_EAN13, unit_id: "u-kg", is_primary: true }],
    conversions: [],
    combo_items: [],
  },
  {
    id: "v-polo",
    product_id: "p-polo",
    sku: "POLO-M",
    name: "Polo Shirt",
    option_values: { size: "M" },
    sale_price: "650.00",
    cost_price: "400.00",
    is_default: false,
    scale_plu: null,
    status: "active",
    barcodes: [],
    conversions: [],
    combo_items: [],
  },
];

const LABEL_DATA = [
  {
    variant_id: "v-rice",
    name: "Miniket Rice",
    name_bn: "মিনিকেট চাল",
    sku: "RICE-1KG",
    barcode: VALID_EAN13,
    barcode_format: "ean13",
    price: "78.00",
  },
  {
    variant_id: "v-polo",
    name: "Polo Shirt · M",
    name_bn: "পোলো শার্ট · M",
    sku: "POLO-M",
    barcode: null,
    barcode_format: null,
    price: "650.00",
  },
];

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  await stub(page, "auth/me", 200, makeMe({ permissions: OWNER_PERMS }));
});

test("PG-44 receipt format: switch branch, live preview, save template and upload logo", async ({
  page,
}) => {
  await stub(page, "branches", 200, paged(BRANCHES), "GET");

  const savedBodies: Record<string, unknown>[] = [];
  let logoUploads = 0;

  await page.route(/\/api\/v1\/receipt-templates(\?.*)?$/, (route) => {
    const method = route.request().method();
    if (method === "GET") {
      const branchId = new URL(route.request().url()).searchParams.get("branch_id");
      const data = branchId === "b2" ? BRANCH_TEMPLATE : SHOP_TEMPLATE;
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(data) });
    }
    if (method === "PUT") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      savedBodies.push(body);
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          ...SHOP_TEMPLATE,
          ...body,
          level: body.branch_id ? "branch" : "shop",
        }),
      });
    }
    return route.fallback();
  });

  await page.route("**/api/v1/receipt-templates/logo", (route) => {
    logoUploads += 1;
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        logo_url:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      }),
    });
  });

  await page.goto("/admin/settings/receipt");
  await expect(page.getByTestId("template-level")).toContainText("Shop default");
  await expect(page.getByTestId("template-live-preview")).toContainText("Welcome to Demo Grocery");

  // Switch to Banani branch -> shows Built-in default, then save as 58 mm override
  await page.getByLabel("Editing template for").selectOption("b2");
  await expect(page.getByTestId("template-level")).toContainText("Built-in default");

  await page.getByLabel("Paper width").selectOption("58");
  await page.getByLabel("Header text").fill("Banani Express");
  await page.getByLabel("Footer text").fill("Visit again!");
  await expect(page.getByTestId("template-live-preview")).toContainText("Banani Express");
  await expect(page.getByTestId("template-live-preview")).toContainText("Visit again!");

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByTestId("template-level")).toContainText("Branch override");
  expect(savedBodies[0]).toMatchObject({
    branch_id: "b2",
    paper_width: "58",
    language: "en",
    header_text: "Banani Express",
    footer_text: "Visit again!",
  });

  // Upload invalid file refused before request; valid PNG uploaded and rendered in preview
  const fileInput = page.getByLabel(/Upload logo|Replace logo/);
  await fileInput.setInputFiles({
    name: "logo.gif",
    mimeType: "image/gif",
    buffer: Buffer.from("GIF89a"),
  });
  await expect(page.getByText("Choose a PNG or JPEG picture.")).toBeVisible();
  expect(logoUploads).toBe(0);

  await fileInput.setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  });
  await expect(page.getByText("Logo updated.")).toBeVisible();
  expect(logoUploads).toBe(1);
  await expect(
    page.getByTestId("template-live-preview").getByRole("img", { name: "Receipt logo" }),
  ).toBeVisible();
});

test("PG-25 barcode labels: pick variants, set copies, preview SVG sheet and print PDF", async ({
  page,
}) => {
  await page.route(/\/api\/v1\/variants(\?.*)?$/, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(paged(VARIANTS)) }),
  );
  const labelQueries: string[] = [];
  await page.route(/\/api\/v1\/labels(\?.*)?$/, (route) => {
    const ids = new URL(route.request().url()).searchParams.get("variant_ids") ?? "";
    labelQueries.push(ids);
    const wanted = new Set(ids.split(",").filter(Boolean));
    const rows = LABEL_DATA.filter((l) => wanted.has(l.variant_id));
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(rows) });
  });

  await page.goto("/admin/catalog/labels");
  await expect(page.getByTestId("labels-empty")).toBeVisible();

  // Select both variants
  const list = page.getByTestId("label-variant-list");
  await list.getByText("RICE-1KG").click();
  await list.getByText("POLO-M").click();

  // Increase copies of RICE-1KG to 2 -> 3 total label tiles
  await page.getByLabel("Copies for RICE-1KG").fill("2");
  const sheet = page.getByTestId("label-sheet-preview");
  await expect(sheet.getByTestId("label-tile")).toHaveCount(3);
  await expect(sheet).toContainText("Miniket Rice");
  await expect(sheet).toContainText(VALID_EAN13);
  await expect(sheet).toContainText("No barcode (using SKU)");
  expect(labelQueries.at(-1)).toBe("v-rice,v-polo");

  // Browser print / Save PDF button calls window.print()
  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  await page.getByTestId("print-labels-btn").click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed))
    .toBe(1);
});

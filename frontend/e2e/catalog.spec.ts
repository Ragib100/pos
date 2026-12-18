import { expect, test, type Page, type Route } from "@playwright/test";

import { makeProduct, makeVariant, TAX_RATES, UNITS } from "../src/test/catalog-fixtures";
import { makeMe } from "../src/test/fixtures";
import { capture, paged, stub } from "./helpers/api";

// F2-02: catalog screens (PG-17 to PG-24) against stubbed API answers shaped like contracts/schema.yml.

const MANAGER = [
  "catalog.view",
  "catalog.manage",
  "product.cost.view",
  "product.price.update",
  "report.sales",
];
const CATEGORIES = [
  { id: "food", parent_id: null, name: "Food", name_bn: "খাবার", sort_order: 1 },
  { id: "rice", parent_id: "food", name: "Rice", name_bn: "চাল", sort_order: 0 },
  { id: "drinks", parent_id: null, name: "Drinks", name_bn: "পানীয়", sort_order: 2 },
];
const BRANCHES = [
  {
    id: "b1",
    code: "MIR",
    name: "Mirpur",
    address: "",
    phone: "",
    bin_number: "",
    status: "active",
  },
  {
    id: "b2",
    code: "DHN",
    name: "Dhanmondi",
    address: "",
    phone: "",
    bin_number: "",
    status: "active",
  },
];
const ATTRIBUTES = [
  {
    id: "a1",
    key: "fabric",
    label: "Fabric",
    label_bn: "কাপড়",
    data_type: "select",
    is_required: true,
    options: ["Cotton", "Silk"],
    is_searchable: true,
    sort_order: 1,
  },
];

/** Answers GET on a list path, with or without a query string; records each query. */
async function list(page: Page, path: string, body: unknown) {
  const queries: URLSearchParams[] = [];
  await page.route(new RegExp(`/api/v1/${path}(\\?.*)?$`), (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    queries.push(new URL(route.request().url()).searchParams);
    const answer = Array.isArray(body) && path !== "approvals/managers" ? paged(body) : body;
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(answer) });
  });
  return queries;
}

async function signIn(page: Page, modules: Record<string, boolean> = {}) {
  await stub(
    page,
    "auth/me",
    200,
    makeMe({
      permissions: MANAGER,
      context: {
        role: { id: "rm", name: "Manager", max_discount_percent: "10.00", is_owner: false },
        shop: { ...makeMe().context!.shop, enabled_modules: modules },
      },
    }),
  );
}

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  await signIn(page);
  await list(page, "categories", CATEGORIES);
  await list(page, "brands", [{ id: "br1", name: "ACI" }]);
  await list(page, "units", UNITS);
  await list(page, "tax-rates", TAX_RATES);
  await list(page, "attribute-definitions", []);
  await list(page, "branches", BRANCHES);
  await list(page, "branch-variants", []);
});

test("categories: the tree is nested and a sub-category is saved under its parent", async ({
  page,
}) => {
  const create = await capture(page, "categories", 201, {
    ...CATEGORIES[1],
    id: "oil",
    name: "Oil",
  });
  await page.goto("/admin/catalog/categories");
  await expect(page.getByRole("navigation", { name: "Catalog" }).getByRole("link")).toHaveCount(8);
  const names = page.getByRole("row").locator("td:first-child");
  await expect(names).toHaveText(["Food", "└ Rice", "Drinks"]);

  await page.getByRole("button", { name: "New category" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Parent category").selectOption({ label: "Food" });
  await dialog
    .getByLabel(/^Name\b/)
    .first()
    .fill("Oil");
  await dialog.getByLabel(/^Name in Bangla/).fill("তেল");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  expect(create).toEqual([{ parent_id: "food", name: "Oil", name_bn: "তেল", sort_order: 0 }]);
});

test("tax rates: zero-rated forces 0% VAT; supplementary duty is sent", async ({ page }) => {
  const create = await capture(page, "tax-rates", 201, TAX_RATES[0]);
  await page.goto("/admin/catalog/tax-rates");
  await expect(page.getByRole("cell", { name: "VAT 15%", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "New tax rate" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill("Cigarette SD");
  await dialog.getByLabel(/^VAT rate/).fill("15");
  await dialog.getByLabel(/^Supplementary duty/).fill("65");
  await dialog.getByLabel(/^Tax type/).selectOption("zero");
  await expect(dialog.getByLabel(/^VAT rate/)).toBeDisabled();
  await expect(dialog.getByLabel(/^VAT rate/)).toHaveValue("0.00");
  await dialog.getByLabel(/^Tax type/).selectOption("standard");
  await dialog.getByLabel(/^VAT rate/).fill("15");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  expect(create[0]).toMatchObject({
    name: "Cigarette SD",
    tax_type: "standard",
    rate_percent: "15.00",
    sd_percent: "65.00",
    is_inclusive: false,
    status: "active",
  });
});

test("custom fields: a choice field needs choices", async ({ page }) => {
  const create = await capture(page, "attribute-definitions", 201, ATTRIBUTES[0]);
  await page.goto("/admin/catalog/attributes");
  await page.getByRole("button", { name: "New field" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Key/).fill("fabric");
  await dialog
    .getByLabel(/^Label\b/)
    .first()
    .fill("Fabric");
  await dialog.getByLabel(/^Field type/).selectOption("select");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Add at least one choice")).toBeVisible();
  await dialog.getByLabel(/^Choices/).fill("Cotton\nSilk\n");
  await dialog.getByText("Required", { exact: true }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  expect(create[0]).toMatchObject({
    key: "fabric",
    label: "Fabric",
    data_type: "select",
    options: ["Cotton", "Silk"],
    is_required: true,
  });
});

test("products: filters go to the list call and a scanned barcode opens its product", async ({
  page,
}) => {
  const queries = await list(page, "products", [
    makeProduct(),
    makeProduct({
      id: "p2",
      name: "Polo Shirt",
      name_bn: "",
      product_type: "variable",
      variants: [
        makeVariant({ id: "a", sale_price: "650.00" }),
        makeVariant({ id: "b", sale_price: "690.00" }),
      ],
    }),
  ]);
  await stub(
    page,
    "variants?barcode=8901234567890",
    200,
    paged([makeVariant({ product_id: "p2" })]),
  );
  await stub(page, "products/p2", 200, makeProduct({ id: "p2", name: "Polo Shirt" }));
  await page.goto("/admin/catalog/products");
  await expect(page.getByText(/650\.00 – .*690\.00/)).toBeVisible();
  await expect(page.getByText("2 variants")).toBeVisible();

  await page.getByLabel("Category").selectOption("rice");
  await expect(page).toHaveURL(/category_id=rice/);
  await page.getByLabel("Track batches").selectOption("yes");
  await expect(page).toHaveURL(/category_id=rice/);
  await expect.poll(() => queries.at(-1)?.toString()).toBe("category_id=rice&track_batches=true");
  await expect(page.getByRole("link", { name: "Export CSV" })).toHaveAttribute(
    "href",
    "/api/v1/products/export?format=csv&category_id=rice&track_batches=true",
  );

  const box = page.getByLabel("Open by barcode");
  await box.fill("৮৯০১২৩৪৫৬৭৮৯০");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/admin\/catalog\/products\/p2$/);
});

test("new product with variants: options, two rows and one create call", async ({ page }) => {
  await signIn(page, { variants: true });
  await page.unroute(/\/api\/v1\/attribute-definitions(\?.*)?$/);
  await list(page, "attribute-definitions", ATTRIBUTES);
  const created = makeProduct({ id: "p9", name: "Polo Shirt", product_type: "variable" });
  const create = await capture(page, "products", 201, created);
  await stub(page, "products/p9", 200, created);
  await page.goto("/admin/catalog/products/new");

  await page
    .getByLabel(/^Name\b/)
    .first()
    .fill("Polo Shirt");
  await page.getByLabel(/^Base unit/).selectOption("u-pcs");
  await page.getByLabel(/^Product type/).selectOption("variable");
  await page.getByLabel(/^Fabric/).selectOption("Cotton");
  await page.getByLabel(/^Option names/).fill("Size");
  await page.getByRole("button", { name: "Add variant" }).click();
  const rows = page.getByTestId("variant-rows");
  await rows.getByTestId("variant-0").getByLabel("Size").fill("M");
  await rows.getByTestId("variant-0").getByLabel(/^SKU/).fill("POLO-M");
  await rows
    .getByTestId("variant-0")
    .getByLabel(/^Sale price/)
    .fill("650");
  await rows
    .getByTestId("variant-0")
    .getByLabel(/^Barcodes/)
    .fill("111 222");
  await rows.getByTestId("variant-1").getByLabel("Size").fill("L");
  await rows.getByTestId("variant-1").getByLabel(/^SKU/).fill("polo-m");
  await rows
    .getByTestId("variant-1")
    .getByLabel(/^Sale price/)
    .fill("690");
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page.getByText("Each variant needs its own SKU")).toBeVisible();

  await rows.getByTestId("variant-1").getByLabel(/^SKU/).fill("POLO-L");
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog\/products\/p9$/);
  expect(create[0]).toMatchObject({
    name: "Polo Shirt",
    base_unit_id: "u-pcs",
    tax_rate_id: "t-std",
    product_type: "variable",
    attributes: { fabric: "Cotton" },
    variants: [
      {
        sku: "POLO-M",
        name: "M",
        option_values: { Size: "M" },
        sale_price: "650.00",
        barcodes: ["111", "222"],
      },
      {
        sku: "POLO-L",
        name: "L",
        option_values: { Size: "L" },
        sale_price: "690.00",
        barcodes: [],
      },
    ],
  });
});

test("edit product: a price change patches the variant; barcodes and pack sizes", async ({
  page,
}) => {
  const product = makeProduct({
    variants: [makeVariant({ barcodes: [{ id: "bc1", barcode: "8901234567890", unit_id: null }] })],
  });
  await stub(page, "products/p1", 200, product, "GET");
  const productPatch = await capture(page, "products/p1", 200, product, "PATCH");
  const variantPatch = await capture(page, "variants/v1", 200, product.variants[0], "PATCH");
  const generate = await capture(page, "variants/v1/barcodes/generate", 200, {
    barcode: "2000000000015",
  });
  const pack = await capture(page, "variants/v1/conversions", 201, {
    id: "c1",
    unit: { id: "u-sack", code: "sack", allows_decimal: false },
    factor_to_base: "25.000",
    sale_price: "1900.00",
  });
  await page.goto("/admin/catalog/products/p1");
  await expect(page.getByRole("heading", { name: "Miniket Rice" })).toBeVisible();
  await expect(page.getByLabel(/^Product type/)).toBeDisabled();
  await page.getByLabel(/^Sale price/).fill("80");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  expect(productPatch[0]).toMatchObject({ name: "Miniket Rice", base_unit_id: "u-kg" });
  expect(productPatch[0]).not.toHaveProperty("product_type");
  expect(variantPatch).toEqual([{ sale_price: "80.00" }]);

  const extras = page.getByTestId("variant-extras");
  await expect(extras.getByTestId("barcode-list")).toContainText("8901234567890");
  await extras.getByRole("button", { name: "Generate" }).click();
  await expect.poll(() => generate.length).toBe(1);

  await extras.getByLabel("Unit").selectOption("u-sack");
  await extras.getByLabel("How many kg").fill("25");
  await extras.getByLabel("Pack price").fill("1900");
  await extras.getByRole("button", { name: "Add" }).last().click();
  await expect.poll(() => pack.length).toBe(1);
  expect(pack[0]).toEqual({ unit_id: "u-sack", factor_to_base: "25", sale_price: "1900.00" });
});

test("import: a file with problems shows them; a clean file imports in one request", async ({
  page,
}) => {
  const modes: string[] = [];
  let attempt = 0;
  await page.route("**/api/v1/products/import", async (route) => {
    const body = route.request().postData() ?? "";
    const mode = /name="mode"\r\n\r\n(\w+)/.exec(body)?.[1] ?? "";
    modes.push(mode);
    attempt += 1;
    const answer =
      mode === "apply"
        ? { rows_total: 3, rows_created: 2, rows_updated: 1, errors: [] }
        : attempt === 1
          ? {
              rows_total: 3,
              rows_ok: 2,
              errors: [{ row: 3, field: "sale_price", message: "Not a number" }],
            }
          : { rows_total: 3, rows_ok: 3, errors: [] };
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(answer) });
  });
  await page.goto("/admin/catalog/import");
  await expect(page.getByRole("link", { name: "CSV template" })).toHaveAttribute(
    "href",
    "/api/v1/products/import-template?format=csv",
  );
  const file = page.getByLabel("File (CSV or Excel)");
  const csv = (name: string) => ({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from("sku,name\nA,Rice\n"),
  });

  await file.setInputFiles({
    name: "products.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("x"),
  });
  await expect(page.getByText("Choose a .csv or .xlsx file.")).toBeVisible();

  await file.setInputFiles(csv("products.csv"));
  await expect(page.getByTestId("check-result")).toContainText(
    "3 rows checked: 2 ready, 1 problems.",
  );
  await expect(page.getByRole("cell", { name: "Not a number" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import" })).toBeDisabled();

  await file.setInputFiles(csv("products-fixed.csv"));
  await expect(page.getByText("No problems found. You can import the file.")).toBeVisible();
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByTestId("import-summary")).toContainText(
    "2 created, 1 updated, 0 problems",
  );
  expect(modes).toEqual(["dry_run", "dry_run", "apply"]);
});

test("product picture: wrong files are refused before upload; a PNG is uploaded", async ({
  page,
}) => {
  await stub(page, "products/p1", 200, makeProduct(), "GET");
  const uploads: string[] = [];
  await page.route("**/api/v1/products/p1/image", async (route) => {
    uploads.push(route.request().headers()["content-type"] ?? "");
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ image_url: "/media-signed/rice.png" }),
    });
  });
  await page.route("**/media-signed/rice.png", (route) =>
    route.fulfill({ contentType: "image/png", body: Buffer.from([0x89, 0x50, 0x4e, 0x47]) }),
  );
  await page.goto("/admin/catalog/products/p1");
  const input = page.getByLabel("Add a picture");
  await input.setInputFiles({
    name: "rice.gif",
    mimeType: "image/gif",
    buffer: Buffer.from("GIF8"),
  });
  await expect(page.getByText("Choose a PNG or JPEG picture.")).toBeVisible();
  await input.setInputFiles({
    name: "big.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.alloc(2 * 1024 * 1024 + 1),
  });
  await expect(page.getByText("The picture is larger than 2 MB.")).toBeVisible();
  expect(uploads).toEqual([]);

  await input.setInputFiles({
    name: "rice.png",
    mimeType: "image/png",
    buffer: Buffer.from([0x89, 0x50]),
  });
  await expect(page.getByText("Picture saved.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Picture of Miniket Rice" })).toHaveAttribute(
    "src",
    "/media-signed/rice.png",
  );
  expect(uploads).toHaveLength(1);
  expect(uploads[0]).toMatch(/^multipart\/form-data; boundary=/);
});

test("typed pack-size values survive a barcode change on the same product", async ({ page }) => {
  const product = makeProduct();
  await stub(page, "products/p1", 200, product, "GET");
  await capture(page, "variants/v1/barcodes/generate", 200, { barcode: "2000000000015" });
  await page.goto("/admin/catalog/products/p1");
  const extras = page.getByTestId("variant-extras");
  await page.getByLabel(/^Description/).fill("Unsaved note");
  await extras.getByLabel("Unit").selectOption("u-sack");
  await extras.getByLabel("How many kg").fill("25");
  await extras.getByLabel("Pack price").fill("1900");

  const refetch = page.waitForResponse((r) => r.url().endsWith("/api/v1/products/p1"));
  await extras.getByRole("button", { name: "Generate" }).click();
  await refetch;

  await expect(extras.getByLabel("Unit")).toHaveValue("u-sack");
  await expect(extras.getByLabel("How many kg")).toHaveValue("25");
  await expect(extras.getByLabel("Pack price")).toHaveValue("1900.00");
  await expect(extras.getByRole("button", { name: "Add" }).last()).toBeEnabled();
  await expect(page.getByLabel(/^Description/)).toHaveValue("Unsaved note");
});

test("branch tab: a branch price and minimum stock are saved for the chosen branch", async ({
  page,
}) => {
  await stub(page, "products/p1", 200, makeProduct(), "GET");
  await page.unroute(/\/api\/v1\/branch-variants(\?.*)?$/);
  const reads = await list(page, "branch-variants", [
    { variant_id: "v1", branch_id: "b2", sale_price: "80.00", min_stock: "5.000", is_active: true },
  ]);
  const puts: unknown[] = [];
  await page.route("**/api/v1/branch-variants", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    puts.push(route.request().postDataJSON());
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        variant_id: "v1",
        branch_id: "b2",
        sale_price: null,
        min_stock: "10.000",
        is_active: false,
      }),
    });
  });
  await page.goto("/admin/catalog/products/p1");
  const tab = page.getByTestId("branch-tab");
  await tab.getByLabel("Branch", { exact: true }).selectOption("b2");
  const row = tab.getByTestId("branch-row-RICE-1KG");
  await expect(row.getByLabel(/^Branch price/)).toHaveValue("80.00");
  await expect(row.getByRole("button", { name: "Save" })).toBeDisabled();

  await row.getByLabel(/^Branch price/).fill("");
  await row.getByLabel(/^Minimum stock/).fill("10");
  await row.getByLabel("Sold here").click();
  await row.getByRole("button", { name: "Save" }).click();
  await expect(row.getByText("Saved.")).toBeVisible();
  expect(puts).toEqual([
    { branch_id: "b2", variant_id: "v1", sale_price: null, min_stock: "10", is_active: false },
  ]);
  expect(reads.map((q) => q.get("branch_id"))).toEqual(expect.arrayContaining(["b1", "b2"]));
  expect(reads.at(-1)?.get("product_id")).toBe("p1");
});

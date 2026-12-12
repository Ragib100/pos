import { expect, test, type Page, type Route } from "@playwright/test";

import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { envelope, paged, stub } from "./helpers/api";

// F2-03: inventory screens (PG-26 to PG-30) and the manager approval dialog (PG-39).

const STAFF = [
  "stock.view",
  "stock.opening",
  "stock.adjust",
  "stock.count",
  "product.cost.view",
  "catalog.view",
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
const RICE = {
  id: "v-rice",
  sku: "RICE-1KG",
  name: "",
  product_id: "p-rice",
  product_name: "Miniket Rice",
  product_name_bn: "মিনিকেট চাল",
  unit_code: "kg",
};
const NAPA = {
  ...RICE,
  id: "v-napa",
  sku: "NAPA",
  product_id: "p-napa",
  product_name: "Napa 500",
  product_name_bn: "নাপা",
  unit_code: "pcs",
};
const BATCH = { id: "bt1", batch_no: "N-101", expiry_date: "2026-12-20" };
const USER = { id: "u1", full_name: "Rahim Uddin" };

/** Answers GET on a list path with or without a query; records each query. */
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

/** Records bodies of one method on an exact path and answers with a list of responses in turn. */
async function sequence(
  page: Page,
  path: string,
  method: string,
  answers: { status: number; body: unknown }[],
) {
  const bodies: unknown[] = [];
  await page.route(`**/api/v1/${path}`, (route) => {
    if (route.request().method() !== method) return route.fallback();
    bodies.push(route.request().postDataJSON());
    const answer = answers[Math.min(bodies.length - 1, answers.length - 1)];
    return route.fulfill({
      status: answer.status,
      contentType: "application/json",
      body: JSON.stringify(answer.body),
    });
  });
  return bodies;
}

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  await stub(page, "auth/me", 200, makeMe({ permissions: STAFF }));
  await list(page, "branches", BRANCHES);
  await list(page, "categories", []);
});

test("stock levels: tabs set the filter, cost columns show and low rows stand out", async ({
  page,
}) => {
  const queries = await list(page, "stock/levels", [
    {
      variant: RICE,
      batch: null,
      quantity_on_hand: "4.000",
      min_stock: "10.000",
      avg_cost: "70.00",
      stock_value: "280.00",
    },
    {
      variant: NAPA,
      batch: BATCH,
      quantity_on_hand: "200.000",
      min_stock: "0.000",
      avg_cost: "1.10",
      stock_value: "220.00",
    },
  ]);
  await page.goto("/admin/stock");
  await expect(page.getByRole("navigation", { name: "Stock" }).getByRole("link")).toHaveCount(4);
  await expect(page.getByRole("columnheader", { name: "Value" })).toBeVisible();
  await expect(page.getByTestId("stock-total")).toContainText("500.00");
  await expect(page.getByRole("cell", { name: "4 kg" }).locator("span")).toHaveClass(
    /text-destructive/,
  );

  await page.getByRole("tab", { name: "Low stock" }).click();
  await expect.poll(() => queries.at(-1)?.get("low_stock")).toBe("true");
  await page.getByRole("tab", { name: "Expiring" }).click();
  await expect.poll(() => queries.at(-1)?.get("expiring_within_days")).toBe("30");
  await page.getByLabel("Expiring within (days)").fill("7");
  await expect.poll(() => queries.at(-1)?.get("expiring_within_days")).toBe("7");
  await page.getByLabel("Branch").selectOption("b2");
  await expect.poll(() => queries.at(-1)?.get("branch_id")).toBe("b2");
});

test("one item: batches and movements, filtered by type", async ({ page }) => {
  await stub(page, "variants/v-napa", 200, {
    id: "v-napa",
    sku: "NAPA",
    name: "",
    product_id: "p-napa",
  });
  await list(page, "stock/levels", [
    {
      variant: NAPA,
      batch: BATCH,
      quantity_on_hand: "150.000",
      min_stock: null,
      avg_cost: null,
      stock_value: null,
    },
    {
      variant: NAPA,
      batch: { id: "bt2", batch_no: "N-102", expiry_date: "2027-06-01" },
      quantity_on_hand: "50.000",
      min_stock: null,
      avg_cost: null,
      stock_value: null,
    },
  ]);
  const movements = await list(page, "stock/movements", [
    {
      id: "m1",
      branch_id: "b1",
      variant: NAPA,
      batch: BATCH,
      movement_type: "opening",
      quantity_delta: "200.000",
      unit_cost: "1.10",
      reference_type: "opening",
      reference_id: "a1",
      created_by: USER,
      created_at: "2026-12-12T08:00:00Z",
    },
    {
      id: "m2",
      branch_id: "b1",
      variant: NAPA,
      batch: BATCH,
      movement_type: "sale",
      quantity_delta: "-50.000",
      unit_cost: "1.10",
      reference_type: "sale",
      reference_id: "s1",
      created_by: USER,
      created_at: "2026-12-12T09:00:00Z",
    },
  ]);
  await page.goto("/admin/stock/v-napa");
  await expect(page.getByRole("heading", { name: "Napa 500" })).toBeVisible();
  await expect(page.getByTestId("on-hand")).toHaveText("200 pcs");
  await expect(page.getByRole("cell", { name: "-50" })).toBeVisible();
  await page.getByLabel("Type").selectOption("sale");
  await expect.poll(() => movements.at(-1)?.get("movement_type")).toBe("sale");
  expect(movements.at(-1)?.get("variant_id")).toBe("v-napa");
});

test("opening stock: batch items need batch and expiry; one request with a retry key", async ({
  page,
}) => {
  const napa = makeLookupItem({
    variant_id: "v-napa",
    product_id: "p-napa",
    name: "Napa 500",
    name_bn: "নাপা",
    sku: "NAPA",
    unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
    track_batches: true,
    has_expiry: true,
    stock_on_hand: "0.000",
  });
  await page.route("**/api/v1/variants/lookup?**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify([napa]) }),
  );
  const saves = await sequence(page, "stock/opening", "POST", [
    { status: 201, body: { adjustment_id: "a1", adjustment_no: "ADJ-0001", movements_created: 1 } },
  ]);
  await page.goto("/admin/stock/opening");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8901234567890");
  await box.press("Enter");
  const row = page.getByTestId("opening-NAPA");
  await expect(row).toContainText("Napa 500");

  await page.getByRole("button", { name: "Save 1 item" }).click();
  await expect(row.getByText("Batch number is needed")).toBeVisible();
  await expect(row.getByText("Expiry date is needed")).toBeVisible();
  expect(saves).toEqual([]);

  await row.getByLabel(/^Quantity/).fill("200");
  await row.getByLabel(/^Cost per unit/).fill("1.1");
  await row.getByLabel(/^Batch/).fill("N-101");
  await row.getByLabel(/^Expiry/).fill("2027-06-30");
  await page.getByRole("button", { name: "Save 1 item" }).click();
  await expect(page.getByTestId("opening-done")).toContainText("ADJ-0001");
  await expect(page.getByTestId("opening-rows")).toHaveCount(0);
  expect(saves).toEqual([
    {
      client_request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      branch_id: "b1",
      items: [
        {
          variant_id: "v-napa",
          quantity: "200",
          unit_cost: "1.10",
          unit_id: null,
          batch_no: "N-101",
          expiry_date: "2027-06-30",
        },
      ],
    },
  ]);
});

test("adjustment: posting asks a manager when required, then retries with the approval", async ({
  page,
}) => {
  const draft = {
    id: "adj1",
    branch_id: "b1",
    adjustment_no: "ADJ-0002",
    adjustment_type: "adjustment",
    status: "draft",
    reason: { id: "r1", name: "Damaged", name_bn: "নষ্ট" },
    note: "",
    created_by: USER,
    approved_by: null,
    created_at: "2026-12-13T08:00:00Z",
    posted_at: null,
    items: [{ id: "i1", variant: RICE, batch: null, quantity_delta: "-2.000" }],
  };
  await list(page, "adjustments", [draft]);
  await stub(page, "adjustments/adj1", 200, draft, "GET");
  const posts = await sequence(page, "adjustments/adj1/post", "POST", [
    { status: 403, body: envelope("APPROVAL_REQUIRED") },
    {
      status: 200,
      body: { ...draft, status: "posted", approved_by: { id: "u9", full_name: "Karim Mia" } },
    },
  ]);
  await list(page, "approvals/managers", [{ user_id: "u9", full_name: "Karim Mia" }]);
  const approvals = await sequence(page, "approvals", "POST", [
    { status: 401, body: envelope("AUTH_INVALID_CREDENTIALS") },
    { status: 201, body: { approval_id: "ap1", expires_at: "2026-12-13T08:05:00Z" } },
  ]);

  await page.goto("/admin/stock/adjustments");
  await page.getByRole("cell", { name: "ADJ-0002" }).click();
  await page.getByRole("button", { name: "Post" }).click();
  const approval = page.getByRole("dialog", { name: "Manager approval" });
  await expect(approval).toContainText("Posting this stock adjustment needs a manager.");
  // The only manager is chosen for you; the keypad then takes focus.
  await expect(approval.getByRole("button", { name: "Karim Mia" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(approval.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(approval.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("1111");
  await page.keyboard.press("Enter");
  await expect(approval.getByText("Wrong PIN.")).toBeVisible();
  await page.keyboard.type("4321");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Posted. Stock has been updated.")).toBeVisible();

  expect(approvals.at(-1)).toEqual({
    action: "stock_adjustment",
    manager_user_id: "u9",
    pin: "4321",
    entity_type: "stock_adjustment",
    entity_id: "adj1",
    note: "",
  });
  expect(posts).toEqual([{ approval_id: null }, { approval_id: "ap1" }]);
});

test("new adjustment: reason and a signed change are saved as a draft", async ({ page }) => {
  await list(page, "adjustments", []);
  await list(page, "adjustment-reasons", [{ id: "r1", name: "Damaged", name_bn: "নষ্ট" }]);
  await page.route("**/api/v1/variants/lookup?**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify([makeLookupItem()]) }),
  );
  const created = await sequence(page, "adjustments", "POST", [
    {
      status: 201,
      body: {
        id: "adj9",
        branch_id: "b1",
        adjustment_no: "ADJ-0009",
        adjustment_type: "adjustment",
        status: "draft",
        reason: { id: "r1", name: "Damaged", name_bn: "নষ্ট" },
        note: "",
        created_by: USER,
        approved_by: null,
        created_at: "2026-12-13T08:00:00Z",
        posted_at: null,
        items: [],
      },
    },
  ]);
  await stub(
    page,
    "adjustments/adj9",
    200,
    { id: "adj9", status: "draft", items: [], adjustment_no: "ADJ-0009", reason: null, note: "" },
    "GET",
  );
  await page.goto("/admin/stock/adjustments");
  await page.getByRole("button", { name: "New adjustment" }).click();
  const dialog = page.getByRole("dialog", { name: "New adjustment" });
  await dialog.getByRole("button", { name: "Save draft" }).click();
  await expect(dialog.getByText("Add at least one item")).toBeVisible();

  await dialog.getByLabel(/^Reason/).selectOption("r1");
  await dialog.getByLabel(/^Note/).fill("Torn bag");
  const box = dialog.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("RICE-1KG");
  await box.press("Enter");
  await dialog.getByLabel(/^Change \(kg\)/).fill("-2.5");
  await dialog.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(() => created.length).toBe(1);
  expect(created[0]).toEqual({
    branch_id: "b1",
    reason_id: "r1",
    note: "Torn bag",
    items: [{ variant_id: "v-rice", batch_id: null, quantity_delta: "-2.5" }],
  });
});

test("count sheet: a counted row saves on leaving it; complete posts after confirming", async ({
  page,
}) => {
  const count = {
    id: "c1",
    branch_id: "b1",
    status: "in_progress",
    started_by: USER,
    started_at: "2026-12-13T07:00:00Z",
    completed_at: null,
    items: [
      { id: "ci1", variant: RICE, batch: null, system_qty: "40.000", counted_qty: null },
      { id: "ci2", variant: NAPA, batch: BATCH, system_qty: "200.000", counted_qty: "200.000" },
    ],
  };
  // Like the server: once completed, reading the count returns it completed.
  let current: object = count;
  await page.route("**/api/v1/counts/c1", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ contentType: "application/json", body: JSON.stringify(current) })
      : route.fallback(),
  );
  const puts = await sequence(page, "counts/c1/items", "PUT", [
    {
      status: 200,
      body: { ...count, items: [{ ...count.items[0], counted_qty: "38.500" }, count.items[1]] },
    },
  ]);
  const done = { ...count, status: "completed", completed_at: "2026-12-13T09:00:00Z" };
  const completes: unknown[] = [];
  await page.route("**/api/v1/counts/c1/complete", (route) => {
    completes.push(route.request().postDataJSON());
    current = done;
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(done) });
  });
  await page.goto("/admin/stock/counts/c1");
  await expect(page.getByText("1 of 2 counted")).toBeVisible();
  const input = page.getByLabel("Counted RICE-1KG");
  await input.fill("38.5");
  await expect(page.getByTestId("diff-RICE-1KG")).toHaveText("-1.5");
  await input.blur();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0]).toEqual({ items: [{ item_id: "ci1", counted_qty: "38.5" }] });

  await page.getByLabel("Only rows with a difference").check();
  await expect(page.getByRole("row")).toHaveCount(2);

  await page.getByRole("button", { name: "Complete count" }).click();
  await expect(page.getByRole("alertdialog").or(page.getByRole("dialog"))).toContainText(
    "2 of 2 rows counted; 1 differ.",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Complete count" })
    .or(page.getByRole("alertdialog").getByRole("button", { name: "Complete count" }))
    .click();
  await expect(page.getByText("This count is completed. Corrections were posted.")).toBeVisible();
  expect(completes).toEqual([{ approval_id: null }]);
});

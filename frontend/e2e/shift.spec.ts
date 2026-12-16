import { expect, test, type Page } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { envelope, stub } from "./helpers/api";

// F1-04: open shift (PG-34), cash in and out (PG-35), close shift and Z-report (PG-36).

const SHIFT = {
  id: "sh1",
  branch: { id: "b1", name: "Mirpur" },
  register: { id: "r1", name: "Counter 1" },
  user: { id: "u1", full_name: "Rahim Uddin" },
  status: "open",
  opening_cash: "2000.00",
  expected_cash: null,
  counted_cash: null,
  cash_difference: null,
  close_note: "",
  opened_at: "2026-12-13T03:00:00Z",
  closed_at: null,
};
const SUMMARY = {
  opening_cash: "2000.00",
  sales_count: 42,
  sales_total: "18450.00",
  by_payment_method: [
    { method: "cash", amount: "12450.00" },
    { method: "mobile", amount: "6000.00" },
  ],
  returns_total: "300.00",
  voids_count: 1,
  voids_total: "120.00",
  cash_in: "500.00",
  cash_out: "1000.00",
  drawer_expenses: "0.00",
  drawer_supplier_payments: "0.00",
  due_collections: "0.00",
  failed_payments: "0.00",
  tax_total: "1650.00",
};

/** Records bodies and answers each call in turn (the last answer repeats). */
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
  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [], next: null }),
    }),
  );
});

test("without a shift the sales screen asks to open one; opening takes the opening cash once", async ({
  page,
}) => {
  // auth.me answers "no shift" until the shift is opened.
  let shiftId: string | null = null;
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(makeMe({ context: { open_shift_id: shiftId } })),
    }),
  );
  await stub(page, "shifts/current", 200, { shift: null }, "GET");
  const opens = await sequence(page, "shifts", "POST", [
    { status: 409, body: envelope("SHIFT_ALREADY_OPEN") },
    { status: 201, body: SHIFT },
  ]);

  await page.goto("/pos");
  await expect(page.getByTestId("no-shift")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Search or scan a product" })).toHaveCount(0);
  await page.getByTestId("no-shift").getByRole("link", { name: "Open shift" }).click();
  await expect(page).toHaveURL(/\/pos\/shift\/open$/);

  await page.getByRole("button", { name: "Open shift" }).click();
  await expect(page.getByText("Enter the opening cash (0 if the drawer is empty)")).toBeVisible();
  const cash = page.getByLabel(/^Opening cash/);
  await cash.fill("2000");
  await page.getByRole("button", { name: "Open shift" }).click();
  await expect(
    page.getByText("You or this register already has an open shift. Close it first."),
  ).toBeVisible();

  shiftId = "sh1";
  await page.getByRole("button", { name: "Open shift" }).click();
  await expect(page).toHaveURL(/\/pos$/);
  await expect(page.getByRole("combobox", { name: "Search or scan a product" })).toBeVisible();
  expect(opens).toHaveLength(2);
  const [first, second] = opens as { client_request_id: string; opening_cash: string }[];
  expect(second).toEqual({
    client_request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    opening_cash: "2000.00",
  });
  // The same key on retry, so a lost answer cannot open two shifts.
  expect(second.client_request_id).toBe(first.client_request_id);
});

test("a shift open on another register is shown with where it is", async ({ page }) => {
  await stub(page, "auth/me", 200, makeMe());
  await stub(
    page,
    "shifts/current",
    200,
    { shift: { ...SHIFT, register: { id: "r9", name: "Counter 3" } } },
    "GET",
  );
  await page.goto("/pos/shift/open");
  await expect(page.getByTestId("shift-elsewhere")).toContainText("Counter 3 (Mirpur)");
  await expect(page.getByLabel(/^Opening cash/)).toHaveCount(0);
});

test("cash out asks a manager when required, then saves with the approval", async ({ page }) => {
  await stub(page, "auth/me", 200, makeMe({ context: { open_shift_id: "sh1" } }));
  await page.route("**/api/v1/shifts/sh1/cash-movements", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          contentType: "application/json",
          body: JSON.stringify([
            {
              id: "m1",
              direction: "in",
              amount: "500.00",
              reason: "Change",
              created_at: "2026-12-13T04:00:00Z",
            },
          ]),
        })
      : route.fallback(),
  );
  const moves = await sequence(page, "shifts/sh1/cash-movements", "POST", [
    { status: 403, body: envelope("APPROVAL_REQUIRED") },
    {
      status: 201,
      body: {
        id: "m2",
        direction: "out",
        amount: "1000.00",
        reason: "Bank deposit",
        created_at: "2026-12-13T05:00:00Z",
      },
    },
  ]);
  await stub(page, "approvals/managers?action=cash_out", 200, [
    { user_id: "u9", full_name: "Karim Mia" },
  ]);
  await stub(
    page,
    "approvals",
    201,
    { approval_id: "ap7", expires_at: "2026-12-13T05:05:00Z" },
    "POST",
  );

  await page.goto("/pos");
  await expect(page.getByRole("combobox", { name: "Search or scan a product" })).toBeFocused();
  await page.keyboard.press("F8");
  const dialog = page.getByRole("dialog", { name: "Cash in and out" });
  await expect(dialog.getByTestId("cash-moves")).toContainText("Change");
  await dialog.getByRole("radio", { name: "Cash out" }).click();
  await dialog.getByRole("button", { name: "Save cash out" }).click();
  await expect(dialog.getByText("Enter an amount above zero")).toBeVisible();
  await dialog.getByLabel(/^Amount/).fill("1000");
  await dialog.getByRole("button", { name: "Bank deposit" }).click();
  await dialog.getByRole("button", { name: "Save cash out" }).click();

  const approval = page.getByRole("dialog", { name: "Manager approval" });
  await expect(approval.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(approval.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("4321");
  await page.keyboard.press("Enter");
  await expect(dialog.getByText("Saved.")).toBeVisible();
  expect(moves).toEqual([
    { direction: "out", amount: "1000.00", reason: "Bank deposit", approval_id: null },
    { direction: "out", amount: "1000.00", reason: "Bank deposit", approval_id: "ap7" },
  ]);
});

test("close shift: summary, note-and-coin count, difference and the Z-report", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(makeMe({ context: { open_shift_id: "sh1" } })),
    }),
  );
  await stub(page, "shifts/current", 200, { shift: SHIFT }, "GET");
  await stub(page, "shifts/sh1/summary", 200, SUMMARY, "GET");
  const closed = {
    ...SHIFT,
    status: "closed",
    expected_cash: "13950.00",
    counted_cash: "13900.00",
    cash_difference: "-50.00",
    closed_at: "2026-12-13T12:00:00Z",
  };
  const report = {
    shift_id: "sh1",
    shop: { id: "s1", name: "Demo Grocery" },
    branch: SHIFT.branch,
    register: SHIFT.register,
    cashier: SHIFT.user,
    opened_at: SHIFT.opened_at,
    closed_at: closed.closed_at,
    generated_at: closed.closed_at,
    summary: {
      ...SUMMARY,
      expected_cash: "13950.00",
      counted_cash: "13900.00",
      cash_difference: "-50.00",
    },
  };
  const closes = await sequence(page, "shifts/sh1/close", "POST", [
    { status: 409, body: envelope("PAYMENT_PENDING") },
    { status: 200, body: { shift: closed, z_report: report } },
  ]);
  await stub(page, "shifts/sh1/z-report", 200, report, "GET");
  await stub(page, "auth/logout", 204, undefined, "POST");

  await page.goto("/pos/shift/close");
  await expect(page.getByTestId("z-sales-total")).toContainText("18,450.00");
  await expect(page.getByText("Mobile banking")).toBeVisible();
  // Blind count: the expected cash is not shown before closing.
  await expect(page.getByText("Expected cash")).toHaveCount(0);

  await page.getByLabel(/^Pieces of .*1,000/).fill("13");
  await page.getByLabel(/^Pieces of .*500\.00$/).fill("1");
  await page.getByLabel(/^Pieces of .*100\.00$/).fill("4");
  await expect(page.getByTestId("counted-total")).toContainText("13,900.00");
  await page
    .getByLabel(/^Pieces of .*50\.00$/)
    .first()
    .fill("1.5");
  await expect(page.getByText("Use whole numbers of notes and coins.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Close shift" })).toBeDisabled();
  await page
    .getByLabel(/^Pieces of .*50\.00$/)
    .first()
    .fill("");

  await page.getByRole("button", { name: "Close shift" }).click();
  const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(confirm).toContainText("13,900.00");
  await confirm.getByRole("button", { name: "Close shift" }).click();
  await expect(
    page.getByText("A payment of this shift is still pending.", { exact: false }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Close shift" }).click();
  await confirm.getByRole("button", { name: "Close shift" }).click();
  await expect(page.getByTestId("close-result")).toContainText(
    "Expected ৳13,950.00, counted ৳13,900.00. Short by ৳50.00",
  );
  await expect(page.getByTestId("close-result")).toContainText("Short by");
  await expect(page.getByTestId("z-report")).toContainText("Demo Grocery");
  await expect(page.getByTestId("z-difference")).toHaveText("Short by৳50.00");
  expect(closes.at(-1)).toEqual({ counted_cash: "13900.00", note: "" });

  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  await page.getByRole("button", { name: "Print Z-report" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed))
    .toBe(1);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/pos\/pin$/);
});

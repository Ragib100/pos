import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { stub } from "./helpers/api";

// F1-07: End-of-shift summary (PG-42, /pos/summary).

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
  opened_at: "2026-12-19T03:00:00Z",
  closed_at: null,
};

const SUMMARY_V1 = {
  opening_cash: "2000.00",
  sales_count: 12,
  sales_total: "8450.00",
  by_payment_method: [
    { method: "cash", amount: "5450.00" },
    { method: "bkash", amount: "3000.00" },
  ],
  returns_total: "250.00",
  voids_count: 1,
  voids_total: "120.00",
  cash_in: "500.00",
  cash_out: "1000.00",
  drawer_expenses: "0.00",
  drawer_supplier_payments: "0.00",
  due_collections: "0.00",
  failed_payments: "0.00",
  tax_total: "450.00",
};

const SUMMARY_V2 = {
  ...SUMMARY_V1,
  sales_count: 14,
  sales_total: "9200.00",
  by_payment_method: [
    { method: "cash", amount: "6200.00" },
    { method: "bkash", amount: "3000.00" },
  ],
};

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-42 shift summary: shows live shift cards, refreshes on click, hides profit, and links to Close shift", async ({
  page,
}) => {
  await stub(page, "auth/me", 200, makeMe({ context: { open_shift_id: "sh1" } }));
  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [], next: null }),
    }),
  );
  await stub(page, "shifts/current", 200, { shift: SHIFT }, "GET");

  let summaryCalls = 0;
  await page.route("**/api/v1/shifts/sh1/summary", (route) => {
    summaryCalls += 1;
    const payload = summaryCalls === 1 ? SUMMARY_V1 : SUMMARY_V2;
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(payload) });
  });

  // Navigate from /pos to /pos/summary
  await page.goto("/pos");
  await page.getByRole("link", { name: "Shift summary" }).click();
  await expect(page).toHaveURL(/\/pos\/summary$/);

  await expect(page.getByTestId("summary-sales-total")).toContainText("8,450.00");
  await expect(page.getByTestId("summary-sales-count")).toHaveText("12 bills");
  await expect(page.getByTestId("summary-returns-total")).toContainText("250.00");
  await expect(page.getByTestId("summary-voids-total")).toContainText("120.00");
  await expect(page.getByTestId("summary-cash-net")).toContainText("500.00");
  await expect(page.getByTestId("summary-by-method")).toContainText("Cash");
  await expect(page.getByTestId("summary-by-method")).toContainText("bKash");
  await expect(page.getByTestId("summary-by-method")).toContainText("3,000.00");
  // M7 rule: cashier never sees profit or blind expected cash.
  await expect(page.getByText(/profit/i)).toHaveCount(0);
  await expect(page.getByText("Expected cash")).toHaveCount(0);

  // Refresh fetches latest summary
  await page.getByTestId("refresh-summary-btn").click();
  await expect(page.getByTestId("summary-sales-total")).toContainText("9,200.00");
  await expect(page.getByTestId("summary-sales-count")).toHaveText("14 bills");
  expect(summaryCalls).toBe(2);

  // Close shift link goes to PG-36
  await expect(page.getByTestId("close-shift-link")).toHaveAttribute("href", "/pos/shift/close");
});

test("PG-42 shift summary asks to open a shift when none is open", async ({ page }) => {
  await stub(page, "auth/me", 200, makeMe({ context: { open_shift_id: null } }));
  await stub(page, "shifts/current", 200, { shift: null }, "GET");

  await page.goto("/pos/summary");
  await expect(page.getByTestId("summary-no-shift")).toBeVisible();
  await expect(
    page.getByTestId("summary-no-shift").getByRole("link", { name: "Open shift" }),
  ).toHaveAttribute("href", "/pos/shift/open");
});

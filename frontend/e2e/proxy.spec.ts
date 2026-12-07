import { expect, test } from "@playwright/test";

// /api/* goes through the Next.js proxy to the API, here the Prism mock (D-045, D-056).
test("API calls reach the backend through the proxy", async ({ request }) => {
  const response = await request.get("/api/v1/health/live/");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

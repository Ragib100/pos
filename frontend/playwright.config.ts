import { defineConfig, devices } from "@playwright/test";

// Integration tests (D-030): real pages in a browser, through the Next.js proxy, against the
// Prism mock built from contracts/schema.yml (D-045). PW_CHANNEL=chrome uses an installed Chrome.
const port = 3100;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL },
    },
  ],
  webServer: [
    {
      command: "pnpm mock:api",
      url: "http://127.0.0.1:4010/api/v1/health/live/",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `pnpm build && pnpm start --port ${port}`,
      port,
      timeout: 240_000,
      reuseExistingServer: !process.env.CI,
      env: { BACKEND_URL: "http://127.0.0.1:4010", PROXY_SECRET: "test-proxy-secret" },
    },
  ],
});

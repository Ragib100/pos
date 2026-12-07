import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Unit tests (D-030): components and pure functions, in jsdom. Integration tests are Playwright (e2e/).
export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    css: false,
  },
});

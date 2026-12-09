import { defineConfig, devices } from "@playwright/test";

/**
 * Browser end-to-end tests (real Chromium against the running app + demo data).
 *   npm run db:start && npm run dev      (or set E2E_BASE_URL)
 *   npm run test:e2e
 * Set E2E_START_SERVER=1 to let Playwright start `next dev` itself (CI).
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false, // journeys share demo accounts and stock
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 60_000,
    actionTimeout: 20_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: "**/mobile.e2e.ts" },
  ],
  webServer: process.env.E2E_START_SERVER
    ? { command: "npx next dev -p 3100", url: baseURL, reuseExistingServer: true, timeout: 240_000 }
    : undefined,
});

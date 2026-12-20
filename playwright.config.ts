import { defineConfig } from "@playwright/test";

/**
 * End-to-end + accessibility tests. They run against a running app (BASE_URL) backed by a
 * freshly reset local Supabase (`npm run db:reset`), because they change data.
 *   npm run build && npm start   # in one terminal
 *   npm run test:e2e             # in another
 * Phone viewport 390×844 is the default for every test (acceptance test 11).
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    viewport: { width: 390, height: 844 },
    trace: "off",
    screenshot: "only-on-failure",
    // Optional: point at a preinstalled Chromium (e.g. in CI images) instead of `npx playwright install`.
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
});

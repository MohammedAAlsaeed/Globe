import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests of the editor itself (e2e/): open it, draw, undo, save,
 * reload — the paths the unit tests (tests/) can't reach. They run against
 * the dev server, as a guest (no API needed: maps are kept on the device).
 *
 *   npm run test:e2e            (reuses a dev server already on :3000)
 *
 * On a developer's machine the installed Edge is used, so nothing has to
 * be downloaded; CI installs Playwright's own Chromium.
 */
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["list"]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3000",
    locale: "en-US",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    ...(CI ? {} : { channel: "msedge" }),
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !CI,
    timeout: 180_000,
  },
});

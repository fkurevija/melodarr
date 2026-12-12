import { defineConfig, devices } from "@playwright/test";

const port = Number.parseInt(process.env.PLAYWRIGHT_PORT ?? "3000", 10);
const baseURL = `http://127.0.0.1:${port}`;
const imageUpstreamPort = process.env.PLAYWRIGHT_IMAGE_UPSTREAM_PORT ?? "45731";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI
    ? [
        ["github"],
        ["html", { open: "never" }]
      ]
    : "list",
  outputDir: "test-results",
  webServer: {
    command: "npm run start",
    url: `${baseURL}/setup`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      ...process.env,
      APP_URL: process.env.APP_URL ?? baseURL,
      ALLOW_E2E_ROUTE: "1",
      LIDARR_URL: process.env.PLAYWRIGHT_LIDARR_URL ?? `http://127.0.0.1:${imageUpstreamPort}`,
      // Test-only escape hatch: the Lidarr/Jellyfin clients reject loopback
      // URLs; e2e runs Lidarr on 127.0.0.1 so allow it here.
      MELODARR_ALLOW_LOOPBACK_UPSTREAM: "true",
      SETUP_TOKEN: process.env.SETUP_TOKEN ?? "playwright-test-setup-token-with-enough-entropy",
      SESSION_SECRET: process.env.SESSION_SECRET ?? "playwright-test-session-secret-with-enough-entropy-for-ci",
    },
  },
  use: {
    baseURL,
    screenshot: "only-on-failure",
    trace: "on-first-retry",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});

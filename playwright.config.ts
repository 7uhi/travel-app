import { defineConfig, devices } from "@playwright/test";

import { AUTH_SECRET, BASE_URL, DATABASE_URL, MAILBOX_PORT, MAILBOX_URL, PORT } from "./e2e/env";

const isCI = Boolean(process.env.CI);
const start = `npm start -- --port ${PORT}`;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // Separate evidence per run (disabled vs enabled) when the caller sets
  // these, so the two CI runs never overwrite each other's artifacts.
  outputDir: process.env.PLAYWRIGHT_RESULTS_DIR ?? "test-results",
  reporter: [
    [isCI ? "github" : "list"],
    [
      "html",
      {
        open: "never",
        outputFolder:
          process.env.PLAYWRIGHT_REPORT_DIR ?? "playwright-report",
      },
    ],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // A worker's requests can get past the tests' own answers (page.route).
    // Only e2e/offline.spec.ts and e2e/notifications.spec.ts let it run.
    serviceWorkers: "block",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 375, height: 667 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: `node e2e/mailbox.mjs ${MAILBOX_PORT}`,
      url: MAILBOX_URL,
      reuseExistingServer: !isCI,
    },
    {
      // CI runs `next build` in its own step; locally, build first so the run covers the current code.
      command: isCI ? start : `npm run build && ${start}`,
      url: BASE_URL,
      reuseExistingServer: !isCI,
      timeout: 300_000,
      env: {
        AUTH_SECRET,
        AUTH_TRUST_HOST: "true",
        AUTH_URL: BASE_URL,
        DATABASE_URL,
        // Locally the build runs inside this command, so this reaches the
        // statically rendered /privacy and /terms; CI sets it for its build step.
        CONTACT_EMAIL: process.env.CONTACT_EMAIL ?? "privacy@example.com",
        // Turns place suggestions and the trip map on. e2e/fixtures.ts answers
        // the suggestions and e2e/mailbox.mjs the map's lookups, so nothing
        // reaches Geoapify.
        GEOAPIFY_API_KEY: "e2e",
        GEOAPIFY_BASE_URL: MAILBOX_URL,
        EXCHANGE_RATES_BASE_URL: MAILBOX_URL,
        // Offers the trip-email setting. Nothing is sent: the daily run refuses
        // every call without a CRON_SECRET.
        EMAIL_REMINDERS: "everyone",
        RESEND_API_KEY: "e2e",
        // Sign-in codes go to e2e/mailbox.mjs instead of Resend.
        RESEND_BASE_URL: MAILBOX_URL,
        PUSH_STAND_IN_URL: MAILBOX_URL,
        EMAIL_FROM: "Roam <reminders@example.test>",
        APP_URL: BASE_URL,
        // Off unless the run explicitly enables the mock preview, e.g.
        // AI_SUGGESTIONS_ENABLED=1 npm run test:e2e -- e2e/ai-suggestions.spec.ts
        AI_SUGGESTIONS_ENABLED: process.env.AI_SUGGESTIONS_ENABLED ?? "0",
      },
    },
  ],
});

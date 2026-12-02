import { defineConfig } from '@playwright/test';

// The tests run against a live stack (web, server and MongoDB); see .github/workflows/ci.yml. The server must be started with
// ADMIN_EMAILS=e2e-admin@ludo.test so the admin tests have an admin to sign in as.
export default defineConfig({
  testDir: './e2e',
  // The tests share one database, and several create tournaments or change the store: run them one after another.
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02 } },
  // Same file name on every operating system: the board is drawn from shapes, not fonts.
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    // The dice pulse and tokens glow forever, which Playwright reads as "not stable yet"; tests run with animations reduced like a user who asked for it.
    reducedMotion: 'reduce',
    // Optional: run an already installed Chromium instead of the one Playwright downloads.
    launchOptions: { executablePath: process.env.E2E_CHROMIUM || undefined },
  },
});

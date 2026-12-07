import { defineConfig, devices } from '@playwright/test';
import process from 'node:process';
import { cfg, hasRealCreds } from './support/2fa/env';

// Same browser the root config installs (`npx playwright install chrome msedge`).
// Set TWOFA_BROWSER_CHANNEL to another channel (e.g. msedge), or to an empty value for bundled Chromium.
const channel = process.env.TWOFA_BROWSER_CHANNEL ?? 'chrome';

/** 2FA suite. Run with `npm run test:2fa` (add `-- --headed` to watch). Never part of `npm test`. */
export default defineConfig({
  testDir: './tests/2fa',
  testMatch: '**/*.spec.ts',
  globalSetup: './support/2fa/global-setup.ts', // one credentialed run per account at a time
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // avoid parallel logins fighting over one account's OTP window / lockout counter
  forbidOnly: !!process.env.CI,
  retries: 0, // retrying failed-OTP cases would burn lockout attempts
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-2fa' }]],
  use: {
    baseURL: cfg.baseURL,
    // Traces record typed values and requests (password, OTP), so never capture them for credentialed runs.
    trace: 'off',
    screenshot: hasRealCreds ? 'off' : 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) } }],
});

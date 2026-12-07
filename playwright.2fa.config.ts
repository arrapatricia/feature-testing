import { defineConfig, devices } from '@playwright/test';
import process from 'node:process';
import { cfg } from './support/2fa/env';

/** 2FA suite. Run with `npm run test:2fa` (add `-- --headed` to watch). */
export default defineConfig({
  testDir: './tests/2fa',
  testMatch: '**/*.spec.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // avoid parallel logins fighting over one account's OTP window / lockout counter
  forbidOnly: !!process.env.CI,
  retries: 0, // retrying failed-OTP cases would burn lockout attempts
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-2fa' }]],
  use: {
    baseURL: cfg.baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});

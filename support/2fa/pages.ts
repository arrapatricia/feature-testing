import { expect, type Locator, type Page } from '@playwright/test';
import { cfg } from './env';
import { secondsLeftInStep, totp } from './totp';

/** URL fragments that indicate we are still on a login / 2FA step. */
export const NOT_AUTHENTICATED_URL = /\/login|otp|two[-_]?factor|2fa|mfa|verify|challenge/i;

export class LoginPage {
  readonly username: Locator;
  readonly password: Locator;
  readonly submit: Locator;
  readonly error: Locator;

  constructor(readonly page: Page) {
    this.username = page.locator('#user_login');
    this.password = page.locator('#user_password');
    this.submit = page.getByRole('button', { name: 'Login' });
    this.error = page.getByText(/invalid (username|password)/i);
  }

  async goto() {
    await this.page.goto(`${cfg.baseURL}/login`);
    await expect(this.username).toBeVisible();
  }

  async login(username: string, password: string) {
    await this.username.fill(username);
    await this.password.fill(password);
    await this.submit.click();
  }
}

export class TwoFactorPage {
  readonly otpInput: Locator;
  readonly submit: Locator;

  constructor(readonly page: Page) {
    this.otpInput = page
      .locator(
        cfg.otpSelector ||
          [
            'input[autocomplete="one-time-code"]',
            'input[name*="otp" i]',
            'input[id*="otp" i]',
            'input[name*="code" i]:not([type=hidden])',
            'input[placeholder*="code" i]',
            'input[placeholder*="otp" i]',
          ].join(', '),
      )
      .first();
    this.submit = page
      .locator('form')
      .filter({ has: this.otpInput })
      .locator('button[type=submit], input[type=submit]')
      .first();
  }

  /** The 2FA step is reached when an OTP field is shown. */
  async expectChallenge() {
    await expect(this.otpInput, 'expected the 2FA challenge after valid credentials').toBeVisible({ timeout: 15_000 });
  }

  async enter(code: string) {
    await this.otpInput.fill(code);
    await this.submit.click();
  }

  /** Returns a currently valid OTP, avoiding the last seconds of a TOTP window. */
  async validCode(): Promise<string> {
    if (cfg.staticOtp) return cfg.staticOtp;
    if (secondsLeftInStep() < 3) await this.page.waitForTimeout(3_500);
    return totp(cfg.totpSecret);
  }

  /** A 6-digit code guaranteed not to match the current/adjacent TOTP windows. */
  invalidCode(): string {
    if (!cfg.totpSecret) return '000000';
    const valid = new Set([-1, 0, 1].map((o) => totp(cfg.totpSecret, { offsetSteps: o })));
    for (let n = 123456; ; n++) {
      const c = String(n % 1_000_000).padStart(6, '0');
      if (!valid.has(c)) return c;
    }
  }
}

/** Asserts the session is NOT fully authenticated: protected page bounces to login/2FA. */
export async function expectNotAuthenticated(page: Page) {
  await page.goto(`${cfg.baseURL}${cfg.protectedPath}`);
  await expect(page).toHaveURL(NOT_AUTHENTICATED_URL);
}

/** Asserts the session IS fully authenticated: protected page loads, no login/2FA redirect. */
export async function expectAuthenticated(page: Page) {
  await page.goto(`${cfg.baseURL}${cfg.protectedPath}`);
  await expect(page).not.toHaveURL(NOT_AUTHENTICATED_URL);
}

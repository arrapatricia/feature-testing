import { expect, type Locator, type Page } from '@playwright/test';
import { cfg } from './env';
import { lastUsedStep, markStepUsed } from './state';
import { currentStep, secondsLeftInStep, totp } from './totp';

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
    await this.page.waitForLoadState('domcontentloaded');
  }

  /** A currently valid OTP: the static test code if configured, otherwise a fresh TOTP. */
  async validCode(): Promise<string> {
    return cfg.staticOtp || this.freshTotp();
  }

  /**
   * A TOTP code from a window no earlier test has used (servers reject reused codes) with at
   * least `minSeconds` left, waiting for the next window when needed. Always TOTP, never the static code.
   */
  async freshTotp(minSeconds = 5): Promise<string> {
    if (!cfg.totpSecret) throw new Error('TWOFA_TOTP_SECRET is not set');
    while (currentStep() <= lastUsedStep() || secondsLeftInStep() < minSeconds) {
      await new Promise((r) => setTimeout(r, 500));
    }
    markStepUsed(currentStep());
    return totp(cfg.totpSecret);
  }

  /** A 6-digit code that is neither the static OTP nor any TOTP in the +/-2 windows around now. */
  invalidCode(): string {
    const bad = new Set<string>();
    if (cfg.staticOtp) bad.add(cfg.staticOtp);
    if (cfg.totpSecret) for (const o of [-2, -1, 0, 1, 2]) bad.add(totp(cfg.totpSecret, { offsetSteps: o }));
    for (let n = 0; n < 1_000_000; n++) {
      const c = String((n * 7919 + 13) % 1_000_000).padStart(6, '0');
      if (!bad.has(c)) return c;
    }
    throw new Error('Could not pick an invalid OTP');
  }
}

/** Not authenticated: the protected page is refused, or shows the login form or the 2FA challenge. */
export async function expectNotAuthenticated(page: Page) {
  const res = await page.goto(`${cfg.baseURL}${cfg.protectedPath}`);
  if (res && [401, 403].includes(res.status())) return;
  await expect(
    new LoginPage(page).username.or(new TwoFactorPage(page).otpInput),
    'expected the login form or the 2FA challenge, not protected content',
  ).toBeVisible();
}

/** Authenticated: the protected page loads (status < 400) with no login form or 2FA challenge on it. */
export async function expectAuthenticated(page: Page) {
  const res = await page.goto(`${cfg.baseURL}${cfg.protectedPath}`);
  expect(res?.status() ?? 0, 'protected page did not load successfully').toBeLessThan(400);
  await expect(new LoginPage(page).username).toBeHidden();
  await expect(new TwoFactorPage(page).otpInput).toBeHidden();
  if (cfg.authenticatedMarker) {
    await expect(page.locator(cfg.authenticatedMarker), 'logged-in marker not found').toBeVisible();
  }
}

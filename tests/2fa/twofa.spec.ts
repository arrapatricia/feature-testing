import { test, expect } from '@playwright/test';
import { cfg, hasRealCreds, canGenerateValidOtp } from '../../support/2fa/env';
import { LoginPage, TwoFactorPage, expectAuthenticated, expectNotAuthenticated } from '../../support/2fa/pages';

/**
 * 2FA test suite — MLhuillier / Paramount portal (Devise-style login).
 *
 *  Part A needs no real credentials (made-up values only).
 *  Part B needs TWOFA_USERNAME / TWOFA_PASSWORD (see .env.2fa.example).
 *  Valid-OTP cases additionally need TWOFA_TOTP_SECRET or TWOFA_OTP_CODE.
 */

const FAKE_USER = 'qa.nonexistent.user';
const FAKE_PASS = 'not-a-real-password';

test.describe('A. Login gate (no real credentials)', () => {
  test('TC-2FA-01 login page renders username, password and Login button', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await expect(login.password).toBeVisible();
    await expect(login.submit).toBeEnabled();
    await expect(page).toHaveTitle(/Sign in/i);
  });

  test('TC-2FA-02 password field is masked', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await expect(login.password).toHaveAttribute('type', 'password');
  });

  test('TC-2FA-03 empty submit is blocked and no 2FA step is reached', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await login.submit.click();
    await expect(page).toHaveURL(/\/login/);
    await expect(new TwoFactorPage(page).otpInput).toBeHidden();
  });

  test('TC-2FA-04 invalid credentials are rejected without reaching 2FA', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await login.login(FAKE_USER, FAKE_PASS);
    await expect(login.error).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await expect(new TwoFactorPage(page).otpInput).toBeHidden();
  });

  test('TC-2FA-05 protected page redirects unauthenticated users to login', async ({ page }) => {
    await expectNotAuthenticated(page);
  });
});

test.describe('B. Two-factor challenge (real credentials)', () => {
  test.skip(!hasRealCreds, 'Set TWOFA_USERNAME and TWOFA_PASSWORD (see .env.2fa.example)');

  test('TC-2FA-06 valid credentials lead to the 2FA challenge, not a session', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await login.login(cfg.username, cfg.password);
    await new TwoFactorPage(page).expectChallenge();
  });

  test('TC-2FA-07 2FA cannot be bypassed by browsing to a protected page after password step', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await login.login(cfg.username, cfg.password);
    await new TwoFactorPage(page).expectChallenge();
    await expectNotAuthenticated(page);
  });

  test('TC-2FA-08 empty OTP is rejected', async ({ page }) => {
    const login = new LoginPage(page);
    const twofa = new TwoFactorPage(page);
    await login.goto();
    await login.login(cfg.username, cfg.password);
    await twofa.expectChallenge();
    await twofa.submit.click();
    await expectNotAuthenticated(page);
  });

  test('TC-2FA-09 incorrect OTP is rejected and does not authenticate', async ({ page }) => {
    const login = new LoginPage(page);
    const twofa = new TwoFactorPage(page);
    await login.goto();
    await login.login(cfg.username, cfg.password);
    await twofa.expectChallenge();
    await twofa.enter(twofa.invalidCode());
    await expect.soft(page.getByText(/invalid|incorrect|wrong|expired|try again/i).first()).toBeVisible();
    await expectNotAuthenticated(page);
  });

  test('TC-2FA-10 non-numeric OTP is rejected and does not authenticate', async ({ page }) => {
    const login = new LoginPage(page);
    const twofa = new TwoFactorPage(page);
    await login.goto();
    await login.login(cfg.username, cfg.password);
    await twofa.expectChallenge();
    await twofa.enter('abcdef');
    await expectNotAuthenticated(page);
  });

  test.describe('valid OTP', () => {
    test.skip(!canGenerateValidOtp, 'Set TWOFA_TOTP_SECRET (authenticator) or TWOFA_OTP_CODE (static test code)');

    test('TC-2FA-11 valid OTP completes login', async ({ page }) => {
      const login = new LoginPage(page);
      const twofa = new TwoFactorPage(page);
      await login.goto();
      await login.login(cfg.username, cfg.password);
      await twofa.expectChallenge();
      await twofa.enter(await twofa.validCode());
      await expect(twofa.otpInput).toBeHidden({ timeout: 15_000 });
      await expectAuthenticated(page);
    });

    test('TC-2FA-12 session persists across reload after 2FA login', async ({ page }) => {
      const login = new LoginPage(page);
      const twofa = new TwoFactorPage(page);
      await login.goto();
      await login.login(cfg.username, cfg.password);
      await twofa.expectChallenge();
      await twofa.enter(await twofa.validCode());
      await expectAuthenticated(page);
      await page.reload();
      await expectAuthenticated(page);
    });

    test('TC-2FA-13 OTP already used is rejected on a new session (replay)', async ({ browser }) => {
      test.skip(!cfg.totpSecret, 'Replay check needs a TOTP secret (a static code is reusable by design)');
      const ctxA = await browser.newContext();
      const ctxB = await browser.newContext();
      try {
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();
        const twofaA = new TwoFactorPage(pageA);
        const twofaB = new TwoFactorPage(pageB);

        const loginA = new LoginPage(pageA);
        await loginA.goto();
        await loginA.login(cfg.username, cfg.password);
        await twofaA.expectChallenge();

        const loginB = new LoginPage(pageB);
        await loginB.goto();
        await loginB.login(cfg.username, cfg.password);
        await twofaB.expectChallenge();

        const code = await twofaA.validCode();
        await twofaA.enter(code);
        await expectAuthenticated(pageA);

        await twofaB.enter(code);
        await expectNotAuthenticated(pageB);
      } finally {
        await ctxA.close();
        await ctxB.close();
      }
    });
  });

  test('TC-2FA-14 repeated wrong OTPs trigger lockout / throttling (opt-in, may lock the account)', async ({ page }) => {
    test.skip(!cfg.allowLockoutTests, 'Set TWOFA_ALLOW_LOCKOUT_TESTS=1 to run; this can lock the test account');
    const login = new LoginPage(page);
    const twofa = new TwoFactorPage(page);
    await login.goto();
    await login.login(cfg.username, cfg.password);
    await twofa.expectChallenge();
    for (let i = 0; i < 6; i++) {
      if (!(await twofa.otpInput.isVisible())) break; // kicked out of the challenge = control works
      await twofa.enter(twofa.invalidCode());
    }
    const blocked =
      !(await twofa.otpInput.isVisible()) || (await page.getByText(/lock|too many|throttl|try again later/i).count()) > 0;
    expect(blocked, 'no lockout or throttling after 6 wrong OTPs').toBe(true);
  });
});

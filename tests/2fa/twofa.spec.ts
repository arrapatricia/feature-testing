import { test, expect } from '@playwright/test';
import { cfg, hasRealCreds, credsSkipReason, canGenerateValidOtp } from '../../support/2fa/env';
import { LoginPage, TwoFactorPage, expectAuthenticated, expectNotAuthenticated } from '../../support/2fa/pages';
import { currentStep } from '../../support/2fa/totp';

/**
 * 2FA test suite — MLhuillier / Paramount portal (Devise-style login).
 * Run only through `npm run test:2fa` (the root config ignores this folder).
 *
 *  Part A needs no real credentials (made-up values only).
 *  Part B needs TWOFA_USERNAME / TWOFA_PASSWORD (see .env.2fa.example), and refuses plain HTTP
 *  unless TWOFA_ALLOW_HTTP=1.
 *  Cases that submit a wrong/empty OTP are opt-in (TWOFA_ALLOW_WRONG_OTP_TESTS=1): each one can
 *  count toward the account's failed-attempt limit.
 *  Valid-OTP cases additionally need TWOFA_TOTP_SECRET or TWOFA_OTP_CODE.
 */

const FAKE_USER = 'qa.nonexistent.user';
const FAKE_PASS = 'not-a-real-password';
const LOCKOUT_MESSAGE = /lock|too many|throttl|try again later|maximum|exceeded/i;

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
    await expect(new LoginPage(page).username).toBeVisible();
  });
});

test.describe('B. Two-factor challenge (real credentials)', () => {
  test.skip(!hasRealCreds, credsSkipReason ?? '');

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

  test.describe('wrong OTP (opt-in: counts toward lockout)', () => {
    test.skip(!cfg.allowWrongOtpTests, 'Set TWOFA_ALLOW_WRONG_OTP_TESTS=1; each wrong/empty OTP can count toward lockout');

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
  });

  test.describe('valid OTP', () => {
    test.skip(!canGenerateValidOtp, 'Set TWOFA_TOTP_SECRET (authenticator) or TWOFA_OTP_CODE (static test code)');
    test.setTimeout(120_000); // may wait for the next TOTP window so a consumed code is never reused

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

        // Always a TOTP code (never the static one), with plenty of time left in its window.
        const code = await twofaA.freshTotp(12);
        const window = currentStep();

        await twofaA.enter(code);
        await expect(twofaA.otpInput, 'session A should accept the valid code').toBeHidden({ timeout: 15_000 });

        await twofaB.enter(code);
        // Same window for both submissions: the code had not expired, so a rejection is the replay check.
        expect(currentStep(), 'the TOTP window rolled over mid-test; rerun').toBe(window);
        await expectNotAuthenticated(pageB);

        await expectAuthenticated(pageA); // control: the code really was valid
      } finally {
        await ctxA.close();
        await ctxB.close();
      }
    });
  });

  test('TC-2FA-14 repeated wrong OTPs trigger lockout / throttling (opt-in, will likely lock the account)', async ({ page }) => {
    test.skip(!cfg.allowLockoutTests, 'Set TWOFA_ALLOW_LOCKOUT_TESTS=1 to run; this will likely lock the test account');
    const login = new LoginPage(page);
    const twofa = new TwoFactorPage(page);
    await login.goto();
    await login.login(cfg.username, cfg.password);
    await twofa.expectChallenge();
    const lockout = page.getByText(LOCKOUT_MESSAGE).first();
    for (let i = 0; i < 6; i++) {
      if (!(await twofa.otpInput.isVisible()) || (await lockout.isVisible())) break;
      await twofa.enter(twofa.invalidCode());
    }
    await expect(lockout, 'no explicit lockout/throttling message after 6 wrong OTPs').toBeVisible({ timeout: 5_000 });
  });
});

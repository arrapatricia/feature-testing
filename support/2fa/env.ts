import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

// Load .env.2fa (gitignored) if present. Real env vars win over the file.
const envFile = path.resolve(__dirname, '..', '..', '.env.2fa');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

// The target host currently serves plain HTTP only, so HTTP stays the default for the
// credential-free cases. Credentialed cases refuse plain HTTP unless explicitly allowed.
const baseURL = (process.env.TWOFA_BASE_URL ?? 'http://100.64.224.247').replace(/\/+$/, '');
const isPlainRemoteHttp =
  /^http:\/\//i.test(baseURL) && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(baseURL);

export const cfg = {
  baseURL,
  username: process.env.TWOFA_USERNAME ?? '',
  password: process.env.TWOFA_PASSWORD ?? '',
  /** Base32 TOTP secret (authenticator-app setups). Enables valid-OTP tests. */
  totpSecret: (process.env.TWOFA_TOTP_SECRET ?? '').replace(/\s+/g, ''),
  /** Fixed OTP for test environments that accept a static code. */
  staticOtp: process.env.TWOFA_OTP_CODE ?? '',
  /** Optional CSS override for the OTP input if auto-detection misses it. */
  otpSelector: process.env.TWOFA_OTP_SELECTOR ?? '',
  /** A page that requires a fully authenticated session. */
  protectedPath: process.env.TWOFA_PROTECTED_PATH ?? '/',
  /** Optional locator (CSS or `text=...`) that is only visible when logged in, e.g. a logout link. */
  authenticatedMarker: process.env.TWOFA_AUTHENTICATED_MARKER ?? '',
  /** Allow sending the real password/OTP over plain HTTP (trusted private networks only). */
  allowPlainHttp: process.env.TWOFA_ALLOW_HTTP === '1',
  /** Opt in to cases that submit a wrong/empty OTP: each can count toward account lockout. */
  allowWrongOtpTests: process.env.TWOFA_ALLOW_WRONG_OTP_TESTS === '1',
  /** Opt in to the repeated-wrong-OTP case (will likely lock the account). */
  allowLockoutTests: process.env.TWOFA_ALLOW_LOCKOUT_TESTS === '1',
};

/** Why credentialed cases cannot run, or undefined when they can. */
export const credsSkipReason: string | undefined = !(cfg.username && cfg.password)
  ? 'Set TWOFA_USERNAME and TWOFA_PASSWORD (see .env.2fa.example)'
  : isPlainRemoteHttp && !cfg.allowPlainHttp
    ? `${cfg.baseURL} is plain HTTP, so the password and OTP would be sent unencrypted. Use HTTPS, or set TWOFA_ALLOW_HTTP=1 if this is a trusted private network.`
    : undefined;

export const hasRealCreds = credsSkipReason === undefined;
export const canGenerateValidOtp = Boolean(cfg.totpSecret || cfg.staticOtp);

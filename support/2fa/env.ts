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

export const cfg = {
  baseURL: process.env.TWOFA_BASE_URL ?? 'http://100.64.224.247',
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
  /** Opt in to tests that may trip account lockout (repeated bad OTPs). */
  allowLockoutTests: process.env.TWOFA_ALLOW_LOCKOUT_TESTS === '1',
};

export const hasRealCreds = Boolean(cfg.username && cfg.password);
export const canGenerateValidOtp = Boolean(cfg.totpSecret || cfg.staticOtp);

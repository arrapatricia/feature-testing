# 2FA Test Cases — MLhuillier / Paramount Portal Login

Automation: [`twofa.spec.ts`](twofa.spec.ts) · Run: `npm run test:2fa` · Config: [`playwright.2fa.config.ts`](../../playwright.2fa.config.ts)

The root `npm test` ignores this folder: the suite changes account state (lockout counter, OTP windows), so it only runs through its own config.

**Application under test:** `http://100.64.224.247/login` (Devise-style username/password login followed by a 2FA challenge)

## Prerequisites

| Item | Needed for | Where |
| --- | --- | --- |
| None | Part A (TC-01 to TC-05) | — |
| `TWOFA_USERNAME`, `TWOFA_PASSWORD` | Part B (TC-06 to TC-14) | `.env.2fa` (copy from `.env.2fa.example`) |
| `TWOFA_ALLOW_HTTP=1` | Part B while the base URL is plain HTTP (the host has no HTTPS today) | `.env.2fa` |
| `TWOFA_ALLOW_WRONG_OTP_TESTS=1` | TC-08 to TC-10 (each wrong/empty OTP can count toward lockout) | `.env.2fa` |
| `TWOFA_TOTP_SECRET` **or** `TWOFA_OTP_CODE` | Valid-OTP cases (TC-11 to TC-13) | `.env.2fa` |
| `TWOFA_ALLOW_LOCKOUT_TESTS=1` | TC-14 (will likely lock the account) | `.env.2fa` |
| `TWOFA_OTP_SELECTOR` | Only if the OTP input is not auto-detected | `.env.2fa` |
| `TWOFA_AUTHENTICATED_MARKER` | Optional stronger "logged in" check (e.g. a logout link) | `.env.2fa` |

## Part A — Login gate (no real credentials)

| ID | Test case | Steps | Expected result |
| --- | --- | --- | --- |
| TC-2FA-01 | Login page renders | 1. Open `/login` | Username, password and Login button are visible; title contains "Sign in" |
| TC-2FA-02 | Password is masked | 1. Open `/login` | Password input has `type="password"` |
| TC-2FA-03 | Empty submit blocked | 1. Open `/login` 2. Click Login with empty fields | Stays on `/login`; no OTP prompt |
| TC-2FA-04 | Invalid credentials rejected | 1. Enter a non-existent username and any password 2. Click Login | "Invalid username or password." shown; stays on `/login`; no OTP prompt |
| TC-2FA-05 | Protected page needs login | 1. Open a protected page (default `/`) without a session | The login form is shown (or access is refused with 401/403) |

## Part B — Two-factor challenge (real credentials)

| ID | Test case | Steps | Expected result | Extra requirement |
| --- | --- | --- | --- | --- |
| TC-2FA-06 | Valid credentials lead to the 2FA challenge | 1. Log in with valid username and password | OTP prompt is shown instead of a logged-in session | — |
| TC-2FA-07 | 2FA cannot be bypassed | 1. Log in with valid username and password 2. Without entering an OTP, open a protected page | Login form or 2FA challenge is shown (or 401/403); no session | — |
| TC-2FA-08 | Empty OTP rejected | 1. Reach the OTP prompt 2. Submit with the field empty | Not authenticated; protected page still shows login/2FA | Opt-in (wrong-OTP) |
| TC-2FA-09 | Incorrect OTP rejected | 1. Reach the OTP prompt 2. Enter a 6-digit code that is neither the static OTP nor a valid TOTP in the current window ±2 | Error message shown; not authenticated | Opt-in (wrong-OTP) |
| TC-2FA-10 | Non-numeric OTP rejected | 1. Reach the OTP prompt 2. Enter `abcdef` | Not authenticated | Opt-in (wrong-OTP) |
| TC-2FA-11 | Valid OTP completes login | 1. Reach the OTP prompt 2. Enter a valid OTP | OTP prompt disappears; protected page loads (status < 400, no login/OTP on it) | TOTP secret or static OTP |
| TC-2FA-12 | Session persists after reload | 1. Complete login with a valid OTP 2. Reload | Still authenticated | TOTP secret or static OTP |
| TC-2FA-13 | Used OTP is rejected on a new session (replay) | 1. Open two separate browser sessions and reach the OTP prompt in both 2. Submit a fresh TOTP (≥12 s left in its window) in session A 3. Submit the same TOTP in session B, within the same window | A is authenticated; B is rejected; the window did not roll over in between | TOTP secret (always uses TOTP, even if a static code is also set) |
| TC-2FA-14 | Repeated wrong OTPs trigger lockout/throttling | 1. Reach the OTP prompt 2. Submit up to 6 wrong OTPs | An explicit lockout/throttle message is shown | Opt-in; **will likely lock the account** |

## Notes

- Credentialed cases refuse a plain-HTTP base URL unless `TWOFA_ALLOW_HTTP=1` is set, because the password and OTP would travel unencrypted. The host has no HTTPS today.
- Tests run one at a time with retries off. A run lock (per account, per machine) stops two `test:2fa` runs from sharing one account at once; runs on other machines or CI jobs need their own test account.
- Valid OTPs are generated locally (RFC 6238, SHA-1, 30 s, 6 digits). Each test uses a TOTP window no earlier test used, so a run can wait up to ~30 s per valid-OTP test.
- Traces and screenshots are off for credentialed runs so a shared report never contains the password or OTPs.
- The OTP input is auto-detected from common selectors; the real 2FA page has not been inspected yet, so confirm TC-06 passes on the first authenticated run.
- Credentials are read from `.env.2fa` (gitignored) and are never stored in the repo.

## Status

| Part | Last run | Result |
| --- | --- | --- |
| A (TC-01 to TC-05) | 2026-12-07 | 5 passed |
| B (TC-06 to TC-14) | — | Not run (credentials not configured) |

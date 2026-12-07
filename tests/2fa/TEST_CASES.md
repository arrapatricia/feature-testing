# 2FA Test Cases — MLhuillier / Paramount Portal Login

Automation: [`twofa.spec.ts`](twofa.spec.ts) · Run: `npm run test:2fa` · Config: [`playwright.2fa.config.ts`](../../playwright.2fa.config.ts)

**Application under test:** `http://100.64.224.247/login` (Devise-style username/password login followed by a 2FA challenge)

## Prerequisites

| Item | Needed for | Where |
| --- | --- | --- |
| None | Part A (TC-01 to TC-05) | — |
| `TWOFA_USERNAME`, `TWOFA_PASSWORD` | Part B (TC-06 to TC-14) | `.env.2fa` (copy from `.env.2fa.example`) |
| `TWOFA_TOTP_SECRET` **or** `TWOFA_OTP_CODE` | Valid-OTP cases (TC-11 to TC-13) | `.env.2fa` |
| `TWOFA_ALLOW_LOCKOUT_TESTS=1` | TC-14 (may lock the account) | `.env.2fa` |
| `TWOFA_OTP_SELECTOR` | Only if the OTP input is not auto-detected | `.env.2fa` |

## Part A — Login gate (no real credentials)

| ID | Test case | Steps | Expected result |
| --- | --- | --- | --- |
| TC-2FA-01 | Login page renders | 1. Open `/login` | Username, password and Login button are visible; title contains "Sign in" |
| TC-2FA-02 | Password is masked | 1. Open `/login` | Password input has `type="password"` |
| TC-2FA-03 | Empty submit blocked | 1. Open `/login` 2. Click Login with empty fields | Stays on `/login`; no OTP prompt |
| TC-2FA-04 | Invalid credentials rejected | 1. Enter a non-existent username and any password 2. Click Login | "Invalid username or password." shown; stays on `/login`; no OTP prompt |
| TC-2FA-05 | Protected page needs login | 1. Open a protected page (default `/`) without a session | Redirected to `/login` |

## Part B — Two-factor challenge (real credentials)

| ID | Test case | Steps | Expected result | Extra requirement |
| --- | --- | --- | --- | --- |
| TC-2FA-06 | Valid credentials lead to the 2FA challenge | 1. Log in with valid username and password | OTP prompt is shown instead of a logged-in session | — |
| TC-2FA-07 | 2FA cannot be bypassed | 1. Log in with valid username and password 2. Without entering an OTP, open a protected page | Redirected to login/2FA; no session | — |
| TC-2FA-08 | Empty OTP rejected | 1. Reach the OTP prompt 2. Submit with the field empty | Not authenticated; protected page still redirects | — |
| TC-2FA-09 | Incorrect OTP rejected | 1. Reach the OTP prompt 2. Enter a 6-digit code that is not valid for the current window | Error message shown; not authenticated | — |
| TC-2FA-10 | Non-numeric OTP rejected | 1. Reach the OTP prompt 2. Enter `abcdef` | Not authenticated | — |
| TC-2FA-11 | Valid OTP completes login | 1. Reach the OTP prompt 2. Enter a valid OTP | OTP prompt disappears; protected page loads | TOTP secret or static OTP |
| TC-2FA-12 | Session persists after reload | 1. Complete login with a valid OTP 2. Reload | Still authenticated | TOTP secret or static OTP |
| TC-2FA-13 | Used OTP is rejected on a new session (replay) | 1. Open two separate browser sessions and reach the OTP prompt in both 2. Submit a valid OTP in session A 3. Submit the same OTP in session B | A is authenticated; B is rejected | TOTP secret (a static code is reusable by design) |
| TC-2FA-14 | Repeated wrong OTPs trigger lockout/throttling | 1. Reach the OTP prompt 2. Submit up to 6 wrong OTPs | User is kicked out of the challenge, or a lock/throttle message appears | Opt-in; **can lock the account** |

## Notes

- Tests run one at a time with retries off, so failed-OTP cases do not burn lockout attempts.
- TC-09, TC-08 and TC-10 each send at most one wrong OTP to the server; TC-14 sends up to six.
- Valid OTPs are generated locally (RFC 6238, SHA-1, 30 s, 6 digits) and avoid the last 3 seconds of a window.
- The OTP input is auto-detected from common selectors; the real 2FA page has not been inspected yet, so confirm TC-06 passes on the first authenticated run.
- Credentials are read from `.env.2fa` (gitignored) and are never stored in the repo.

## Status

| Part | Last run | Result |
| --- | --- | --- |
| A (TC-01 to TC-05) | 2026-12-07 | 5 passed |
| B (TC-06 to TC-14) | — | Not run (credentials not configured) |

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { cfg } from './env';

/**
 * Per-account, per-machine state shared between Playwright processes:
 *  - a run lock, so two `test:2fa` runs never fight over one account's lockout counter / OTP window
 *  - the last TOTP window already used, so a later test never submits a consumed code
 * Runs on different machines or CI jobs must use different accounts.
 */
const key = crypto.createHash('sha1').update(`${cfg.baseURL}|${cfg.username}`).digest('hex').slice(0, 12);
const dir = path.join(os.tmpdir(), 'twofa-suite');
const lockFile = path.join(dir, `${key}.lock`);
const stepFile = path.join(dir, `${key}.step`);

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export function acquireLock(): void {
  fs.mkdirSync(dir, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lockFile, String(process.pid), { flag: 'wx' });
      return;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      const owner = Number(fs.readFileSync(lockFile, 'utf8'));
      if (owner && pidAlive(owner)) {
        throw new Error(
          `Another 2FA run (pid ${owner}) is already using this account. Wait for it to finish, or use a separate test account.`,
        );
      }
      fs.rmSync(lockFile, { force: true }); // stale lock from a crashed run
    }
  }
  throw new Error(`Could not acquire the 2FA run lock at ${lockFile}`);
}

export function releaseLock(): void {
  fs.rmSync(lockFile, { force: true });
}

export function lastUsedStep(): number {
  try {
    return Number(fs.readFileSync(stepFile, 'utf8')) || 0;
  } catch {
    return 0;
  }
}

export function markStepUsed(step: number): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(stepFile, String(step));
}

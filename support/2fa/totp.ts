import crypto from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, '');
  let bits = '';
  for (const ch of clean) {
    const v = B32.indexOf(ch);
    if (v < 0) throw new Error(`Invalid base32 character "${ch}" in TOTP secret`);
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** RFC 6238 TOTP (SHA-1, 30s step, 6 digits by default). */
export function totp(secret: string, opts: { step?: number; digits?: number; offsetSteps?: number; now?: number } = {}): string {
  const { step = 30, digits = 6, offsetSteps = 0, now = Date.now() } = opts;
  const counter = Math.floor(now / 1000 / step) + offsetSteps;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const off = hmac[hmac.length - 1] & 0xf;
  const code = (hmac.readUInt32BE(off) & 0x7fffffff) % 10 ** digits;
  return code.toString().padStart(digits, '0');
}

/** Seconds left in the current 30s window. */
export function secondsLeftInStep(step = 30, now = Date.now()): number {
  return step - (Math.floor(now / 1000) % step);
}

/** Index of the current 30s TOTP window. */
export function currentStep(step = 30, now = Date.now()): number {
  return Math.floor(now / 1000 / step);
}

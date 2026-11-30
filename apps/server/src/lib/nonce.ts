import { createHash, randomBytes } from 'node:crypto';
import type { Bus } from './bus';
import { getCacheBus } from './cache';

const TTL_MS = 5 * 60 * 1000;

/**
 * One-time nonces for social login. The server issues one, the client passes it to Google/Apple,
 * and the provider embeds it in the signed ID token. Accepting a token only if its nonce was issued
 * by us and not used before means a captured ID token can't be replayed to sign in.
 */
export async function issueNonce(bus: Bus = getCacheBus()): Promise<string> {
  const nonce = randomBytes(16).toString('hex');
  await bus.set(`nonce:${nonce}`, '1', { px: TTL_MS });
  return nonce;
}

/** Providers differ on whether they echo the nonce as given or hashed, so accept either form. */
export function claimMatchesNonce(claim: unknown, nonce: string): boolean {
  if (typeof claim !== 'string' || claim.length === 0) return false;
  return claim === nonce || claim === createHash('sha256').update(nonce).digest('hex');
}

/** Atomically spends a nonce: true only the first time, and only for nonces we issued and have not expired. */
export async function consumeNonce(nonce: string, bus: Bus = getCacheBus()): Promise<boolean> {
  if (!/^[0-9a-f]{32}$/.test(nonce)) return false;
  if ((await bus.get(`nonce:${nonce}`)) === null) return false;
  return bus.set(`nonce-used:${nonce}`, '1', { nx: true, px: TTL_MS * 2 });
}

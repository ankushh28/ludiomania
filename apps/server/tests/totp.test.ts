import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, generateSecret, hotp, openSecret, otpauthUrl, sealSecret, verifyTotp } from '../src/lib/totp';

// RFC 6238 appendix B uses the ASCII secret "12345678901234567890"; the 6-digit codes are the last six digits of the published 8-digit ones.
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('totp', () => {
  it('matches the RFC 6238 test vectors', () => {
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    const at = (seconds: number) => hotp(RFC_SECRET, Math.floor(seconds / 30));
    expect(at(59)).toBe('287082');
    expect(at(1111111109)).toBe('081804');
    expect(at(1111111111)).toBe('050471');
    expect(at(1234567890)).toBe('005924');
    expect(at(2000000000)).toBe('279037');
  });

  it('round-trips base32', () => {
    const raw = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255, 7]);
    expect(base32Decode(base32Encode(raw)).equals(raw)).toBe(true);
    expect(() => base32Decode('not*base32')).toThrow();
  });

  it('accepts the current code and one step of drift, returning the step, and rejects the rest', () => {
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 1000 / 30);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step + 1), now)).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 2), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, '12345', now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, 'abcdef', now)).toBeNull();
  });

  it('encrypts secrets so they are not readable or reusable with another key', () => {
    const secret = generateSecret();
    const sealed = sealSecret(secret, 'jwt-secret-jwt-secret-1234');
    expect(sealed).not.toContain(secret);
    expect(openSecret(sealed, 'jwt-secret-jwt-secret-1234')).toBe(secret);
    expect(() => openSecret(sealed, 'a-different-secret-entirely-0')).toThrow();
    expect(sealSecret(secret, 'jwt-secret-jwt-secret-1234')).not.toBe(sealed); // fresh IV each time
  });

  it('builds an otpauth URL authenticator apps understand', () => {
    const url = otpauthUrl('ABCDEFGH', 'me@example.com');
    expect(url).toBe('otpauth://totp/Ludomania:me%40example.com?secret=ABCDEFGH&issuer=Ludomania&algorithm=SHA1&digits=6&period=30');
  });
});

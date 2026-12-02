import { createHash } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { MemoryBus } from '../src/lib/bus';
import { claimMatchesNonce, consumeNonce, issueNonce } from '../src/lib/nonce';

describe('social login nonces', () => {
  it('issues unguessable one-time nonces', async () => {
    const bus = new MemoryBus();
    const a = await issueNonce(bus);
    const b = await issueNonce(bus);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });

  it('can be spent exactly once', async () => {
    const bus = new MemoryBus();
    const n = await issueNonce(bus);
    expect(await consumeNonce(n, bus)).toBe(true);
    expect(await consumeNonce(n, bus)).toBe(false); // a replayed ID token is refused
  });

  it('rejects nonces the server never issued or that are malformed', async () => {
    const bus = new MemoryBus();
    expect(await consumeNonce('a'.repeat(32), bus)).toBe(false);
    expect(await consumeNonce('short', bus)).toBe(false);
    expect(await consumeNonce('../../etc/passwd', bus)).toBe(false);
    expect(await consumeNonce('', bus)).toBe(false);
  });

  it('allows only one of several concurrent attempts to win', async () => {
    const bus = new MemoryBus();
    const n = await issueNonce(bus);
    const results = await Promise.all(Array.from({ length: 10 }, () => consumeNonce(n, bus)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('matches the token claim whether the provider echoes the nonce raw or hashed', () => {
    const n = 'a1'.repeat(16);
    expect(claimMatchesNonce(n, n)).toBe(true);
    expect(claimMatchesNonce(createHash('sha256').update(n).digest('hex'), n)).toBe(true);
    expect(claimMatchesNonce('b2'.repeat(16), n)).toBe(false);
    expect(claimMatchesNonce(undefined, n)).toBe(false);
    expect(claimMatchesNonce('', n)).toBe(false);
    expect(claimMatchesNonce(12345, n)).toBe(false);
  });
});

describe('social login endpoints', () => {
  const app = createApp('http://localhost:3000');

  it('reports no providers when none are configured', async () => {
    const res = await request(app).get('/api/auth/providers').expect(200);
    expect(res.body).toEqual({ email: false, google: null, apple: null });
  });

  it('hands out fresh nonces', async () => {
    const a = await request(app).post('/api/auth/nonce').send({}).expect(200);
    const b = await request(app).post('/api/auth/nonce').send({}).expect(200);
    expect(a.body.nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(a.body.nonce).not.toBe(b.body.nonce);
  });

  it('still refuses social sign-in when the provider is not configured', async () => {
    const body = { idToken: 'x'.repeat(20), nonce: 'a'.repeat(32) };
    await request(app).post('/api/auth/google').send(body).expect(503);
    await request(app).post('/api/auth/apple').send(body).expect(503);
  });
});

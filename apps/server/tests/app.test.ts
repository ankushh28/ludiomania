import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

/** These tests never touch MongoDB: every case is rejected before a query would run. */
const app = createApp('http://localhost:3000');
const SECRET = process.env.JWT_SECRET!;

const PROTECTED = [
  '/api/users/me', '/api/users/leaderboard', '/api/friends', '/api/store', '/api/rewards/missions', '/api/rewards/spin',
  '/api/achievements', '/api/season', '/api/tournaments', '/api/admin/stats', '/api/admin/users', '/api/admin/reports',
];

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

describe('http basics', () => {
  it('serves a health check with security headers and no framework banner', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.body.ok).toBe(true);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('returns JSON 404s', async () => {
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body.error).toBe('Not found');
  });

  it('rejects malformed JSON with 400, not 500', async () => {
    const res = await request(app).post('/api/auth/guest').set('Content-Type', 'application/json').send('{"name": ').expect(400);
    expect(res.body.error).toBe('Invalid JSON');
  });

  it('rejects oversized bodies with 413', async () => {
    await request(app).post('/api/auth/guest').send({ name: 'x'.repeat(30_000) }).expect(413);
  });
});

describe('authentication guard', () => {
  for (const path of PROTECTED) {
    it(`GET ${path} requires a token`, async () => {
      await request(app).get(path).expect(401);
    });
  }

  it('rejects state-changing routes without a token', async () => {
    for (const path of ['/api/store/buy', '/api/season/claim', '/api/reports', '/api/friends/requests', '/api/users/me/daily-reward']) {
      await request(app).post(path).send({}).expect(401);
    }
  });

  it('rejects garbage, wrongly signed, wrong-algorithm and unsigned tokens', async () => {
    const claims = { sub: '64b000000000000000000001', sid: 'abc' };
    const tokens = {
      garbage: 'not.a.token',
      wrongSecret: jwt.sign(claims, 'some-other-secret-value-123', { algorithm: 'HS256' }),
      wrongAlgorithm: jwt.sign(claims, SECRET, { algorithm: 'HS512' }),
      unsigned: `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`,
      expired: jwt.sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 60 }, SECRET, { algorithm: 'HS256' }),
    };
    for (const [name, token] of Object.entries(tokens)) {
      const res = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);
      expect(res.status, name).toBe(401);
    }
  });

  it('refuses admin routes to unauthenticated callers', async () => {
    await request(app).post('/api/admin/users/64b000000000000000000001/ban').send({ reason: 'test' }).expect(401);
    await request(app).post('/api/admin/tournaments').send({}).expect(401);
  });
});

describe('input validation', () => {
  it('rejects bad registration data', async () => {
    await request(app).post('/api/auth/register').send({ name: 'a', email: 'nope', password: '123' }).expect(400);
  });

  it('rejects Mongo operator injection in login fields', async () => {
    await request(app).post('/api/auth/login').send({ email: { $ne: '' }, password: { $ne: '' } }).expect(400);
  });

  it('refuses social login when the provider is not configured', async () => {
    await request(app).post('/api/auth/google').send({ idToken: 'x'.repeat(20) }).expect(503);
    await request(app).post('/api/auth/apple').send({ idToken: 'x'.repeat(20) }).expect(503);
  });
});

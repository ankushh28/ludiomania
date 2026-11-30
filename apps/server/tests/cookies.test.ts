import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { COOKIE_SESSION_TOKEN } from '@ludo/shared';
import { createApp } from '../src/app';
import { CookieAuth, SESSION_COOKIE, cookieSession, handshakeToken, readCookie } from '../src/lib/cookies';

const cookieAuth: CookieAuth = { origin: 'https://app.example.com', sameSite: 'lax', secure: true };

describe('readCookie', () => {
  it('finds a cookie among several and decodes it', () => {
    expect(readCookie('a=1; ludo_session=abc%2Edef; b=2', 'ludo_session')).toBe('abc.def');
    expect(readCookie('a=1', 'ludo_session')).toBeUndefined();
    expect(readCookie(undefined, 'x')).toBeUndefined();
    expect(readCookie('ludo_session=%E0%A4%A', 'ludo_session')).toBeUndefined();
    expect(readCookie('xludo_session=1', 'ludo_session')).toBeUndefined();
  });
});

describe('cookieSession middleware (CSRF)', () => {
  const app = express();
  app.use(cookieSession(cookieAuth));
  app.all('/echo', (req, res) => res.json({ auth: req.headers.authorization ?? null }));
  app.use((err: { status?: number; code?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(err.status ?? 500).json({ code: err.code }));
  const cookie = `${SESSION_COOKIE}=tok123`;

  it('turns the cookie into a bearer token for safe requests', async () => {
    expect((await request(app).get('/echo').set('Cookie', cookie)).body.auth).toBe('Bearer tok123');
  });
  it('accepts unsafe requests from the web app origin', async () => {
    expect((await request(app).post('/echo').set('Cookie', cookie).set('Origin', 'https://app.example.com')).body.auth).toBe('Bearer tok123');
  });
  it('rejects unsafe requests with a cookie from another origin or no origin', async () => {
    for (const origin of ['https://evil.example.net', 'https://app.example.com.evil.net', undefined]) {
      const r = request(app).post('/echo').set('Cookie', cookie);
      const res = await (origin ? r.set('Origin', origin) : r);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CSRF_REJECTED');
    }
    expect((await request(app).delete('/echo').set('Cookie', cookie).set('Origin', 'https://evil.example.net')).status).toBe(403);
  });
  it('leaves explicit bearer tokens and cookie-less requests alone', async () => {
    expect((await request(app).post('/echo').set('Cookie', cookie).set('Authorization', 'Bearer mine')).body.auth).toBe('Bearer mine');
    expect((await request(app).post('/echo').set('Origin', 'https://evil.example.net')).body.auth).toBeNull();
  });
});

describe('handshakeToken (websockets)', () => {
  const headers = { cookie: `${SESSION_COOKIE}=tok123`, origin: 'https://app.example.com' };
  it('prefers an explicit token', () => expect(handshakeToken({ token: 'explicit' }, headers, cookieAuth)).toBe('explicit'));
  it('uses the cookie when the client says it has a cookie session', () => expect(handshakeToken({ token: COOKIE_SESSION_TOKEN }, headers, cookieAuth)).toBe('tok123'));
  it('refuses the cookie from another origin (cross-site websocket hijacking)', () => {
    expect(handshakeToken({}, { ...headers, origin: 'https://evil.example.net' }, cookieAuth)).toBeUndefined();
    expect(handshakeToken({}, { cookie: headers.cookie }, cookieAuth)).toBeUndefined();
  });
  it('ignores cookies entirely when cookie mode is off', () => expect(handshakeToken({}, headers, undefined)).toBeUndefined());
});

describe('API security headers', () => {
  it('sends a lock-down CSP and same-site resource policy on API responses', async () => {
    const res = await request(createApp('http://localhost:3000')).get('/health').expect(200);
    const csp = res.headers['content-security-policy'];
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

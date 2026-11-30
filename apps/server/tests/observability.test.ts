import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { parseConfig } from '../src/config';

const base = { MONGODB_URI: 'mongodb://x/y', JWT_SECRET: 'a'.repeat(40) };

describe('request ids', () => {
  const app = createApp('http://localhost:3000');

  it('generates one and returns it in a header', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('keeps a sane id from a load balancer and replaces a bad one', async () => {
    const ok = await request(app).get('/health').set('X-Request-Id', 'lb-req-12345678');
    expect(ok.headers['x-request-id']).toBe('lb-req-12345678');
    const bad = await request(app).get('/health').set('X-Request-Id', 'x y <script> too');
    expect(bad.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('readiness', () => {
  it('is ready by default', async () => {
    await request(createApp('http://localhost:3000')).get('/ready').expect(200, { ready: true });
  });
  it('reports 503 when a dependency is down or the check throws', async () => {
    await request(createApp('http://localhost:3000', { readiness: () => false })).get('/ready').expect(503, { ready: false });
    await request(createApp('http://localhost:3000', { readiness: async () => { throw new Error('db gone'); } })).get('/ready').expect(503);
  });
});

describe('metrics', () => {
  it('exposes request latency by route pattern, not by raw URL', async () => {
    const app = createApp('http://localhost:3000');
    await request(app).get('/health');
    await request(app).get('/api/no-such-thing/abc123');
    const res = await request(app).get('/metrics').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toContain('http_request_duration_seconds_count{method="GET",route="/health",status="200"}');
    expect(res.text).toContain('route="unmatched",status="404"');
    expect(res.text).not.toContain('abc123');
    expect(res.text).toContain('process_cpu_user_seconds_total');
  });

  it('requires the bearer token when one is configured', async () => {
    const token = 'metrics-token-1234567890';
    const app = createApp('http://localhost:3000', { metricsToken: token });
    await request(app).get('/metrics').expect(401);
    await request(app).get('/metrics').set('Authorization', 'Bearer wrong-token-1234567890').expect(401);
    await request(app).get('/metrics').set('Authorization', `Bearer ${token}`).expect(200);
  });
});

describe('client error reports', () => {
  it('accepts a report, counts it, and rejects junk', async () => {
    const app = createApp('http://localhost:3000');
    await request(app).post('/api/client-errors').send({ message: 'boom', stack: 'at x', url: '/room/ABC' }).expect(204);
    await request(app).post('/api/client-errors').send({ message: 'x'.repeat(600) }).expect(400);
    await request(app).post('/api/client-errors').send({}).expect(400);
    const m = await request(app).get('/metrics');
    expect(m.text).toMatch(/client_errors_total 1\n/);
  });
});

describe('config', () => {
  it('accepts a development setup', () => {
    expect(parseConfig({ ...base, JWT_SECRET: 'short-but-16-chars' }).PORT).toBe(4000);
  });

  it('treats empty values copied from .env.example as unset', () => {
    const c = parseConfig({ ...base, APPLE_REDIRECT_URI: '', GOOGLE_CLIENT_ID: '', REDIS_URL: '', METRICS_TOKEN: '' });
    expect(c.APPLE_REDIRECT_URI).toBeUndefined();
    expect(c.REDIS_URL).toBeUndefined();
    expect(c.METRICS_TOKEN).toBeUndefined();
  });

  it('refuses weak or placeholder secrets in production', () => {
    expect(() => parseConfig({ ...base, NODE_ENV: 'production', JWT_SECRET: 'short-secret-value-1' })).toThrow(/JWT_SECRET/);
    expect(() => parseConfig({ ...base, NODE_ENV: 'production', JWT_SECRET: 'change-me-to-a-long-random-string-xxxxxxxx' })).toThrow(/JWT_SECRET/);
    expect(parseConfig({ ...base, NODE_ENV: 'production' }).NODE_ENV).toBe('production');
  });

  it('reads secrets from *_FILE paths (Docker / Kubernetes secrets) and trims the trailing newline', () => {
    const files: Record<string, string> = { '/run/secrets/jwt': 'k'.repeat(40) + String.fromCharCode(10), '/run/secrets/uri': 'mongodb://db/prod' + String.fromCharCode(10) };
    const read = (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p]; };
    const c = parseConfig({ JWT_SECRET_FILE: '/run/secrets/jwt', MONGODB_URI_FILE: '/run/secrets/uri', NODE_ENV: 'production' }, read);
    expect(c.JWT_SECRET).toBe('k'.repeat(40));
    expect(c.MONGODB_URI).toBe('mongodb://db/prod');
  });

  it('rejects ambiguous or unreadable secret files', () => {
    const read = () => 'x'.repeat(40);
    expect(() => parseConfig({ ...base, JWT_SECRET_FILE: '/run/secrets/jwt' }, read)).toThrow(/Both JWT_SECRET and JWT_SECRET_FILE/);
    expect(() => parseConfig({ MONGODB_URI: 'mongodb://x/y', JWT_SECRET_FILE: '/nope' }, () => { throw new Error('ENOENT'); })).toThrow(/Cannot read JWT_SECRET_FILE/);
  });

  it('ignores *_FILE for keys that are not settings', () => {
    expect(parseConfig({ ...base, SOMETHING_ELSE_FILE: '/x' }, () => { throw new Error('should not read'); }).PORT).toBe(4000);
  });

  it('validates values', () => {
    expect(() => parseConfig({ ...base, PORT: 'abc' })).toThrow();
    expect(() => parseConfig({ JWT_SECRET: base.JWT_SECRET })).toThrow();
    expect(() => parseConfig({ ...base, METRICS_TOKEN: 'tiny' })).toThrow();
  });
});

describe('error codes', () => {
  const app = createApp('http://localhost:3000');
  it('adds a stable code to 404, bad JSON and unauthorized responses', async () => {
    const nf = await request(app).get('/api/nope').expect(404);
    expect(nf.body).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
    const bad = await request(app).post('/api/auth/guest').set('Content-Type', 'application/json').send('{oops').expect(400);
    expect(bad.body.code).toBe('INVALID_JSON');
    const un = await request(app).get('/api/users/me').expect(401);
    expect(un.body.code).toBe('UNAUTHORIZED');
  });
  it('derives codes from the status unless a route gives one', async () => {
    const { HttpError, codeForStatus } = await import('../src/lib/errors');
    expect(new HttpError(409, 'x').code).toBe('CONFLICT');
    expect(new HttpError(400, 'x', 'VALIDATION_FAILED').code).toBe('VALIDATION_FAILED');
    expect(codeForStatus(502)).toBe('INTERNAL');
  });
});

describe('sign-up and login throttles', () => {
  it('limits sign-ups and password logins per address, without touching other routes', async () => {
    const app = createApp('http://localhost:3000', { registerLimit: 3, loginLimit: 2 });
    for (let i = 0; i < 3; i++) await request(app).post('/api/auth/register').send({}).expect(400); // rejected by validation, still counted
    const blocked = await request(app).post('/api/auth/register').send({}).expect(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
    for (let i = 0; i < 2; i++) await request(app).post('/api/auth/login').send({}).expect(400);
    await request(app).post('/api/auth/login').send({}).expect(429);
    await request(app).get('/health').expect(200);
  });
});

describe('staff 2FA setting', () => {
  it('defaults to off and accepts true', () => {
    expect(parseConfig(base).REQUIRE_STAFF_2FA).toBe(false);
    expect(parseConfig({ ...base, REQUIRE_STAFF_2FA: 'true' }).REQUIRE_STAFF_2FA).toBe(true);
    expect(() => parseConfig({ ...base, REQUIRE_STAFF_2FA: 'yes' })).toThrow();
  });
});

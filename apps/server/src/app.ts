import { randomUUID, timingSafeEqual } from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import compression from 'compression';
import cors from 'cors';
import helmet from 'helmet';
import mongoSanitize from 'express-mongo-sanitize';
import rateLimit, { Store } from 'express-rate-limit';
import { z } from 'zod';
import { HttpError } from './lib/errors';
import { CookieAuth, cookieSession } from './lib/cookies';
import { logger } from './lib/logger';
import { authRouter } from './routes/auth';
import { authEmailRouter, type MailContext } from './routes/authEmail';
import { disabledMailer, type Mailer } from './lib/mailer';
import { accountRouter } from './routes/account';
import { avatarsRouter } from './routes/avatars';
import { announcementsRouter } from './routes/adminContent';
import { usersRouter } from './routes/users';
import { friendsRouter } from './routes/friends';
import { storeRouter } from './routes/store';
import { reportsRouter } from './routes/reports';
import { adminRouter } from './routes/admin';
import { achievementsRouter } from './routes/achievements';
import { tournamentsRouter } from './routes/tournaments';
import { rewardsRouter } from './routes/rewards';
import { clientErrorsRouter } from './routes/clientErrors';
import { createMetrics } from './lib/metrics';

export interface AppOptions {
  /** Builds a rate-limit store with a unique key prefix (Redis in a cluster; memory when omitted). */
  rateLimitStore?: (prefix: string) => Store;
  /** Returns true when dependencies (database, Redis) are reachable; backs GET /ready. */
  readiness?: () => boolean | Promise<boolean>;
  /** When set, GET /metrics requires `Authorization: Bearer <token>`. */
  metricsToken?: string;
  /** Per-IP limits for sign-up (per hour) and password login (per 15 minutes). Tests raise them. */
  registerLimit?: number;
  loginLimit?: number;
  /** Per-IP limit for all /api/auth calls per 15 minutes. */
  authLimit?: number;
  /** Per-IP limit for requests that send an email (password reset, confirmation) per 15 minutes. */
  emailLimit?: number;
  /** Per-IP limit for data export and account deletion per hour. */
  accountLimit?: number;
  /** Sends password-reset and confirmation emails. Omitted = those features are off. */
  mailer?: Mailer;
  /** Session-in-cookie mode (see lib/cookies.ts). Off = bearer tokens only. */
  cookieAuth?: CookieAuth;
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const TOO_MANY = { error: 'Too many requests, please slow down', code: 'RATE_LIMITED' };
const QUIET_PATHS = new Set(['/health', '/ready', '/metrics']);

export function createApp(origin: string, options: AppOptions = {}) {
  const store = (prefix: string) => options.rateLimitStore?.(prefix);
  const app = express();
  const metrics = createMetrics();
  app.locals.metrics = metrics;
  app.set('trust proxy', 1);
  const mail: MailContext = { mailer: options.mailer ?? disabledMailer, webOrigin: origin.replace(/\/$/, '') };
  app.locals.mail = mail;

  // Request id (honours a sane incoming one from a load balancer), latency metric and one access-log line per request.
  app.use((req, res, next) => {
    const incoming = req.headers['x-request-id'];
    const id = typeof incoming === 'string' && /^[\w.-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    res.locals.requestId = id;
    res.setHeader('X-Request-Id', id);
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      // Route *patterns* (not raw URLs) keep metric cardinality bounded.
      const route = req.route ? `${req.baseUrl}${String(req.route.path)}` : req.baseUrl ? `${req.baseUrl}/*` : 'unmatched';
      metrics.http.observe({ method: req.method, route, status: String(res.statusCode) }, seconds);
      if (!QUIET_PATHS.has(req.path)) {
        logger.info({ reqId: id, method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, ms: Math.round(seconds * 1000) }, 'http');
      }
    });
    next();
  });

  // This server only returns JSON, so nothing it sends may ever be rendered or framed: the strictest possible CSP.
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-site' },
  }));
  app.use(cors({ origin, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: '20kb' }));
  app.use(mongoSanitize());
  app.locals.cookieAuth = options.cookieAuth;
  if (options.cookieAuth) app.use(cookieSession(options.cookieAuth));

  // Probes and scraping are not rate limited. /health = process is alive; /ready = dependencies are reachable.
  app.get('/health', (_req, res) => res.json({ ok: true, uptime: process.uptime() }));
  app.get('/ready', async (_req, res) => {
    let ready = true;
    try {
      ready = options.readiness ? await options.readiness() : true;
    } catch {
      ready = false;
    }
    res.status(ready ? 200 : 503).json({ ready });
  });
  app.get('/metrics', async (req, res) => {
    if (options.metricsToken) {
      const given = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      if (!safeEqual(given, options.metricsToken)) return void res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    }
    res.setHeader('Content-Type', metrics.registry.contentType);
    res.end(await metrics.registry.metrics());
  });

  app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, message: TOO_MANY, legacyHeaders: false, store: store('rl:all:') }));

  // CSRF: with bearer tokens nothing is sent automatically, so there is nothing to forge. In cookie mode, cookieSession() checks Origin on unsafe requests.
  // Per-IP throttles on top of the per-account lockout: sign-ups are slow to abuse, password guessing is capped per address.
  app.use('/api/auth/register', rateLimit({ windowMs: 60 * 60_000, limit: options.registerLimit ?? 10, standardHeaders: true, message: TOO_MANY, legacyHeaders: false, store: store('rl:register:'), skip: (req) => req.method !== 'POST' }));
  app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60_000, limit: options.loginLimit ?? 30, standardHeaders: true, message: TOO_MANY, legacyHeaders: false, store: store('rl:login:'), skip: (req) => req.method !== 'POST' }));
  // Emails cost money and can be used to pester someone: a few per address per 15 minutes is plenty for a real person.
  for (const path of ['/api/auth/forgot', '/api/auth/verify/send']) {
    app.use(path, rateLimit({ windowMs: 15 * 60_000, limit: options.emailLimit ?? 5, standardHeaders: true, message: TOO_MANY, legacyHeaders: false, store: store(`rl:${path}:`), skip: (req) => req.method !== 'POST' }));
  }
  app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: options.authLimit ?? 60, standardHeaders: true, message: TOO_MANY, legacyHeaders: false, store: store('rl:auth:') }), authRouter, authEmailRouter(mail));
  // Download or delete your own data: rare actions, so a low limit.
  app.use('/api/users/me', rateLimit({ windowMs: 60 * 60_000, limit: options.accountLimit ?? 10, standardHeaders: true, message: TOO_MANY, legacyHeaders: false, store: store('rl:account:'), skip: (req) => !(req.method === 'DELETE' || req.method === 'PUT' || (req.method === 'GET' && req.path === '/export')) }), accountRouter);
  app.use('/api/avatars', avatarsRouter);
  app.use('/api/announcements', announcementsRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/friends', friendsRouter);
  app.use('/api/store', storeRouter);
  app.use('/api/reports', rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, message: TOO_MANY, legacyHeaders: false, store: store('rl:reports:') }), reportsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/achievements', achievementsRouter);
  app.use('/api/tournaments', tournamentsRouter);
  app.use('/api/rewards', rewardsRouter);
  app.use('/api/client-errors', clientErrorsRouter(metrics));

  app.use((_req, res) => res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' }));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    const type = typeof err === 'object' && err !== null ? (err as { type?: string }).type : undefined;
    if (type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON', code: 'INVALID_JSON' });
    if (type === 'entity.too.large') return res.status(413).json({ error: 'Request too large', code: 'PAYLOAD_TOO_LARGE' });
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'Invalid request', code: 'VALIDATION_FAILED', details: err.flatten().fieldErrors });
    logger.error({ err, reqId: res.locals.requestId }, 'unhandled error');
    // The id lets support find this exact failure in the logs.
    res.status(500).json({ error: 'Internal server error', code: 'INTERNAL', requestId: res.locals.requestId });
  });
  return app;
}

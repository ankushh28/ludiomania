import { readFileSync } from 'node:fs';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  CLIENT_ORIGIN: z.string().default('http://localhost:3000'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  APPLE_CLIENT_ID: z.string().optional(),
  /** Must match a Return URL registered on the Apple Services ID; defaults to the web app origin. */
  APPLE_REDIRECT_URI: z.string().optional(),
  /** Enables multi-instance mode: shared presence, room routing between nodes, Socket.IO adapter, shared rate limits. */
  REDIS_URL: z.string().optional(),
  ADMIN_EMAILS: z.string().default(''),
  TURN_SECONDS: z.coerce.number().default(20),
  RECONNECT_GRACE_SECONDS: z.coerce.number().default(60),
  /** If set, GET /metrics requires `Authorization: Bearer <token>`. Leave unset only on a private network. */
  METRICS_TOKEN: z.string().min(16).optional(),
  /** Stable identity of this server process. Keep it the same across restarts (e.g. the pod/host name) so a restarted node reclaims its own games at once. */
  NODE_ID: z.string().min(1).max(100).optional(),
  /** On SIGTERM, how long to let games in progress finish before exiting. */
  DRAIN_SECONDS: z.coerce.number().min(0).max(3600).default(30),
  /** When true, admin/moderator routes only accept sessions that signed in with email + password + a TOTP code. */
  REQUIRE_STAFF_2FA: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** Keep the session in an httpOnly cookie instead of handing the token to page scripts. Needs the web app and API on the same site (e.g. app.example.com + api.example.com). */
  COOKIE_AUTH: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  /** Optional cookie Domain, e.g. `.example.com` when the web app and API are on sibling subdomains. */
  COOKIE_DOMAIN: z.string().optional(),
  /** Resend (https://resend.com) API key for password-reset and confirmation emails. Without it those features are switched off. */
  RESEND_API_KEY: z.string().min(1).optional(),
  /** Sender shown on emails, e.g. `Ludomania <noreply@ludomania.in>`. The domain must be verified in Resend. Required with RESEND_API_KEY. */
  MAIL_FROM: z.string().min(3).optional(),
  /** Per-IP limits (per 15 minutes, sign-ups per hour) on sign-in related requests. The defaults suit real traffic; automated test runs create many accounts from one address and raise them. */
  AUTH_RATE_LIMIT: z.coerce.number().int().min(1).optional(),
  LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).optional(),
  REGISTER_RATE_LIMIT: z.coerce.number().int().min(1).optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
});

/**
 * Validates the environment. Empty values (`KEY=` lines copied from .env.example) count as unset.
 * In production the process refuses to start with a weak or placeholder JWT secret.
 */
export function parseConfig(env: NodeJS.ProcessEnv, readFile: (path: string) => string = (p) => readFileSync(p, 'utf8')) {
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== '')) as Record<string, string>;
  // Docker/Kubernetes secrets: `JWT_SECRET_FILE=/run/secrets/jwt` is read into `JWT_SECRET`. Setting both is an error.
  for (const key of Object.keys(cleaned)) {
    if (!key.endsWith('_FILE')) continue;
    const target = key.slice(0, -5);
    if (!(target in schema.shape)) continue;
    if (cleaned[target] !== undefined) throw new Error(`Both ${target} and ${key} are set; use only one`);
    try {
      cleaned[target] = readFile(cleaned[key]).trim();
    } catch (e) {
      throw new Error(`Cannot read ${key} (${cleaned[key]}): ${(e as Error).message}`);
    }
    if (cleaned[target] === '') delete cleaned[target];
  }
  const parsed = schema.parse(cleaned);
  if (parsed.NODE_ENV === 'production') {
    if (parsed.JWT_SECRET.length < 32 || /^change-?me/i.test(parsed.JWT_SECRET)) {
      throw new Error('JWT_SECRET must be a random value of at least 32 characters in production (for example: openssl rand -hex 32)');
    }
  }
  if (parsed.RESEND_API_KEY && !parsed.MAIL_FROM) throw new Error('MAIL_FROM is required when RESEND_API_KEY is set (for example: Ludomania <noreply@ludomania.in>)');
  return parsed;
}

export const config = parseConfig(process.env);
export type Config = typeof config;

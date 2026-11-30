import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { COOKIE_SESSION_TOKEN } from '@ludo/shared';
import { HttpError } from './errors';

export const SESSION_COOKIE = 'ludo_session';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // matches the 30-day JWT

export interface CookieAuth {
  /** The web app's origin; unsafe requests that carry the cookie must come from it. */
  origin: string;
  sameSite: 'lax' | 'strict' | 'none';
  secure: boolean;
  domain?: string;
}

/** Reads one cookie from a Cookie header without a parsing dependency. */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0 || part.slice(0, i).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return undefined; }
  }
  return undefined;
}

const options = (c: CookieAuth) => ({ httpOnly: true, secure: c.secure, sameSite: c.sameSite, domain: c.domain, path: '/' as const });

/** Puts the session token in an httpOnly cookie, so page scripts (and anything injected into them) cannot read it. */
export function setSessionCookie(res: Response, c: CookieAuth, token: string) {
  res.cookie(SESSION_COOKIE, token, { ...options(c), maxAge: MAX_AGE_MS });
}
export function clearSessionCookie(res: Response, c: CookieAuth) {
  res.clearCookie(SESSION_COOKIE, options(c));
}

/**
 * Cookie sessions: when a request has the session cookie and no Authorization header, the cookie's token is used as the bearer
 * token, so every route keeps working unchanged. A cookie is sent by the browser on any request, so state-changing requests
 * that rely on it are CSRF-checked: the Origin header must be the web app's origin (SameSite is the second layer).
 */
export function cookieSession(c: CookieAuth): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (!token || req.headers.authorization) return next();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== c.origin) {
      return next(new HttpError(403, 'Request blocked: it did not come from the Ludo web app', 'CSRF_REJECTED'));
    }
    req.headers.authorization = `Bearer ${token}`;
    next();
  };
}

/** Token for a websocket handshake: explicit auth first, else the session cookie from an allowed origin. */
export function handshakeToken(auth: unknown, headers: { cookie?: string; origin?: string }, c?: CookieAuth): string | undefined {
  const given = (auth as { token?: unknown } | undefined)?.token;
  if (typeof given === 'string' && given !== COOKIE_SESSION_TOKEN) return given;
  if (!c) return undefined;
  // Browsers attach cookies to websocket handshakes from any site, so the origin must be checked here too.
  if (headers.origin !== c.origin) return undefined;
  return readCookie(headers.cookie, SESSION_COOKIE);
}

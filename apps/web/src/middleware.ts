import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from '@ludo/shared';

/**
 * Gives every page request its own nonce and a Content-Security-Policy that only runs scripts carrying it. Next reads the
 * nonce from the request's CSP header and stamps its own scripts; the root layout stamps the theme bootstrap script.
 */
const PRIVATE_PREFIXES = ['/room', '/admin', '/profile', '/store', '/friends', '/rewards', '/tournaments', '/achievements', '/leaderboard', '/watch', '/replays'];

export function middleware(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp({ nonce, apiUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000', dev: process.env.NODE_ENV !== 'production' });
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', csp);
  // Player-only screens must never appear in search results, even if a link to one leaks.
  const path = req.nextUrl.pathname;
  if (PRIVATE_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}

export const config = {
  // Skip static assets and prefetches: they do not render HTML.
  matcher: [{ source: '/((?!_next/static|_next/image|favicon.ico).*)', missing: [{ type: 'header', key: 'next-router-prefetch' }, { type: 'header', key: 'purpose', value: 'prefetch' }] }],
};

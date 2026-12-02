/** Placeholder the server returns as `token` when the real session lives in an httpOnly cookie (COOKIE_AUTH). Clients then send no Authorization header. */
export const COOKIE_SESSION_TOKEN = 'cookie';

export interface CspOptions {
  /** Per-request random value; scripts without it are blocked. */
  nonce: string;
  /** Base URL of the API (HTTP and websocket connections are allowed to it). */
  apiUrl: string;
  /** React dev tooling needs eval; never enabled in production. */
  dev?: boolean;
}

const origin = (url: string) => {
  try { return new URL(url).origin; } catch { return null; }
};

/**
 * Content-Security-Policy for the web app. Scripts must carry the nonce ('strict-dynamic' then lets those scripts load the
 * Google/Apple sign-in SDKs, so no host allow-list is needed for scripts). Inline styles stay allowed because React and Framer
 * Motion write style attributes; style injection cannot run code.
 */
export function buildCsp({ nonce, apiUrl, dev = false }: CspOptions): string {
  const api = origin(apiUrl);
  const ws = api ? api.replace(/^http/, 'ws') : null;
  const connect = ["'self'", api, ws, 'https://accounts.google.com', 'https://appleid.apple.com'].filter(Boolean);
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com'],
    // The API serves players' uploaded profile pictures.
    'img-src': ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com', ...(api ? [api] : [])],
    'font-src': ["'self'", 'data:'],
    'connect-src': connect as string[],
    'frame-src': ['https://accounts.google.com', 'https://appleid.apple.com'],
    'worker-src': ["'self'", 'blob:'],
    'media-src': ["'self'", 'data:', 'blob:'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`);
  if (!dev) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}

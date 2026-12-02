import type { APIRequestContext, Page } from '@playwright/test';

export const API = process.env.E2E_API_URL ?? 'http://localhost:4000';
export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'e2e-admin@ludo.test';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'e2e-admin-password-1';

export interface Session { token: string; user: { id: string; name: string } & Record<string, unknown> }

/** A fresh guest account. */
export async function newGuest(request: APIRequestContext): Promise<Session> {
  const res = await request.post(`${API}/api/auth/guest`, { data: {} });
  return (await res.json()) as Session;
}

/**
 * The admin account for the test run. The server must be started with ADMIN_EMAILS containing ADMIN_EMAIL, which turns this account
 * into an admin the first time it signs in.
 */
export async function adminSession(request: APIRequestContext): Promise<Session> {
  const register = await request.post(`${API}/api/auth/register`, { data: { name: 'E2E Admin', email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  if (register.ok()) return (await register.json()) as Session;
  const login = await request.post(`${API}/api/auth/login`, { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  if (!login.ok()) throw new Error(`Cannot sign in the e2e admin (${login.status()}). Start the server with ADMIN_EMAILS=${ADMIN_EMAIL}`);
  return (await login.json()) as Session;
}

export const authHeader = (s: Session) => ({ Authorization: `Bearer ${s.token}` });

/** Opens the app already signed in as this session, in the given theme and language. */
export async function signIn(page: Page, session: Session, settings: { theme?: 'light' | 'dark'; language?: 'en' | 'hi' } = {}) {
  await page.addInitScript(([auth, prefs]) => {
    localStorage.setItem('ludo-auth', auth);
    localStorage.setItem('ludo-settings', prefs);
  }, [
    JSON.stringify({ state: { token: session.token, user: session.user }, version: 0 }),
    JSON.stringify({ state: { theme: settings.theme ?? 'dark', language: settings.language ?? 'en', sfx: false, music: false, vibration: false, motion: 'reduce' }, version: 0 }),
  ] as const);
}

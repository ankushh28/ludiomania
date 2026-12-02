import { api, AuthResult } from './api';

export interface Providers {
  /** Whether the server can send email (password reset and confirmation). */
  email: boolean;
  google: { clientId: string } | null;
  apple: { clientId: string; redirectURI: string } | null;
}

export const GOOGLE_SDK = 'https://accounts.google.com/gsi/client';
export const APPLE_SDK = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';

const scripts = new Map<string, Promise<void>>();

/** Loads a third-party script once; a failed load can be retried. */
export function loadScript(src: string): Promise<void> {
  const existing = scripts.get(src);
  if (existing) return existing;
  const p = new Promise<void>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => { scripts.delete(src); el.remove(); reject(new Error('Could not load the sign-in provider. Check your connection or ad blocker.')); };
    document.head.appendChild(el);
  });
  scripts.set(src, p);
  return p;
}

export const fetchProviders = () => api<Providers>('/api/auth/providers');

/** One-time nonce the provider embeds in the ID token; the server spends it on sign-in. */
export const fetchNonce = async () => (await api<{ nonce: string }>('/api/auth/nonce', { body: {} })).nonce;

/** "First Last" from Apple's first-authorisation payload, or undefined if unusable (server needs 2+ chars). */
export function appleDisplayName(user: AppleSignInResponse['user']): string | undefined {
  const name = [user?.name?.firstName, user?.name?.lastName].filter(Boolean).join(' ').trim();
  return name.length >= 2 ? name.slice(0, 24) : undefined;
}

export const signInWithGoogleToken = (idToken: string, nonce: string) => api<AuthResult>('/api/auth/google', { body: { idToken, nonce } });

export const signInWithAppleToken = (idToken: string, nonce: string, name?: string) =>
  api<AuthResult>('/api/auth/apple', { body: { idToken, nonce, ...(name ? { name } : {}) } });

/** Runs Apple's popup flow and exchanges the result for a session. Returns null if the user closed the popup. */
export async function signInWithApple(cfg: NonNullable<Providers['apple']>): Promise<AuthResult | null> {
  await loadScript(APPLE_SDK);
  if (!window.AppleID) throw new Error('Apple sign-in is unavailable');
  const nonce = await fetchNonce();
  window.AppleID.auth.init({ clientId: cfg.clientId, scope: 'name email', redirectURI: cfg.redirectURI, nonce, usePopup: true });
  let res: AppleSignInResponse;
  try {
    res = await window.AppleID.auth.signIn();
  } catch (e) {
    const code = (e as { error?: string }).error;
    if (code === 'popup_closed_by_user' || code === 'user_cancelled_authorize') return null;
    throw new Error('Apple sign-in failed. Please try again.');
  }
  return signInWithAppleToken(res.authorization.id_token, nonce, appleDisplayName(res.user));
}

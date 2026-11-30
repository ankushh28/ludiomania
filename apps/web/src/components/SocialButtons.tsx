'use client';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AuthResult } from '@/lib/api';
import { fetchNonce, fetchProviders, GOOGLE_SDK, loadScript, signInWithApple, signInWithGoogleToken } from '@/lib/social';
import { useSettings } from '@/store/settings';

const AppleLogo = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M16.37 1.43c0 1.14-.46 2.22-1.2 3.01-.8.86-2.1 1.52-3.15 1.43-.13-1.1.41-2.25 1.15-3.02.82-.86 2.2-1.5 3.2-1.42zM20.5 17.3c-.55 1.27-.82 1.84-1.53 2.96-.99 1.57-2.39 3.53-4.12 3.54-1.54.02-1.94-1-4.03-.99-2.09.01-2.53 1.01-4.07.99-1.73-.02-3.05-1.78-4.04-3.35C-.1 16.26-.4 11.3 1.3 8.68c1.2-1.86 3.1-2.95 4.88-2.95 1.82 0 2.96 1 4.46 1 1.46 0 2.35-1 4.45-1 1.58 0 3.26.86 4.46 2.35-3.92 2.15-3.28 7.75.95 9.22z" />
  </svg>
);

/**
 * "Continue with Google / Apple". Only the providers the server has configured are shown, and
 * nothing renders when neither is. Every attempt uses a fresh server-issued one-time nonce.
 */
export function SocialButtons({ onSuccess }: { onSuccess: (r: AuthResult) => void }) {
  const theme = useSettings((s) => s.theme);
  const { data: providers } = useQuery({ queryKey: ['auth-providers'], queryFn: fetchProviders, staleTime: 5 * 60_000, retry: 1 });
  const googleHost = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const googleClientId = providers?.google?.clientId;
  useEffect(() => {
    if (!googleClientId) return;
    let cancelled = false;

    /** (Re)initialises the Google button with a new nonce; called again after every attempt because a nonce is single-use. */
    const init = async () => {
      try {
        await loadScript(GOOGLE_SDK);
        const nonce = await fetchNonce();
        if (cancelled || !googleHost.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          nonce,
          ux_mode: 'popup',
          callback: async (resp) => {
            setError(null);
            try {
              onSuccess(await signInWithGoogleToken(resp.credential, nonce));
            } catch (e) {
              setError((e as Error).message);
              void init();
            }
          },
        });
        googleHost.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleHost.current, {
          theme: theme === 'dark' ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: 280,
        });
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    };
    void init();
    return () => { cancelled = true; };
  }, [googleClientId, theme, onSuccess]);

  if (!providers || (!providers.google && !providers.apple)) return null;

  const apple = providers.apple;
  const onApple = async () => {
    if (!apple) return;
    setBusy(true);
    setError(null);
    try {
      const result = await signInWithApple(apple);
      if (result) onSuccess(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3" aria-label="Social sign-in">
      <div className="flex items-center gap-3 text-xs uppercase tracking-wide opacity-60">
        <span className="h-px flex-1 bg-current opacity-30" />or continue with<span className="h-px flex-1 bg-current opacity-30" />
      </div>
      <div className="flex flex-col items-center gap-3">
        {providers.google && <div ref={googleHost} data-testid="google-button" className="flex min-h-10 justify-center" />}
        {apple && (
          <button type="button" onClick={onApple} disabled={busy}
            className="inline-flex h-10 w-[280px] items-center justify-center gap-2 rounded-full bg-black px-4 text-sm font-semibold text-white ring-1 ring-white/20 transition hover:bg-neutral-800 disabled:opacity-60 dark:bg-white dark:text-black dark:hover:bg-neutral-200">
            <AppleLogo />{busy ? 'Signing in…' : 'Continue with Apple'}
          </button>
        )}
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-500/20 p-3 text-center text-sm text-red-600 dark:text-red-300">{error}</p>}
    </div>
  );
}

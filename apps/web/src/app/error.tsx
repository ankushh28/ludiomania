'use client';
import { useEffect } from 'react';
import { reportClientError } from '@/lib/reportError';

/** Shown when a page crashes while rendering. Offers a retry, clearing the saved login (a common cause after upgrades), and the lobby. */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, { digest: error.digest });
  }, [error]);

  const clearAndReload = () => {
    try {
      localStorage.removeItem('ludo-auth');
      localStorage.removeItem('ludo-settings');
    } catch {
      // storage may be blocked
    }
    window.location.href = '/';
  };

  return (
    <div role="alert" className="mx-auto mt-24 max-w-md space-y-4 rounded-3xl border border-white/20 bg-white/10 p-6 text-center shadow-xl backdrop-blur">
      <div className="text-5xl">🎲💥</div>
      <h1 className="text-2xl font-extrabold">Something went wrong</h1>
      <p className="text-sm opacity-80">The page hit an unexpected error. It has been reported. You can try again, or go back to the lobby.</p>
      {error.digest && <p className="text-xs opacity-60">Reference: {error.digest}</p>}
      <div className="flex flex-col gap-2">
        <button className="btn" onClick={reset}>Try again</button>
        <a className="btn-ghost" href="/">Back to lobby</a>
        <button className="text-xs underline opacity-70" onClick={clearAndReload}>Still broken? Reset saved login and settings</button>
      </div>
    </div>
  );
}

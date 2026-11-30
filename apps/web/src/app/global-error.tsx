'use client';
import { useEffect } from 'react';
import { reportClientError } from '@/lib/reportError';

/** Last-resort boundary for crashes in the root layout itself, so it renders its own <html> and uses no app styles. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, { digest: error.digest });
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#0b1020', color: '#f1f5f9', fontFamily: 'system-ui, sans-serif' }}>
        <div role="alert" style={{ maxWidth: 380, padding: 24, textAlign: 'center' }}>
          <div style={{ fontSize: 48 }}>🎲</div>
          <h1 style={{ fontSize: 22, margin: '8px 0' }}>Ludomania hit a problem</h1>
          <p style={{ opacity: 0.8, fontSize: 14 }}>Please reload the page. If it keeps happening, clear this site&apos;s data in your browser settings.</p>
          {error.digest && <p style={{ opacity: 0.6, fontSize: 12 }}>Reference: {error.digest}</p>}
          <button onClick={reset} style={{ marginTop: 12, padding: '10px 20px', borderRadius: 12, border: 0, background: '#6366f1', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Reload</button>
        </div>
      </body>
    </html>
  );
}

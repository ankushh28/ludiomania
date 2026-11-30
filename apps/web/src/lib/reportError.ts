import { API_URL } from './api';

const sent = new Set<string>();

/**
 * Tells the server about a browser crash so it shows up in logs and metrics. Fire-and-forget, deduplicated per
 * message and capped per page load, and it never throws (an error reporter must not cause errors).
 */
export function reportClientError(error: unknown, extra: { digest?: string } = {}): void {
  try {
    const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Unknown error');
    const message = (e.message || 'Unknown error').slice(0, 500);
    if (sent.has(message) || sent.size >= 10) return;
    sent.add(message);
    void fetch(`${API_URL}/api/client-errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, stack: e.stack?.slice(0, 4000), url: window.location.pathname, digest: extra.digest }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // ignore
  }
}

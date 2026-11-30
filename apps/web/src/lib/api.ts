import { COOKIE_SESSION_TOKEN, type PublicUser } from '@ludo/shared';
import { useAuth } from '@/store/auth';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = useAuth.getState().token;
  const res = await fetch(`${API_URL}${path}`, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    // In cookie mode the session is an httpOnly cookie the browser attaches itself; there is no token to send.
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(token && token !== COOKIE_SESSION_TOKEN ? { Authorization: `Bearer ${token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  // Only a dead session signs the user out; a wrong password or code on a security form is just an error message.
  if (res.status === 401 && token && (data.code === 'UNAUTHORIZED' || data.code === undefined)) useAuth.getState().logout();
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Request failed', data.code);
  return data as T;
}

export interface AuthResult {
  token: string;
  user: PublicUser;
}

export interface LeaderRow {
  rank: number;
  id: string;
  name: string;
  avatar: string;
  level: number;
  stats: PublicUser['stats'];
}

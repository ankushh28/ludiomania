import { io, Socket } from 'socket.io-client';
import type { ClientToServer, ServerToClient, Ack } from '@ludo/shared';
import { API_URL } from './api';
import { useAuth } from '@/store/auth';

export type LudoClient = Socket<ServerToClient, ClientToServer>;
let socket: LudoClient | null = null;
let tokenUsed: string | null = null;

/** Single shared, authenticated socket with automatic reconnection. */
export function getSocket(): LudoClient | null {
  const token = useAuth.getState().token;
  if (!token) return null;
  if (socket && tokenUsed === token) return socket;
  socket?.disconnect();
  tokenUsed = token;
  socket = io(API_URL, {
    auth: { token },
    withCredentials: true, // lets the browser send the session cookie in cookie mode
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
  });
  return socket;
}

export function closeSocket() {
  socket?.disconnect();
  socket = null;
  tokenUsed = null;
}

/** Promise wrapper around acked socket emits. */
export function request<T extends object = object>(fn: (cb: (r: Ack<T>) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server did not respond')), 8000);
    fn((r) => {
      clearTimeout(timer);
      if (r.ok) resolve(r as T);
      else reject(new Error(r.error));
    });
  });
}

// Whenever the session ends (log out, or the server says it is no longer valid) stop the socket, so it does not keep
// reconnecting with a dead token.
useAuth.subscribe((state, prev) => {
  if (prev.token && !state.token) closeSocket();
});

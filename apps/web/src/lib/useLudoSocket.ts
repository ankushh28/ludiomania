'use client';
import { useEffect } from 'react';
import { bindSocket } from '@/store/game';
import { getSocket } from '@/lib/socket';
import { useAuth } from '@/store/auth';

/** Opens the shared socket for the signed-in user and mirrors it into the game store. */
export function useLudoSocket() {
  const token = useAuth((s) => s.token);
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    return bindSocket(socket);
  }, [token]);
}

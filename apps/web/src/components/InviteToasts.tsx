'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { useSocial } from '@/store/social';
import { useGame } from '@/store/game';
import { getSocket, request } from '@/lib/socket';
import { play } from '@/lib/sound';

/** Global popups for room invitations from friends. */
export function InviteToasts() {
  const { invites, dismiss } = useSocial();
  const router = useRouter();
  const inRoom = useGame((s) => s.room);
  const [error, setError] = useState<string | null>(null);

  const accept = async (code: string, at: number) => {
    const s = getSocket();
    if (!s) return;
    play('click');
    try {
      if (inRoom && inRoom.code !== code) await request((cb) => s.emit('room:leave', cb));
      await request((cb) => s.emit('room:join', { code }, cb));
      dismiss(at);
      router.push(`/room/${code}`);
    } catch (e) {
      setError((e as Error).message);
      dismiss(at);
    }
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3">
      <AnimatePresence>
        {invites.map((i) => (
          <motion.div key={i.at} initial={{ y: -60, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20 }} role="alert"
            className="glass pointer-events-auto flex w-full max-w-md items-center gap-3 p-3">
            <span className="text-3xl">🎲</span>
            <p className="flex-1 text-sm"><b>{i.from.name}</b> invited you to play</p>
            <button className="btn !px-4 !py-2 text-sm" onClick={() => accept(i.code, i.at)}>Join</button>
            <button className="btn-ghost !px-3 !py-2 text-sm" aria-label="Dismiss invite" onClick={() => dismiss(i.at)}>✕</button>
          </motion.div>
        ))}
        {error && (
          <motion.button key="err" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setError(null)}
            className="pointer-events-auto rounded-2xl bg-red-500 px-4 py-2 text-sm font-semibold text-white shadow-lg">{error}</motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

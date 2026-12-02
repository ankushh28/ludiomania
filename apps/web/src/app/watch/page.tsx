'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import type { LiveGame } from '@ludo/shared';
import { useAuth } from '@/store/auth';
import { useGame } from '@/store/game';
import { getSocket, request } from '@/lib/socket';
import { play } from '@/lib/sound';
import { Avatar } from '@/components/Avatar';
import { COLOR_HEX } from '@/components/Board';
import { PageBanner } from '@/components/PageBanner';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';

/** Public games being played right now: pick one and watch from the sidelines. */
export default function WatchPage() {
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const hydrated = useAuth((s) => s.hydrated);
  const connected = useGame((s) => s.connected);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState<string | null>(null);

  const live = useQuery({
    queryKey: ['live-games'],
    queryFn: async () => (await request<{ games: LiveGame[] }>((cb) => getSocket()!.emit('games:live', cb))).games,
    enabled: !!token && connected,
    refetchInterval: 8000,
  });

  const watch = async (code: string) => {
    setError(null);
    setJoining(code);
    play('click');
    try {
      await request((cb) => getSocket()!.emit('room:spectate', { code }, cb));
      router.push(`/room/${code}`);
    } catch (e) {
      setError((e as Error).message);
      void live.refetch();
    } finally {
      setJoining(null);
    }
  };

  if (!hydrated) return <Splash />;
  if (!token) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;

  return (
    <>
      <TopBar />
      <PageBanner icon="👀" title="Watch live games" tone="blue" subtitle="Public matches in progress. Watching is free. Players only see how many people are watching." />
      {error && <p role="alert" className="mb-3 rounded-2xl bg-red-500/20 p-3 text-sm text-red-600 dark:text-red-300">{error}</p>}
      {(live.isLoading || !connected) && <p className="glass p-6">Looking for games…</p>}
      {live.data?.length === 0 && (
        <p className="glass p-6">No public games are running right now. Start a <b>Quick match</b> from the lobby and others can watch you!</p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {live.data?.map((g, i) => (
          <motion.div key={g.code} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="glass space-y-3 p-5">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-black/20 px-3 py-1 text-xs font-extrabold uppercase tracking-wide">{g.mode}</span>
              <span className="text-sm font-bold" aria-label={`${g.spectators} watching`}>👀 {g.spectators}</span>
            </div>
            <ul className="grid grid-cols-2 gap-2">
              {g.players.map((p) => (
                <li key={p.userId} className="flex items-center gap-2 rounded-2xl bg-black/10 p-2 dark:bg-white/10">
                  <span className="block h-9 w-9 shrink-0 rounded-full ring-2 text-sm" style={{ ['--tw-ring-color' as string]: p.color ? COLOR_HEX[p.color].base : '#94a3b8' }}>
                    <Avatar userId={p.userId} avatar={p.avatar} name={p.name} isBot={p.isBot} />
                  </span>
                  <span className="min-w-0 truncate text-sm font-bold">{p.name}</span>
                </li>
              ))}
            </ul>
            <button className="btn w-full" disabled={joining === g.code} onClick={() => void watch(g.code)}>{joining === g.code ? 'Joining…' : 'Watch'}</button>
          </motion.div>
        ))}
      </div>
    </>
  );
}

'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';
import { PageBanner } from '@/components/PageBanner';
import { play } from '@/lib/sound';

interface TournamentRow {
  id: string; name: string; size: number; entryFee: number; status: 'registration' | 'running' | 'finished' | 'cancelled';
  startsAt: string; players: number; prizePool: number; joined: boolean;
}

function useCountdown(iso: string) {
  const [left, setLeft] = useState(() => Date.parse(iso) - Date.now());
  useEffect(() => {
    const id = setInterval(() => setLeft(Date.parse(iso) - Date.now()), 1000);
    return () => clearInterval(id);
  }, [iso]);
  return left;
}
const fmtLeft = (ms: number) => {
  if (ms <= 0) return 'starting…';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
};

function Card({ t, onJoin, onLeave, busy }: { t: TournamentRow; onJoin: () => void; onLeave: () => void; busy: boolean }) {
  const left = useCountdown(t.startsAt);
  return (
    <motion.div layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="glass flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/tournaments/${t.id}`} className="text-lg font-extrabold hover:underline">{t.name}</Link>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${t.status === 'running' ? 'bg-green-500/30' : 'bg-indigo-500/30'}`}>{t.status === 'running' ? 'LIVE' : 'OPEN'}</span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-black/10 p-2"><b>{t.players}/{t.size}</b><br /><span className="text-xs opacity-70">players</span></div>
        <div className="rounded-xl bg-black/10 p-2"><b>{t.entryFee ? `🪙 ${t.entryFee}` : 'Free'}</b><br /><span className="text-xs opacity-70">entry</span></div>
        <div className="rounded-xl bg-black/10 p-2"><b>🪙 {t.prizePool}</b><br /><span className="text-xs opacity-70">prize pool</span></div>
      </div>
      {t.status === 'registration' && <p className="text-sm opacity-80">Starts in {fmtLeft(left)} or when full</p>}
      <div className="flex gap-2">
        <Link href={`/tournaments/${t.id}`} className="btn-ghost flex-1 !py-2">{t.status === 'running' ? 'Watch bracket' : 'Details'}</Link>
        {t.status === 'registration' && (t.joined
          ? <button className="btn-ghost flex-1 !py-2" disabled={busy} onClick={onLeave}>Leave</button>
          : <button className="btn flex-1 !py-2" disabled={busy || t.players >= t.size} onClick={onJoin}>{t.players >= t.size ? 'Full' : 'Join'}</button>)}
      </div>
    </motion.div>
  );
}

export default function TournamentsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const token = useAuth((s) => s.token);
  const [error, setError] = useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['tournaments'], queryFn: () => api<{ active: TournamentRow[]; recent: TournamentRow[] }>('/api/tournaments'), enabled: !!token, refetchInterval: 20000 });

  const act = useMutation({
    mutationFn: ({ id, kind }: { id: string; kind: 'join' | 'leave' }) => api(`/api/tournaments/${id}/${kind}`, { method: 'POST', body: {} }),
    onMutate: () => setError(null),
    onSuccess: async () => {
      play('click');
      await qc.invalidateQueries({ queryKey: ['tournaments'] });
      const me = await api<import('@ludo/shared').PublicUser>('/api/users/me');
      useAuth.getState().setUser(me);
    },
    onError: (e) => setError((e as Error).message),
  });

  const hydrated = useAuth((st) => st.hydrated);
  if (!hydrated) return <Splash />;
  if (!token) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;

  return (
    <>
      <TopBar />
      <PageBanner icon="🏆" title="Tournaments" tone="gold" subtitle="Single elimination, 1v1 matches. Entry fees form the prize pool: 60% winner, 25% runner-up, 7.5% each semifinal loser." />
      {error && <p role="alert" className="mb-3 rounded-2xl bg-red-500/20 p-3 text-sm text-red-600 dark:text-red-300">{error}</p>}
      {isLoading && <p>Loading…</p>}
      {data?.active.length === 0 && <p className="glass p-6">No tournaments right now – check back soon.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {data?.active.map((t) => <Card key={t.id} t={t} busy={act.isPending} onJoin={() => act.mutate({ id: t.id, kind: 'join' })} onLeave={() => act.mutate({ id: t.id, kind: 'leave' })} />)}
      </div>
      {!!data?.recent.length && (
        <section className="mt-6 space-y-2">
          <h2 className="text-lg font-bold">Recently finished</h2>
          {data.recent.map((t) => <Link key={t.id} href={`/tournaments/${t.id}`} className="glass flex justify-between p-3 text-sm"><b>{t.name}</b><span>🪙 {t.prizePool} pool</span></Link>)}
        </section>
      )}
    </>
  );
}

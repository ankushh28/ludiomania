'use client';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { api, LeaderRow } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';
import { PageBanner } from '@/components/PageBanner';
import { useT } from '@/lib/i18n';

export default function Leaderboard() {
  const t = useT();
  const token = useAuth((s) => s.token);
  const me = useAuth((s) => s.user);
  const hydrated = useAuth((s) => s.hydrated);
  const { data, isLoading, error } = useQuery({ queryKey: ['leaderboard'], queryFn: () => api<LeaderRow[]>('/api/users/leaderboard?limit=50'), enabled: !!token });

  return (
    <>
      <TopBar />
      <PageBanner icon="📊" title={t('page.leaderboard.title')} tone="gold" subtitle={t('page.leaderboard.sub')} />
      {!hydrated && <Splash />}
      {hydrated && !token && <p>Please sign in from the lobby first.</p>}
      {isLoading && <p>Loading…</p>}
      {error && <p role="alert">{(error as Error).message}</p>}
      {data?.length === 0 && <p className="glass p-6">No ranked players yet – finish a match to appear here.</p>}
      <ol className="space-y-2">
        {data?.map((r, i) => (
          <motion.li key={r.id} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 12) * 0.04 }}
            className={`glass flex items-center gap-4 p-3 ${r.id === me?.id ? 'ring-2 ring-indigo-400' : ''}`}>
            <span className="w-10 text-center text-xl font-black">{r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</span>
            <span className="flex-1 truncate font-semibold">{r.name} <span className="text-xs opacity-60">Lv {r.level}</span></span>
            <span className="font-bold">{r.stats.won} wins</span>
            <span className="text-sm opacity-70">{r.stats.played ? Math.round((r.stats.won / r.stats.played) * 100) : 0}%</span>
          </motion.li>
        ))}
      </ol>
    </>
  );
}

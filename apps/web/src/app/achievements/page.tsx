'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import type { AchievementDef, Tier } from '@ludo/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';
import { PageBanner } from '@/components/PageBanner';
import { useT } from '@/lib/i18n';

type Row = AchievementDef & { progress: number; unlockedAt: string | null };
const TIER: Record<Tier, string> = { bronze: '#d97706', silver: '#94a3b8', gold: '#facc15' };
/** Darker shades for the label text, readable on the light theme. */
const TIER_TEXT: Record<Tier, string> = { bronze: '#b45309', silver: '#475569', gold: '#a16207' };
const FILTERS = ['all', 'unlocked', 'locked'] as const;

export default function AchievementsPage() {
  const t = useT();
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const { data, isLoading, error } = useQuery({ queryKey: ['achievements'], queryFn: () => api<Row[]>('/api/achievements'), enabled: !!token });

  const hydrated = useAuth((st) => st.hydrated);
  if (!hydrated) return <Splash />;
  if (!token) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;

  const done = data?.filter((a) => a.unlockedAt).length ?? 0;
  const rows = (data ?? []).filter((a) => filter === 'all' || (filter === 'unlocked') === !!a.unlockedAt);

  return (
    <>
      <TopBar />
      <PageBanner icon="🏅" title={t('page.achievements.title')} tone="rose" subtitle={t('page.achievements.sub')}>
        {data && <span className="chip bg-white/85">{done}/{data.length} unlocked</span>}
      </PageBanner>
      {data && (
        <div className="bar-track mb-4" aria-label="Overall progress">
          <motion.div className="bar-fill" initial={{ width: 0 }} animate={{ width: `${(done / data.length) * 100}%` }} />
        </div>
      )}
      <div className="mb-4 flex gap-2" role="tablist">
        {FILTERS.map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
            className={`capitalize ${filter === f ? 'tab-on' : 'tab'}`}>{f}</button>
        ))}
      </div>
      {isLoading && <p>Loading…</p>}
      {error && <p role="alert">{(error as Error).message}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {rows.map((a, i) => (
          <motion.div key={a.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }}
            className={`glass flex items-center gap-4 p-4 ${a.unlockedAt ? '' : 'opacity-80'}`} style={{ boxShadow: a.unlockedAt ? `0 0 0 2px ${TIER[a.tier]}` : undefined }}>
            <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl text-3xl ${a.unlockedAt ? '' : 'grayscale'}`} style={{ background: `${TIER[a.tier]}33` }}>{a.icon}</span>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-bold">{a.title} <span className="text-xs font-semibold uppercase text-[color:var(--text-light)] dark:text-[color:var(--text-dark)]" style={{ '--text-light': TIER_TEXT[a.tier], '--text-dark': TIER[a.tier] } as React.CSSProperties}>{a.tier}</span></p>
              <p className="text-sm opacity-80">{a.description}</p>
              <div className="h-2 overflow-hidden rounded-full bg-black/20"><div className="h-full" style={{ width: `${(a.progress / a.target) * 100}%`, background: TIER[a.tier] }} /></div>
              <p className="flex justify-between text-xs">
                <span>{a.unlockedAt ? `Unlocked ${new Date(a.unlockedAt).toLocaleDateString()}` : `${a.progress}/${a.target}`}</span>
                <span>{[a.reward.coins && `🪙${a.reward.coins}`, a.reward.diamonds && `💎${a.reward.diamonds}`].filter(Boolean).join(' ')}</span>
              </p>
            </div>
          </motion.div>
        ))}
      </div>
    </>
  );
}

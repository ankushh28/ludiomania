'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  canClaim, getItem, LEVEL_PRICE_DIAMONDS, levelForXp, PREMIUM_PRICE_DIAMONDS, PublicUser, rewardFor, SEASON_LEVELS, SeasonReward,
  SeasonStatus, Track, XP_PER_LEVEL,
} from '@ludo/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';
import { play, vibrate } from '@/lib/sound';

type Status = SeasonStatus & { user: PublicUser };

const label = (r: SeasonReward) =>
  [r.item && `🎁 ${getItem(r.item)?.name ?? r.item}`, r.coins && `🪙 ${r.coins}`, r.diamonds && `💎 ${r.diamonds}`].filter(Boolean).join('\n');

function useTimeLeft(iso?: string) {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (!iso) return;
    const tick = () => setMs(Math.max(0, Date.parse(iso) - Date.now()));
    tick();
    const id = setInterval(tick, 60000);
    return () => clearInterval(id);
  }, [iso]);
  return `${Math.floor(ms / 86400000)}d ${Math.floor((ms % 86400000) / 3600000)}h left`;
}

export default function SeasonPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { token, setUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const { data, isLoading } = useQuery({ queryKey: ['season'], queryFn: () => api<Status>('/api/season'), enabled: !!token });
  const timeLeft = useTimeLeft(data?.season?.endsAt);

  const apply = (r: Status) => { setUser(r.user); qc.setQueryData(['season'], r); };
  const buyPremium = useMutation({ mutationFn: () => api<Status>('/api/season/premium', { body: {} }), onSuccess: (r) => { apply(r); play('reward'); confetti({ particleCount: 120, spread: 80, origin: { y: 0.4 } }); }, onError: (e) => setError((e as Error).message) });
  const buyLevel = useMutation({ mutationFn: () => api<Status>('/api/season/level', { body: {} }), onSuccess: (r) => { apply(r); play('reward'); }, onError: (e) => setError((e as Error).message) });
  const claim = useMutation({
    mutationFn: (v: { level: number; track: Track }) => api<Status>('/api/season/claim', { body: v }),
    onMutate: () => setError(null),
    onSuccess: (r) => { apply(r); play('reward'); vibrate(40); void qc.invalidateQueries({ queryKey: ['store'] }); },
    onError: (e) => setError((e as Error).message),
  });

  const level = data ? levelForXp(data.progress.xp) : 0;
  useEffect(() => {
    // Bring the player's current level into view once.
    const el = scroller.current?.querySelector<HTMLElement>(`[data-level="${Math.max(1, level)}"]`);
    el?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [level, data?.season?.id]);

  const hydrated = useAuth((st) => st.hydrated);
  if (!hydrated) return <Splash />;
  if (!token) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;

  const p = data?.progress;
  const into = p ? Math.min(p.xp - level * XP_PER_LEVEL, XP_PER_LEVEL) : 0;

  return (
    <>
      <TopBar />
      {isLoading && <p>Loading…</p>}
      {data && !data.season && <div className="glass p-6 text-center">There is no active season right now. Check back soon!</div>}
      {data?.season && p && (
        <div className="space-y-4">
          <div className="glass space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-3xl font-extrabold">🎟️ Season {data.season.number}: {data.season.name}</h1>
              <span className="rounded-full bg-black/10 px-3 py-1 text-sm font-bold">{timeLeft}</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-pink-500 text-2xl font-black text-white">{level}</span>
              <div className="flex-1">
                <div className="h-3 overflow-hidden rounded-full bg-black/20" aria-label="Season XP">
                  <motion.div className="h-full bg-gradient-to-r from-indigo-500 to-pink-500" initial={{ width: 0 }} animate={{ width: level >= SEASON_LEVELS ? '100%' : `${(into / XP_PER_LEVEL) * 100}%` }} />
                </div>
                <p className="mt-1 text-xs opacity-70">{level >= SEASON_LEVELS ? 'Max level reached!' : `${into}/${XP_PER_LEVEL} XP to level ${level + 1} · win +40 XP, play +15 XP`}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {!p.premium && <button className="btn" disabled={buyPremium.isPending} onClick={() => buyPremium.mutate()}>⭐ Unlock Premium · 💎 {PREMIUM_PRICE_DIAMONDS}</button>}
              {p.premium && <span className="rounded-2xl bg-amber-400 px-4 py-3 font-bold text-slate-900">⭐ Premium active</span>}
              {level < SEASON_LEVELS && <button className="btn-ghost" disabled={buyLevel.isPending} onClick={() => buyLevel.mutate()}>Buy a level · 💎 {LEVEL_PRICE_DIAMONDS}</button>}
            </div>
            {error && <p role="alert" className="rounded-2xl bg-red-500/20 p-3 text-sm text-red-600 dark:text-red-300">{error}</p>}
          </div>

          <div ref={scroller} className="flex gap-3 overflow-x-auto pb-4" aria-label="Season rewards">
            <div className="flex w-20 shrink-0 flex-col justify-end gap-3 pb-1 text-right text-xs font-bold uppercase opacity-70">
              <span className="py-9">Premium ⭐</span><span className="py-2">Level</span><span className="py-9">Free</span>
            </div>
            {Array.from({ length: SEASON_LEVELS }, (_, i) => i + 1).map((l) => (
              <div key={l} data-level={l} className="flex w-28 shrink-0 flex-col gap-2">
                {(['premium', 'free'] as const).map((track) => {
                  const r = rewardFor(l, track);
                  const claimed = (track === 'free' ? p.claimedFree : p.claimedPremium).includes(l);
                  const check = canClaim(p, l, track);
                  const locked = track === 'premium' && !p.premium;
                  const cell = (
                    <motion.div key={track} whileHover={{ y: -3 }} className={`glass flex h-24 flex-col items-center justify-between p-2 text-center text-xs font-semibold ${claimed ? 'opacity-50' : ''} ${check.ok ? 'ring-2 ring-green-400' : ''}`}>
                      <span className="whitespace-pre-line">{locked ? `🔒\n${label(r)}` : label(r)}</span>
                      {claimed ? <span>✓ Claimed</span> : (
                        <button className="btn !rounded-lg !px-2 !py-0.5 text-[11px]" disabled={!check.ok || claim.isPending} onClick={() => claim.mutate({ level: l, track })}>Claim</button>
                      )}
                    </motion.div>
                  );
                  return track === 'premium' ? (
                    <div key={track} className="flex flex-col gap-2">
                      {cell}
                      <div className={`grid h-9 place-items-center rounded-xl text-sm font-black ${level >= l ? 'bg-gradient-to-r from-indigo-500 to-pink-500 text-white' : 'bg-black/15'}`}>{l}</div>
                    </div>
                  ) : cell;
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

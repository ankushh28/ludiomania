'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { MissionView, PublicUser, SPIN_PRIZES } from '@ludo/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';
import { PageBanner } from '@/components/PageBanner';
import { useT } from '@/lib/i18n';
import { play, vibrate } from '@/lib/sound';

interface SpinStatus { canSpinFree: boolean; nextFreeSpinAt: number | null; extraSpinDiamonds: number }
interface SpinResult extends SpinStatus { index: number; prize: { label: string }; user: PublicUser }

const SEG = 360 / SPIN_PRIZES.length;
const PALETTE = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#a855f7', '#14b8a6'];

function Wheel({ rotation }: { rotation: number }) {
  const r = 150;
  const paths = SPIN_PRIZES.map((p, i) => {
    const a0 = ((i * SEG - 90) * Math.PI) / 180;
    const a1 = (((i + 1) * SEG - 90) * Math.PI) / 180;
    const mid = (((i + 0.5) * SEG - 90) * Math.PI) / 180;
    return (
      <g key={p.label}>
        <path d={`M${r} ${r} L${r + r * Math.cos(a0)} ${r + r * Math.sin(a0)} A${r} ${r} 0 0 1 ${r + r * Math.cos(a1)} ${r + r * Math.sin(a1)} Z`} fill={PALETTE[i % PALETTE.length]} stroke="#fff" strokeWidth="2" />
        <text x={r + r * 0.65 * Math.cos(mid)} y={r + r * 0.65 * Math.sin(mid)} fill="#fff" fontSize="14" fontWeight="800" textAnchor="middle" dominantBaseline="middle"
          transform={`rotate(${(i + 0.5) * SEG > 180 ? (i + 0.5) * SEG + 90 : (i + 0.5) * SEG - 90}, ${r + r * 0.65 * Math.cos(mid)}, ${r + r * 0.65 * Math.sin(mid)})`}>{p.label}</text>
      </g>
    );
  });
  return (
    <div className="relative mx-auto aspect-square w-full max-w-xs">
      <div className="absolute -top-2 left-1/2 z-10 -translate-x-1/2 text-4xl drop-shadow" aria-hidden>▼</div>
      <motion.svg viewBox="0 0 300 300" className="h-full w-full rounded-full shadow-2xl" animate={{ rotate: rotation }} transition={{ duration: 4.5, ease: [0.12, 0.8, 0.2, 1] }} role="img" aria-label="Lucky spin wheel">
        {paths}
        <circle cx={r} cy={r} r="18" fill="#fff" />
      </motion.svg>
    </div>
  );
}

function useCountdown(until: number | null) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!until) { setLeft(0); return; }
    const tick = () => setLeft(Math.max(0, until - Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [until]);
  return left;
}
const fmt = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ${s % 60}s`; };

export default function RewardsPage() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const { token, user, setUser } = useAuth();
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const status = useQuery({ queryKey: ['spin'], queryFn: () => api<SpinStatus>('/api/rewards/spin'), enabled: !!token });
  const missions = useQuery({ queryKey: ['missions'], queryFn: () => api<MissionView[]>('/api/rewards/missions'), enabled: !!token });
  const wait = useCountdown(status.data?.nextFreeSpinAt ?? null);
  const canFree = !!status.data && (status.data.canSpinFree || wait === 0);

  const spin = useMutation({
    mutationFn: (extra: boolean) => api<SpinResult>('/api/rewards/spin', { body: { extra } }),
    onMutate: () => { setError(null); setResult(null); setSpinning(true); },
    onSuccess: (r) => {
      // Land the chosen segment under the pointer after several full turns.
      setRotation((cur) => Math.ceil(cur / 360) * 360 + 360 * 5 + (360 - (r.index + 0.5) * SEG));
      setTimeout(() => {
        setSpinning(false);
        setResult(r.prize.label);
        setUser(r.user);
        play('reward');
        vibrate([50, 30, 50]);
        confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
        qc.setQueryData(['spin'], { canSpinFree: r.canSpinFree, nextFreeSpinAt: r.nextFreeSpinAt, extraSpinDiamonds: r.extraSpinDiamonds });
      }, 4600);
    },
    onError: (e) => { setSpinning(false); setError((e as Error).message); },
  });

  const claim = useMutation({
    mutationFn: (id: string) => api<{ user: PublicUser; missions: MissionView[] }>(`/api/rewards/missions/${id}/claim`, { method: 'POST', body: {} }),
    onSuccess: (r) => { play('reward'); setUser(r.user); qc.setQueryData(['missions'], r.missions); },
    onError: (e) => setError((e as Error).message),
  });
  const daily = useMutation({
    mutationFn: () => api<{ coins: number; diamonds: number; streak: number; user: PublicUser }>('/api/users/me/daily-reward', { method: 'POST', body: {} }),
    onSuccess: (r) => { play('reward'); setUser(r.user); setResult(`Daily reward: +${r.coins} coins (day ${r.streak})`); },
    onError: (e) => setError((e as Error).message),
  });

  const hydrated = useAuth((st) => st.hydrated);
  if (!hydrated) return <Splash />;
  if (!token || !user) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;

  return (
    <>
      <TopBar />
      <PageBanner icon="🎁" title={t('page.rewards.title')} tone="green" subtitle={t('page.rewards.sub')} />
      <div className="grid gap-4 md:grid-cols-2">
        <section className="glass space-y-4 p-6">
          <h2 className="text-xl font-extrabold">🎡 Lucky Spin</h2>
          <Wheel rotation={rotation} />
          <button className="btn w-full" disabled={spinning || !canFree} onClick={() => spin.mutate(false)}>
            {spinning ? 'Spinning…' : canFree ? 'Free spin!' : `Next free spin in ${fmt(wait)}`}
          </button>
          {!canFree && status.data && (
            <button className="btn-ghost w-full" disabled={spinning || user.diamonds < status.data.extraSpinDiamonds} onClick={() => spin.mutate(true)}>
              Extra spin · 💎 {status.data.extraSpinDiamonds}
            </button>
          )}
          {result && <motion.p initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} role="status" className="text-center text-xl font-extrabold">🎉 {result}</motion.p>}
          {error && <p role="alert" className="rounded-2xl bg-red-500/20 p-3 text-sm text-red-600 dark:text-red-300">{error}</p>}
        </section>

        <div className="space-y-4">
          <section className="glass space-y-3 p-6">
            <h2 className="text-xl font-bold">🎁 Daily login</h2>
            <p className="text-sm opacity-70">Claim every day to build a 7-day streak. Day 7 includes diamonds.</p>
            <button className="btn w-full" disabled={daily.isPending} onClick={() => daily.mutate()}>Claim daily reward</button>
          </section>
          <section className="glass space-y-3 p-6">
            <h2 className="text-xl font-bold">🎯 Daily missions</h2>
            {missions.data?.map((m) => {
              const done = m.progress >= m.target;
              return (
                <motion.div key={m.id} layout className="space-y-1 rounded-2xl bg-black/10 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{m.title}</span>
                    <span className="text-xs">{[m.reward.coins && `🪙${m.reward.coins}`, m.reward.diamonds && `💎${m.reward.diamonds}`, m.reward.xp && `${m.reward.xp}xp`].filter(Boolean).join(' ')}</span>
                  </div>
                  <div className="bar-track !h-2"><motion.div className="bar-fill" initial={{ width: 0 }} animate={{ width: `${(m.progress / m.target) * 100}%` }} /></div>
                  <div className="flex items-center justify-between text-xs">
                    <span>{m.progress}/{m.target}</span>
                    <button className="btn !px-3 !py-1 text-xs" disabled={!done || m.claimed || claim.isPending} onClick={() => claim.mutate(m.id)}>{m.claimed ? 'Claimed ✓' : 'Claim'}</button>
                  </div>
                </motion.div>
              );
            })}
            <p className="text-xs opacity-70">Missions reset at 00:00 UTC.</p>
          </section>
        </div>
      </div>
    </>
  );
}

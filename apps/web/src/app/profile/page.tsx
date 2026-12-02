'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import type { PublicUser } from '@ludo/shared';
import { api } from '@/lib/api';
import { closeSocket } from '@/lib/socket';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { useSettings } from '@/store/settings';
import { TopBar } from '@/components/TopBar';
import { PageBanner } from '@/components/PageBanner';
import { LOCALES, useT } from '@/lib/i18n';
import { play } from '@/lib/sound';
import { SecurityPanel } from '@/components/SecurityPanel';
import { AccountDataPanel } from '@/components/AccountDataPanel';
import { AvatarEditor } from '@/components/AvatarEditor';

interface MatchRow { _id: string; mode: string; endedAt: string; players: { userId: string; name: string; rank: number }[] }

export default function Profile() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, token, setUser, logout } = useAuth();
  const settings = useSettings();
  const [name, setName] = useState(user?.name ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (user?.name) setName(user.name); }, [user?.name]);

  const matches = useQuery({ queryKey: ['matches'], queryFn: () => api<MatchRow[]>('/api/users/me/matches'), enabled: !!token });
  const save = useMutation({
    mutationFn: (body: { name?: string; avatar?: string }) => api<PublicUser>('/api/users/me', { method: 'PATCH', body }),
    onSuccess: (u) => { setUser(u); setMsg('Saved'); },
    onError: (e) => setMsg((e as Error).message),
  });
  const daily = useMutation({
    mutationFn: () => api<{ coins: number; diamonds: number; streak: number; user: PublicUser }>('/api/users/me/daily-reward', { method: 'POST', body: {} }),
    onSuccess: (r) => { play('reward'); setUser(r.user); setMsg(`+${r.coins} coins${r.diamonds ? ` +${r.diamonds} 💎` : ''} · day ${r.streak} streak`); void qc.invalidateQueries({ queryKey: ['matches'] }); },
    onError: (e) => setMsg((e as Error).message),
  });

  const hydrated = useAuth((st) => st.hydrated);
  if (!hydrated) return <Splash />;
  if (!token || !user) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;

  const winRate = user.stats.played ? Math.round((user.stats.won / user.stats.played) * 100) : 0;
  const xpInLevel = user.xp - 100 * (user.level - 1) ** 2;
  const xpNeeded = 100 * user.level ** 2 - 100 * (user.level - 1) ** 2;

  return (
    <>
      <TopBar />
      <PageBanner icon="👤" title={t('page.profile.title')} tone="violet" subtitle={t('page.profile.sub')} />
      <div className="grid gap-4 md:grid-cols-2">
        <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="glass space-y-4 p-6">
          <h2 className="text-2xl font-extrabold">{user.name}</h2>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[['Level', user.level], ['Matches', user.stats.played], ['Win rate', `${winRate}%`], ['Coins', user.coins], ['Diamonds', user.diamonds], ['Wins', user.stats.won]].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-black/10 p-2"><div className="text-xl font-black">{v}</div><div className="text-xs opacity-70">{k}</div></div>
            ))}
          </div>
          <div aria-label="XP progress" className="bar-track">
            <motion.div className="bar-fill" initial={{ width: 0 }} animate={{ width: `${Math.min(100, (xpInLevel / xpNeeded) * 100)}%` }} />
          </div>
          <div className="flex gap-2">
            <input className="input" value={name} minLength={2} maxLength={24} onChange={(e) => setName(e.target.value)} />
            <button className="btn" disabled={save.isPending || name === user.name || name.trim().length < 2} onClick={() => save.mutate({ name })}>Save</button>
          </div>
          <AvatarEditor user={user} />
          <button className="btn w-full" onClick={() => daily.mutate()} disabled={daily.isPending}>🎁 Claim daily reward</button>
          {msg && <p role="status" className="text-sm">{msg}</p>}
        </motion.section>

        <div className="space-y-4">
          <section className="glass space-y-3 p-6">
            <h2 className="text-lg font-bold">Settings</h2>
            <label className="flex items-center justify-between">Sound effects <input type="checkbox" checked={settings.sfx} onChange={(e) => settings.set({ sfx: e.target.checked })} /></label>
            <label className="flex items-center justify-between">Music <input type="checkbox" checked={settings.music} onChange={(e) => settings.set({ music: e.target.checked })} /></label>
            <label className="flex items-center justify-between gap-4">{t('settings.language')}
              <select className="input !w-auto !py-1" value={settings.language} onChange={(e) => settings.set({ language: e.target.value as typeof settings.language })}>
                {LOCALES.map((l) => <option key={l.id} value={l.id} lang={l.id}>{l.native}</option>)}
              </select>
            </label>
            <label className="flex items-center justify-between gap-4">{t('settings.animations')}
              <select className="input !w-auto !py-1" value={settings.motion} onChange={(e) => settings.set({ motion: e.target.value as typeof settings.motion })}>
                <option value="system">Follow my device</option><option value="reduce">Reduce</option><option value="full">Full</option>
              </select>
            </label>
            <label className="flex items-center justify-between">Vibration <input type="checkbox" checked={settings.vibration} onChange={(e) => settings.set({ vibration: e.target.checked })} /></label>
            <label className="flex items-center justify-between gap-4">Volume <input className="flex-1" type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => settings.set({ volume: Number(e.target.value) })} /></label>
            <button className="btn-ghost w-full" onClick={async () => { try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* token may already be invalid */ } closeSocket(); logout(); router.push('/'); }}>Log out</button>
          </section>
          <SecurityPanel />
          <AccountDataPanel />
          <section className="glass space-y-2 p-6">
            <h2 className="text-lg font-bold">Match history</h2>
            {matches.data?.length === 0 && <p className="opacity-70">No matches yet.</p>}
            {matches.data?.map((m) => {
              const mine = m.players.find((p) => p.userId === user.id);
              return <div key={m._id} className="flex justify-between rounded-xl bg-black/10 px-3 py-2 text-sm"><span>{new Date(m.endedAt).toLocaleString()} · {m.mode}</span><span className="flex items-center gap-3"><Link href={`/replays/${m._id}`} className="text-xs font-bold underline" aria-label={`Replay the game from ${new Date(m.endedAt).toLocaleDateString()}`}>▶ Replay</Link><b>{mine?.rank === 1 ? '🏆 Won' : `#${mine?.rank}`}</b></span></div>;
            })}
          </section>
        </div>
      </div>
    </>
  );
}

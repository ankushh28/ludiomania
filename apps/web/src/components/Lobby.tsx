'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { GameMode, PublicUser, XP_PER_LEVEL } from '@ludo/shared';
import { api, LeaderRow } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { getSocket, request } from '@/lib/socket';
import { play } from '@/lib/sound';
import { useT, type MessageKey } from '@/lib/i18n';
import { AnnouncementBanner } from '@/components/AnnouncementBanner';
import { Avatar } from '@/components/Avatar';
import { Dice } from '@/components/Dice';
import { TopBar } from '@/components/TopBar';

const COLORS = ['#ef4444', '#22c55e', '#facc15', '#3b82f6'];

/** Decorative spinning board: four coloured yards around a pulsing centre, with tokens bobbing on it. */
function BoardArt() {
  const yards = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
  return (
    <motion.svg viewBox="0 0 120 120" className="h-full w-full drop-shadow-2xl" aria-hidden="true" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 90, ease: 'linear' }}>
      <rect x="4" y="4" width="112" height="112" rx="14" fill="#fff7ed" stroke="#78350f" strokeWidth="4" />
      {yards.map(([cx, cy], i) => (
        <g key={i}>
          <rect x={8 + cx * 56} y={8 + cy * 56} width="48" height="48" rx="8" fill={COLORS[i]} />
          <rect x={14 + cx * 56} y={14 + cy * 56} width="36" height="36" rx="6" fill="#fff" opacity=".9" />
          {[0, 1, 2, 3].map((k) => (
            <motion.circle key={k} cx={25 + cx * 56 + (k % 2) * 14} r="5" fill={COLORS[i]} stroke="#0003" strokeWidth="1"
              initial={{ cy: 25 + cy * 56 + Math.floor(k / 2) * 14 }}
              animate={{ cy: [25 + cy * 56 + Math.floor(k / 2) * 14, 22 + cy * 56 + Math.floor(k / 2) * 14, 25 + cy * 56 + Math.floor(k / 2) * 14] }}
              transition={{ repeat: Infinity, duration: 2 + k * 0.3, delay: i * 0.25 }} />
          ))}
        </g>
      ))}
      <rect x="56" y="8" width="8" height="104" fill="#fff" opacity=".9" />
      <rect x="8" y="56" width="104" height="8" fill="#fff" opacity=".9" />
      <polygon points="48,48 72,48 60,60" fill={COLORS[0]} /><polygon points="72,48 72,72 60,60" fill={COLORS[2]} />
      <polygon points="72,72 48,72 60,60" fill={COLORS[3]} /><polygon points="48,72 48,48 60,60" fill={COLORS[1]} />
    </motion.svg>
  );
}

/** A die that tumbles by itself every few seconds, and again when you hover or tap it. */
function IdleDice({ size }: { size: number }) {
  const [face, setFace] = useState(6);
  const [rolling, setRolling] = useState(false);
  const roll = () => {
    if (rolling) return;
    setRolling(true);
    setTimeout(() => { setFace(1 + Math.floor(Math.random() * 6)); setRolling(false); }, 700);
  };
  useEffect(() => { const id = setInterval(roll, 4500); return () => clearInterval(id); });
  return (
    <motion.div whileHover={{ scale: 1.1, rotate: 8 }} animate={{ y: [0, -8, 0] }} transition={{ y: { repeat: Infinity, duration: 3 } }} onHoverStart={roll} onTap={() => { play('dice'); roll(); }}>
      <Dice value={face} rolling={rolling} canRoll={false} color="#ec4899" size={size} onRoll={() => undefined} />
    </motion.div>
  );
}

const TILES: { href: string; icon: string; title: MessageKey; sub: MessageKey; from: string; to: string }[] = [
  { href: '/tournaments', icon: '🏆', title: 'nav.tournaments', sub: 'lobby.tile.tournaments', from: '#f59e0b', to: '#ef4444' },
  { href: '/rewards', icon: '🎡', title: 'lobby.tile.rewardsTitle', sub: 'lobby.tile.rewards', from: '#10b981', to: '#06b6d4' },
  { href: '/store', icon: '🛍️', title: 'nav.store', sub: 'lobby.tile.store', from: '#3b82f6', to: '#6366f1' },
  { href: '/friends', icon: '👥', title: 'nav.friends', sub: 'lobby.tile.friends', from: '#ec4899', to: '#f43f5e' },
  { href: '/watch', icon: '👀', title: 'lobby.tile.watchTitle', sub: 'lobby.tile.watch', from: '#0ea5e9', to: '#6366f1' },
  { href: '/achievements', icon: '🏅', title: 'nav.achievements', sub: 'lobby.tile.achievements', from: '#eab308', to: '#84cc16' },
];

/** The signed-in home screen: player card, a big play stage, shortcut tiles and the top players. */
export function Lobby() {
  const router = useRouter();
  const t = useT();
  const user = useAuth((s) => s.user)!;
  const setUser = useAuth((s) => s.setUser);
  const [players, setPlayers] = useState(4);
  const [mode, setMode] = useState<GameMode>('classic');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const board = useQuery({ queryKey: ['leaderboard', 'top'], queryFn: () => api<LeaderRow[]>('/api/users/leaderboard?limit=5'), staleTime: 60_000 });
  const daily = useMutation({
    mutationFn: () => api<{ coins: number; diamonds: number; streak: number; user: PublicUser }>('/api/users/me/daily-reward', { method: 'POST', body: {} }),
    onSuccess: (r) => { play('reward'); setUser(r.user); setError(null); setNote(`Daily reward: +${r.coins} coins${r.diamonds ? ` and +${r.diamonds} diamonds` : ''} (day ${r.streak})`); },
    onError: (e) => { setNote(null); setError((e as Error).message); },
  });

  const run = async (fn: () => Promise<string | void>) => {
    const s = getSocket();
    if (!s) { setError('Connecting to the game server… try again in a moment.'); return; }
    setBusy(true);
    setError(null);
    play('click');
    try {
      const c = await fn();
      router.push(`/room/${c ?? code.trim().toUpperCase()}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const s = () => getSocket()!;
  const quick = () => run(async () => (await request<{ code: string }>((cb) => s().emit('room:quick', { maxPlayers: players, mode }, cb))).code);
  const vsComputer = () => run(async () => (await request<{ code: string }>((cb) => s().emit('room:practice', { maxPlayers: players, mode }, cb))).code);
  const privateRoom = () => run(async () => (await request<{ code: string }>((cb) => s().emit('room:create', { maxPlayers: players, mode, isPrivate: true }, cb))).code);
  const join = () => run(async () => { await request((cb) => s().emit('room:join', { code: code.trim() }, cb)); });
  const spectate = () => run(async () => { await request((cb) => s().emit('room:spectate', { code: code.trim() }, cb)); });

  const xpInLevel = user.xp % XP_PER_LEVEL;
  const winRate = user.stats.played ? Math.round((user.stats.won / user.stats.played) * 100) : 0;
  const ring = 2 * Math.PI * 44;
  const seg = (on: boolean) => `flex-1 rounded-xl py-2 text-sm font-extrabold transition ${on ? 'bg-white text-slate-900 shadow' : 'text-white/80 hover:bg-white/10'}`;

  return (
    <>
      <TopBar />
      <AnnouncementBanner />
      <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)_300px]">
        {/* ---- player card ---- */}
        <motion.aside initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} aria-label="Your profile" className="glass order-2 space-y-4 p-5 lg:order-1">
          <div className="flex items-center gap-4">
            <div className="relative h-24 w-24 shrink-0">
              <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
                <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(148,163,184,.3)" strokeWidth="7" />
                <motion.circle cx="50" cy="50" r="44" fill="none" stroke="url(#xp)" strokeWidth="7" strokeLinecap="round" strokeDasharray={ring}
                  initial={{ strokeDashoffset: ring }} animate={{ strokeDashoffset: ring * (1 - xpInLevel / XP_PER_LEVEL) }} transition={{ duration: 1, ease: 'easeOut' }} />
                <defs><linearGradient id="xp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6366f1" /><stop offset="1" stopColor="#ec4899" /></linearGradient></defs>
              </svg>
              <span className="absolute inset-[10px] block rounded-full text-3xl shadow-inner"><Avatar userId={user.id} avatar={user.avatar} name={user.name} fallback="initial" background="linear-gradient(135deg,#6366f1,#ec4899)" /></span>
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-black text-slate-900 shadow">Lv {user.level}</span>
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-extrabold">{user.name}</h2>
              <p className="text-xs font-semibold opacity-70">{t('lobby.xpToLevel', { xp: xpInLevel, max: XP_PER_LEVEL, level: user.level + 1 })}</p>
              <div className="mt-2 flex gap-2 text-sm font-bold">
                <span className="rounded-full bg-amber-400/90 px-2.5 py-0.5 text-slate-900">🪙 {user.coins}</span>
                <span className="rounded-full bg-sky-400/90 px-2.5 py-0.5 text-slate-900">💎 {user.diamonds}</span>
              </div>
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[[t('lobby.played'), user.stats.played], [t('lobby.won'), user.stats.won], [t('lobby.winRate'), `${winRate}%`]].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-black/10 py-2 dark:bg-white/10"><dd className="text-lg font-black">{v}</dd><dt className="text-[11px] font-semibold uppercase tracking-wide opacity-70">{k}</dt></div>
            ))}
          </dl>
          <motion.button whileTap={{ scale: 0.97 }} className="btn w-full" disabled={daily.isPending} onClick={() => daily.mutate()}>🎁 {t('lobby.claimDaily')}</motion.button>
          <div className="grid grid-cols-2 gap-2">
            <Link href="/profile" className="btn-ghost !px-3 !py-2 text-sm">👤 {t('lobby.profile')}</Link>
            <Link href="/leaderboard" className="btn-ghost !px-3 !py-2 text-sm">📊 {t('lobby.rankings')}</Link>
          </div>
        </motion.aside>

        {/* ---- play stage ---- */}
        <motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} aria-label="Play" className="order-1 lg:order-2">
          <div className="relative overflow-hidden rounded-[2rem] p-6 text-white shadow-2xl ring-1 ring-white/15 sm:p-8" style={{ background: 'radial-gradient(120% 90% at 20% 0%, #7b3b7f 0%, #3b1d55 50%, #1d0e2c 100%)' }}>
            <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-72 w-72 opacity-25 sm:h-96 sm:w-96"><BoardArt /></div>
            <div className="relative grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="space-y-4">
                <p className="text-sm font-bold uppercase tracking-widest text-pink-200">{t('lobby.welcomeBack')}</p>
                <h1 className="text-3xl font-black leading-tight sm:text-4xl">{t('lobby.readyToRoll', { name: user.name })}</h1>
                <div className="grid max-w-md grid-cols-2 gap-3">
                  <div>
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-white/60">{t('lobby.players')}</p>
                    <div className="flex gap-1 rounded-2xl bg-black/30 p-1">{[2, 3, 4].map((n) => <button key={n} type="button" className={seg(players === n)} onClick={() => { play('click'); setPlayers(n); }}>{n}</button>)}</div>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-white/60">{t('lobby.mode')}</p>
                    <div className="flex gap-1 rounded-2xl bg-black/30 p-1">
                      <button type="button" className={seg(mode === 'classic')} onClick={() => { play('click'); setMode('classic'); }}>{t('lobby.classic')}</button>
                      <button type="button" className={seg(mode === 'master')} onClick={() => { play('click'); setMode('master'); }} title="Cut a token before you can enter home">{t('lobby.master')}</button>
                    </div>
                  </div>
                </div>
              </div>
              <div className="hidden justify-self-center sm:block"><IdleDice size={96} /></div>
            </div>

            <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }} disabled={busy} onClick={quick}
              className="relative mt-6 flex w-full items-center justify-center gap-3 overflow-hidden rounded-2xl bg-gradient-to-r from-lime-400 to-emerald-500 py-5 text-2xl font-black uppercase tracking-wider text-slate-900 shadow-[0_8px_0_#047857,0_16px_40px_rgba(16,185,129,.45)] transition active:translate-y-1 active:shadow-[0_3px_0_#047857] disabled:opacity-60">
              <motion.span aria-hidden="true" className="absolute inset-y-0 -left-1/3 w-1/4 skew-x-[-20deg] bg-white/40" animate={{ left: ['-30%', '130%'] }} transition={{ repeat: Infinity, duration: 2.6, repeatDelay: 1.4 }} />
              <span aria-hidden="true">⚡</span> {busy ? t('lobby.findingTable') : t('lobby.playNow')}
            </motion.button>
            <p className="mt-2 text-center text-xs text-white/60">{t('lobby.botsFill')}</p>

            <div className="relative mt-5 grid gap-3 sm:grid-cols-2">
              <motion.button whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }} disabled={busy} onClick={vsComputer} className="rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 p-4 text-left shadow-lg disabled:opacity-60">
                <span className="text-2xl" aria-hidden="true">🤖</span><span className="block font-extrabold">{t('lobby.vsComputer')}</span><span className="text-xs text-white/75">{t('lobby.vsComputerSub')}</span>
              </motion.button>
              <motion.button whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }} disabled={busy} onClick={privateRoom} className="rounded-2xl bg-gradient-to-br from-fuchsia-500 to-rose-500 p-4 text-left shadow-lg disabled:opacity-60">
                <span className="text-2xl" aria-hidden="true">🔒</span><span className="block font-extrabold">{t('lobby.privateRoom')}</span><span className="text-xs text-white/75">{t('lobby.privateRoomSub')}</span>
              </motion.button>
            </div>

            <p className="relative mt-4 text-center text-sm"><Link href="/offline" className="font-semibold text-white/80 underline hover:text-white">{t('lobby.offline')}</Link></p>

            <div className="relative mt-4 flex gap-2">
              <input aria-label="Room code" className="input !bg-white/10 uppercase tracking-widest !text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-white/40" placeholder={t('lobby.roomCode')} maxLength={8} value={code} onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && code.trim().length >= 4) void join(); }} />
              <button type="button" className="btn !px-5" disabled={busy || code.trim().length < 4} onClick={join}>{t('lobby.join')}</button>
              <button type="button" className="btn-ghost !border-white/20 !bg-white/10 !px-4 !text-white" disabled={busy || code.trim().length < 4} onClick={spectate}>{t('lobby.watch')}</button>
            </div>
          </div>

          <AnimatePresence>
            {(error || note) && (
              <motion.p key={error ?? note} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role={error ? 'alert' : 'status'}
                className={`mt-3 rounded-2xl p-3 text-sm font-semibold ${error ? 'bg-red-500/20 text-red-600 dark:text-red-300' : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'}`}>{error ?? note}</motion.p>
            )}
          </AnimatePresence>
        </motion.section>

        {/* ---- top players ---- */}
        <motion.aside initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} aria-label="Top players" className="glass order-3 space-y-3 p-5">
          <h2 className="flex items-center justify-between text-lg font-extrabold">🏆 {t('lobby.topPlayers')} <Link href="/leaderboard" className="text-xs font-bold opacity-70 hover:opacity-100">{t('lobby.seeAll')}</Link></h2>
          {board.isLoading && <p className="text-sm opacity-60">Loading…</p>}
          {board.data?.length === 0 && <p className="text-sm opacity-70">{t('lobby.noRanked')}</p>}
          <ol className="space-y-2">
            {board.data?.map((r, i) => (
              <li key={r.id} className={`flex items-center gap-3 rounded-2xl bg-black/10 p-2 dark:bg-white/10 ${r.id === user.id ? 'ring-2 ring-indigo-400' : ''}`}>
                <span className="w-7 text-center text-lg font-black">{i < 3 ? ['🥇', '🥈', '🥉'][i] : r.rank}</span>
                <span className="block h-9 w-9 shrink-0 text-sm"><Avatar userId={r.id} avatar={r.avatar} name={r.name} fallback="initial" background={COLORS[i % 4]} /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{r.name}</span><span className="text-[11px] opacity-60">Lv {r.level}</span></span>
                <span className="text-sm font-black">{r.stats.won}<span className="ml-0.5 text-[10px] font-semibold opacity-60">wins</span></span>
              </li>
            ))}
          </ol>
        </motion.aside>
      </div>

      {/* ---- shortcut tiles ---- */}
      <nav aria-label="Explore" className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {TILES.map((tile, i) => (
          <motion.div key={tile.href} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.06 }} whileHover={{ y: -6, rotate: -1 }} whileTap={{ scale: 0.96 }}>
            <Link href={tile.href} onClick={() => play('click')} className="block h-full rounded-2xl p-4 text-white shadow-lg ring-1 ring-white/20" style={{ background: `linear-gradient(135deg, ${tile.from}, ${tile.to})` }}>
              <span className="text-3xl drop-shadow" aria-hidden="true">{tile.icon}</span>
              <span className="mt-2 block font-extrabold leading-tight">{t(tile.title)}</span>
              <span className="text-[11px] font-medium text-white/80">{t(tile.sub)}</span>
            </Link>
          </motion.div>
        ))}
      </nav>
    </>
  );
}

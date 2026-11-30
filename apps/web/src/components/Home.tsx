'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import type { GameMode } from '@ludo/shared';
import { useAuth } from '@/store/auth';
import { getSocket, request } from '@/lib/socket';
import { AuthCard } from '@/components/AuthCard';
import { Logo } from '@/components/Logo';
import { TopBar } from '@/components/TopBar';
import { play } from '@/lib/sound';

const item = { hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0 } };

/** The signed-in lobby, or (for visitors) the landing page with the sign-in card. `hero` and `sections` are server-rendered so search engines see them. */
export function Home({ hero, sections }: { hero: React.ReactNode; sections: React.ReactNode }) {
  const { token, user, hydrated } = useAuth();
  const router = useRouter();
  const [players, setPlayers] = useState(4);
  const [mode, setMode] = useState<GameMode>('classic');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Until the saved login is read (and for signed-out visitors) show the landing page; it is part of the server-rendered HTML.
  if (!hydrated || !token || !user) {
    return (
      <>
        <header className="mb-6 flex items-center justify-between gap-3">
          <Link href="/" aria-label="Ludomania home"><Logo height={40} /></Link>
          <nav aria-label="Site" className="flex items-center gap-4 text-sm font-semibold">
            <Link href="/about" className="hidden opacity-80 hover:opacity-100 sm:inline">About</Link>
            <Link href="/contact" className="hidden opacity-80 hover:opacity-100 sm:inline">Contact</Link>
            <a href="#play" className="btn !px-4 !py-2">Play now</a>
          </nav>
        </header>
        <section className="grid items-center gap-8 lg:grid-cols-2">
          {hero}
          <div id="play" className="scroll-mt-6">{hydrated ? <AuthCard /> : <div className="glass mx-auto h-[28rem] w-full max-w-md animate-pulse" aria-hidden />}</div>
        </section>
        {sections}
      </>
    );
  }

  const run = async (fn: () => Promise<string | void>) => {
    const s = getSocket();
    if (!s) return;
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
  const vsComputer = () => run(async () => {
    const { code: c } = await request<{ code: string }>((cb) => s().emit('room:create', { maxPlayers: players, mode, isPrivate: true }, cb));
    await request((cb) => s().emit('room:start', { fillWithBots: true }, cb));
    return c;
  });
  const privateRoom = () => run(async () => (await request<{ code: string }>((cb) => s().emit('room:create', { maxPlayers: players, mode, isPrivate: true }, cb))).code);
  const join = () => run(async () => { await request((cb) => s().emit('room:join', { code: code.trim() }, cb)); });
  const spectate = () => run(async () => { await request((cb) => s().emit('room:spectate', { code: code.trim() }, cb)); });

  const seg = (on: boolean) => `flex-1 rounded-xl py-2 font-bold transition ${on ? 'bg-white text-slate-900 shadow' : ''}`;

  return (
    <>
      <TopBar />
      <motion.div initial="hidden" animate="show" transition={{ staggerChildren: 0.08 }} className="grid gap-4 md:grid-cols-2">
        <motion.section variants={item} className="glass space-y-4 p-6 md:col-span-2">
          <h2 className="text-2xl font-extrabold">Welcome, {user.name}! <span className="text-base font-semibold opacity-70">Level {user.level} · {user.stats.won}/{user.stats.played} wins</span></h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-sm font-semibold opacity-70">Players</p>
              <div className="flex gap-1 rounded-2xl bg-black/10 p-1">{[2, 3, 4].map((n) => <button key={n} className={seg(players === n)} onClick={() => setPlayers(n)}>{n}</button>)}</div>
            </div>
            <div>
              <p className="mb-1 text-sm font-semibold opacity-70">Mode</p>
              <div className="flex gap-1 rounded-2xl bg-black/10 p-1">
                <button className={seg(mode === 'classic')} onClick={() => setMode('classic')}>Classic</button>
                <button className={seg(mode === 'master')} onClick={() => setMode('master')} title="Cut a token before you can enter home">Master</button>
              </div>
            </div>
          </div>
        </motion.section>
        <motion.button variants={item} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} disabled={busy} onClick={quick} className="btn !justify-start !p-6 text-left text-xl"><span className="flex flex-col"><span>⚡ Quick Match</span><span className="text-sm font-normal opacity-80">Online players, bots fill empty seats</span></span></motion.button>
        <motion.button variants={item} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} disabled={busy} onClick={vsComputer} className="btn !justify-start !p-6 text-left text-xl" style={{ background: 'linear-gradient(135deg,#10b981,#3b82f6)' }}><span className="flex flex-col"><span>🤖 Play vs Computer</span><span className="text-sm font-normal opacity-80">Start instantly against bots</span></span></motion.button>
        <motion.section variants={item} className="glass space-y-3 p-6">
          <h3 className="text-lg font-bold">Private room</h3>
          <button className="btn-ghost w-full" disabled={busy} onClick={privateRoom}>Create room & invite friends</button>
          <div className="flex gap-2">
            <input className="input uppercase" placeholder="Room code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
            <button className="btn-ghost" disabled={busy || code.trim().length < 4} onClick={join}>Join</button>
            <button className="btn-ghost" disabled={busy || code.trim().length < 4} onClick={spectate}>Watch</button>
          </div>
        </motion.section>
        <motion.section variants={item} className="glass space-y-3 p-6">
          <h3 className="text-lg font-bold">More</h3>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-ghost" onClick={() => router.push('/store')}>🛍️ Store & inventory</button>
            <button className="btn-ghost" onClick={() => router.push('/rewards')}>🎁 Spin & missions</button>
            <button className="btn-ghost" onClick={() => router.push('/achievements')}>🏅 Achievements</button>
            <button className="btn-ghost" onClick={() => router.push('/tournaments')}>🏆 Tournaments</button>
            <button className="btn-ghost" onClick={() => router.push('/season')}>🎟️ Season pass</button>
            <button className="btn-ghost" onClick={() => router.push('/friends')}>👥 Friends</button>
            <button className="btn-ghost" onClick={() => router.push('/leaderboard')}>🏆 Leaderboard</button>
            <button className="btn-ghost" onClick={() => router.push('/profile')}>👤 Profile & rewards</button>
          </div>
        </motion.section>
        {error && <p role="alert" className="md:col-span-2 rounded-2xl bg-red-500/20 p-3 text-red-600 dark:text-red-300">{error}</p>}
      </motion.div>
    </>
  );
}

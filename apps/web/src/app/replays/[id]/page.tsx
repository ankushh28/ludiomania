'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { COLORS, describeStep, replayFrames, seatColorsFor, type Color, type ReplayData } from '@ludo/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Board, COLOR_HEX } from '@/components/Board';
import { Dice } from '@/components/Dice';
import { PageBanner } from '@/components/PageBanner';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';

interface ReplayResponse { id: string; endedAt: string; players: { userId: string; name: string; color: Color; rank: number; isBot: boolean }[]; replay: ReplayData }

const SPEEDS = [0.5, 1, 2, 4] as const;
const BASE_MS = 900;

/** Watch a finished game again, move by move. The game is rebuilt with the real rules from the recorded dice and moves. */
export default function ReplayPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const hydrated = useAuth((s) => s.hydrated);
  const { data, isLoading, error } = useQuery({ queryKey: ['replay', id], queryFn: () => api<ReplayResponse>(`/api/users/me/matches/${id}/replay`), enabled: !!token, retry: false });

  const frames = useMemo(() => (data ? replayFrames(data.replay) : []), [data]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const last = frames.length - 1;

  useEffect(() => {
    if (!playing) return;
    if (index >= last) { setPlaying(false); return; }
    const timer = setTimeout(() => setIndex((i) => Math.min(i + 1, last)), BASE_MS / speed);
    return () => clearTimeout(timer);
  }, [playing, index, last, speed]);

  // Left and right arrows step through the game.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, last));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0));
      if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);

  if (!hydrated) return <Splash />;
  if (!token) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;

  const seatColors = data ? seatColorsFor(data.replay.players.length) : [];
  const nameOfColor = (c: Color) => data?.replay.players[seatColors.indexOf(c)]?.name ?? c;
  const frame = frames[index];
  const lastRoll = [...frames.slice(0, index + 1)].reverse().flatMap((f) => f.events).find((e) => e.type === 'rolled');
  const cutNow = frame?.events.find((e) => e.type === 'cut');
  const rankOf = (c: Color) => (frame ? frame.state.rankings.indexOf(c) + 1 : 0);
  const control = 'btn-ghost !px-3 !py-2 text-lg';

  return (
    <>
      <TopBar />
      <PageBanner icon="🎬" title="Replay" tone="violet" subtitle={data ? `${data.replay.mode === 'master' ? 'Master' : 'Classic'} game · ${new Date(data.endedAt).toLocaleString()}` : undefined} />
      {isLoading && <p className="glass p-6">Loading the replay…</p>}
      {error && (
        <div className="glass space-y-3 p-6" role="alert">
          <p>{(error as Error).message}. Only the players of a game can watch its replay, and games from before replays existed do not have one.</p>
          <Link href="/profile" className="btn">Back to my profile</Link>
        </div>
      )}
      {data && frame && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,560px)_1fr]">
          <div className="mx-auto w-full max-w-[560px]">
            <Board tokens={frame.state.tokens} movable={[]} cutFlash={cutNow && cutNow.type === 'cut' ? { color: cutNow.color, token: cutNow.token, key: index } : null} onPick={() => undefined} viewer={null} />
          </div>

          <div className="space-y-4">
            <section className="glass flex items-center gap-4 p-4" aria-label="Current step">
              {lastRoll && lastRoll.type === 'rolled' && <Dice value={lastRoll.value} rolling={false} canRoll={false} color={COLOR_HEX[lastRoll.color].base} size={72} onRoll={() => undefined} />}
              <p aria-live="polite" className="min-h-12 flex-1 text-lg font-bold">{index === 0 ? 'The game is about to start.' : describeStep(frame.events, nameOfColor)}</p>
            </section>

            <section className="glass space-y-3 p-4" aria-label="Controls">
              <input type="range" min={0} max={last} value={index} aria-label="Position in the game" className="w-full" onChange={(e) => { setPlaying(false); setIndex(Number(e.target.value)); }} />
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button className={control} aria-label="Back to the start" onClick={() => { setPlaying(false); setIndex(0); }}>⏮</button>
                <button className={control} aria-label="Previous step" onClick={() => { setPlaying(false); setIndex((i) => Math.max(i - 1, 0)); }}>⏪</button>
                <button className="btn !px-6 !py-2 text-lg" onClick={() => { if (index >= last) setIndex(0); setPlaying((p) => !p); }}>{playing ? '⏸ Pause' : index >= last ? '↺ Again' : '▶ Play'}</button>
                <button className={control} aria-label="Next step" onClick={() => { setPlaying(false); setIndex((i) => Math.min(i + 1, last)); }}>⏩</button>
                <button className={control} aria-label="Jump to the end" onClick={() => { setPlaying(false); setIndex(last); }}>⏭</button>
                <label className="ml-2 text-sm font-bold">Speed <select className="input !inline-block !w-auto !py-1" value={speed} onChange={(e) => setSpeed(Number(e.target.value) as (typeof SPEEDS)[number])}>{SPEEDS.map((s) => <option key={s} value={s}>{s}x</option>)}</select></label>
              </div>
              <p className="text-center text-xs opacity-70">Step {index} of {last}. Left and right arrows step, space plays or pauses.</p>
            </section>

            <section className="glass p-4" aria-label="Players">
              <ul className="grid gap-2 sm:grid-cols-2">
                {COLORS.filter((c) => seatColors.includes(c)).map((c) => (
                  <li key={c} className="flex items-center gap-3 rounded-2xl bg-black/10 p-2 dark:bg-white/10">
                    <span className="h-5 w-5 shrink-0 rounded-full" style={{ background: COLOR_HEX[c].base }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-bold">{nameOfColor(c)}</span>
                    <span className="text-sm font-black">{rankOf(c) ? `#${rankOf(c)}` : ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </>
  );
}

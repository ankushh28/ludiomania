'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Color, DEFAULT_EQUIPPED, GameMode, currentSeat, itemOf, legalMoves } from '@ludo/shared';
import { GameScreen } from '@/components/GameScreen';
import { lookOf, type TokenLook } from '@/components/Board';
import { LogoMark } from '@/components/Logo';
import { OFFLINE_USER_ID, OfflineMatch } from '@/lib/offlineMatch';
import { play, vibrate } from '@/lib/sound';
import { useAuth } from '@/store/auth';
import { receiveEvents, receiveRoom, receiveState, useGame } from '@/store/game';

const EMOJIS = ['😀', '😂', '😎', '😡', '👏', '🔥', '😭', '🎉'];

/**
 * Play against bots without a server: no account, no connection, nothing saved. The same board, dice, sounds and rules as an online
 * practice game. A small service worker (public/sw.js) keeps this page and the game's files so it also opens with no internet.
 */
export default function OfflinePage() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const hydrated = useAuth((s) => s.hydrated);
  const { room, state, shown, dice, lastRolls, rolling, liveMessage, cutFlash, celebrate, chat } = useGame();
  const [players, setPlayers] = useState<2 | 3 | 4>(4);
  const [mode, setMode] = useState<GameMode>('classic');
  const [started, setStarted] = useState(false);
  const match = useRef<OfflineMatch | null>(null);

  // Register the offline cache (production only: in development files change all the time).
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);

  const stop = () => { match.current?.stop(); match.current = null; };
  useEffect(() => () => { stop(); useGame.getState().reset(); }, []);

  const begin = () => {
    stop();
    const g = useGame.getState();
    g.reset();
    useGame.setState({ connected: true });
    match.current = new OfflineMatch({
      players, mode, name: user?.name ?? 'You', avatar: user?.avatar ?? 'avatar-1',
      sink: { room: receiveRoom, state: receiveState, events: receiveEvents },
    });
    match.current.start();
    setStarted(true);
  };
  const leave = () => { stop(); useGame.getState().reset(); setStarted(false); };

  const me = room?.members.find((m) => m.userId === OFFLINE_USER_ID);
  const turnSeat = state && state.phase !== 'finished' ? currentSeat(state) : null;
  const myTurn = turnSeat?.userId === OFFLINE_USER_ID;
  const equipped = user?.equipped ?? DEFAULT_EQUIPPED;
  const theme = itemOf(equipped.boardTheme, 'boardTheme')?.style;
  const diceSkin = itemOf(equipped.diceSkin, 'diceSkin')?.style;
  const looks = useMemo(() => {
    const out: Partial<Record<Color, TokenLook>> = {};
    room?.members.forEach((m) => { if (m.color) out[m.color] = lookOf(equipped.tokenSkin); });
    return out;
  }, [room?.members, equipped.tokenSkin]);
  const movable = useMemo(() => {
    if (!state || !myTurn || state.phase !== 'move' || rolling) return [];
    return legalMoves(state).map((token) => ({ color: turnSeat!.color, token }));
  }, [state, myTurn, rolling, turnSeat]);

  const lastTurn = useRef('');
  useEffect(() => {
    if (!myTurn || !state) return;
    const k = `${state.turn}:${state.version}`;
    if (lastTurn.current !== k && state.phase === 'roll') { play('turn'); vibrate(80); }
    lastTurn.current = k;
  }, [myTurn, state]);

  const iWon = state?.phase === 'finished' && !!me?.color && state.rankings[0] === me.color;
  useEffect(() => {
    if (!celebrate || !state) return;
    play(iWon ? 'win' : 'lose');
  }, [celebrate, iWon, state]);

  const roll = () => {
    useGame.setState((st) => (me?.color ? { rolling: true, dice: { color: me.color, value: st.dice?.color === me.color ? st.dice.value : 1, key: st.dice?.key ?? 0 } } : { rolling: true }));
    try { match.current?.roll(); } catch { useGame.setState({ rolling: false }); }
  };
  const move = (token: number) => { try { match.current?.move(token); } catch { /* an old click after the turn passed: ignore */ } };
  const send = (text: string, emoji: boolean) => useGame.setState((st) => ({
    chat: [...st.chat.slice(-99), { id: crypto.randomUUID(), userId: OFFLINE_USER_ID, name: user?.name ?? 'You', text, emoji, at: Date.now() }],
  }));

  if (!hydrated) return null;

  if (!started || !room || !state) {
    return (
      <div className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center gap-5">
        <Link href="/" aria-label="Ludomania home" className="mx-auto"><LogoMark size={64} /></Link>
        <div className="glass space-y-4 p-6">
          <h1 className="text-2xl font-black">Play offline</h1>
          <p className="text-sm opacity-80">A game against the computer that runs on your device. No account and no connection needed after your first visit. Nothing is saved: no coins, no XP.</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-wide opacity-70">Players</p>
              <div className="flex gap-1 rounded-2xl bg-black/20 p-1">{([2, 3, 4] as const).map((n) => <button key={n} type="button" className={players === n ? 'tab-on flex-1' : 'tab flex-1'} onClick={() => setPlayers(n)}>{n}</button>)}</div>
            </div>
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-wide opacity-70">Mode</p>
              <div className="flex gap-1 rounded-2xl bg-black/20 p-1">{(['classic', 'master'] as const).map((m) => <button key={m} type="button" className={`capitalize ${mode === m ? 'tab-on flex-1' : 'tab flex-1'}`} onClick={() => setMode(m)}>{m}</button>)}</div>
            </div>
          </div>
          <button className="btn w-full text-lg" onClick={begin}>Start game</button>
          <p className="text-center text-sm"><Link href="/" className="underline">Back to Ludomania</Link></p>
        </div>
      </div>
    );
  }

  return (
    <>
      <GameScreen
        room={room} state={state} me={me} userId={OFFLINE_USER_ID} shown={shown} dice={dice} lastRolls={lastRolls} rolling={rolling} liveMessage={liveMessage} cutFlash={cutFlash}
        movable={movable} secondsLeft={0} theme={theme} diceSkin={diceSkin} looks={looks} emojis={EMOJIS} chat={chat} typing={null} connected error={null}
        onRoll={roll} onPick={move} onLeave={() => { leave(); router.push('/'); }} onSend={send} onTyping={() => undefined} onReport={() => undefined}
      />
      <AnimatePresence>
        {state.phase === 'finished' && celebrate && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4">
            <motion.div initial={{ scale: 0.7, y: 40 }} animate={{ scale: 1, y: 0 }} className="glass w-full max-w-sm space-y-4 p-6 text-center" role="dialog" aria-label="Game over">
              <div className="text-6xl" aria-hidden="true">{iWon ? '🏆' : '🎲'}</div>
              <h2 className="text-3xl font-extrabold">{iWon ? 'You won!' : 'Game over'}</h2>
              <ol className="space-y-2">
                {state.rankings.map((c, i) => <li key={c} className="flex items-center gap-3 rounded-2xl bg-black/10 p-2 text-left dark:bg-white/10"><span className="text-xl font-black">{['🥇', '🥈', '🥉', '4️⃣'][i]}</span><span className="font-semibold">{room.members.find((m) => m.color === c)?.name}</span></li>)}
              </ol>
              <button className="btn w-full" onClick={begin}>Play again</button>
              <button className="btn-ghost w-full" onClick={() => { leave(); router.push('/'); }}>Back to lobby</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

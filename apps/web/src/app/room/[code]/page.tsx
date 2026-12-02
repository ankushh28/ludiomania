'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { CATALOG, Color, currentSeat, DEFAULT_EQUIPPED, itemOf, legalMoves } from '@ludo/shared';
import { useAuth } from '@/store/auth';
import { useGame } from '@/store/game';
import { getSocket, request } from '@/lib/socket';
import { COLOR_HEX, lookOf, TokenLook } from '@/components/Board';
import { Avatar } from '@/components/Avatar';
import { GameScreen } from '@/components/GameScreen';
import { TopBar } from '@/components/TopBar';
import { Splash } from '@/components/Splash';
import { InvitePanel } from '@/components/InvitePanel';
import { ReportModal, ReportTarget } from '@/components/ReportModal';
import { useSettings } from '@/store/settings';
import { play, vibrate } from '@/lib/sound';

const EMOJIS = ['😀', '😂', '😎', '😡', '👏', '🔥', '😭', '🎉'];

function useCountdown(deadline: number | null) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!deadline) { setLeft(0); return; }
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [deadline]);
  return left;
}

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const code = params.code.toUpperCase();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const token = useAuth((s) => s.token);
  const hydrated = useAuth((s) => s.hydrated);
  const { room, state, shown, dice, lastRolls, rolling, liveMessage, cutFlash, celebrate, chat, typing, connected } = useGame();
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const { muted, set: setSettings } = useSettings();
  const chatBox = useRef<HTMLDivElement>(null);
  const hadRoom = useRef(false);
  const joinedFor = useRef('');

  // Only treat the user as signed out once the saved login has been read.
  useEffect(() => { if (hydrated && !token) router.replace('/'); }, [hydrated, token, router]);

  // If the room disappears under us (closed, or we were moved to a tournament match), go back to the lobby instead of waiting forever.
  useEffect(() => {
    if (room) hadRoom.current = true;
    else if (hadRoom.current) router.replace('/');
  }, [room, router]);

  // Join (or resume) once connected. Server restores membership on reconnect, so a failed join for a room we already belong to is fine.
  useEffect(() => {
    const s = getSocket();
    if (!s || !connected || joinedFor.current === code) return;
    joinedFor.current = code;
    const current = useGame.getState().room;
    if (current?.code === code) return;
    request((cb) => s.emit('room:join', { code }, cb)).catch(() => request((cb) => s.emit('room:spectate', { code }, cb)).catch((e: Error) => setError(e.message)));
  }, [connected, code]);

  // Scroll only the chat box; scrollIntoView would also scroll the whole page down to it.
  useEffect(() => { const el = chatBox.current; if (el) el.scrollTop = el.scrollHeight; }, [chat.length]);

  const me = room?.members.find((m) => m.userId === user?.id);
  const isHost = room?.hostId === user?.id;
  const turnSeat = state && state.phase !== 'finished' ? currentSeat(state) : null;
  const myTurn = !!turnSeat && turnSeat.userId === user?.id;
  const secondsLeft = useCountdown(room?.turnDeadline ?? null);
  const equipped = user?.equipped ?? DEFAULT_EQUIPPED;
  const theme = itemOf(equipped.boardTheme, 'boardTheme')?.style;
  const diceSkin = itemOf(equipped.diceSkin, 'diceSkin')?.style;
  const looks = useMemo(() => {
    const out: Partial<Record<Color, TokenLook>> = {};
    room?.members.forEach((m) => { if (m.color) out[m.color] = lookOf(m.equipped?.tokenSkin); });
    return out;
  }, [room?.members]);
  const emojis = useMemo(() => [...EMOJIS, ...CATALOG.flatMap((i) => (i.type === 'emojiPack' && user?.inventory.includes(i.id) ? i.style.emojis : []))], [user?.inventory]);
  const animating = rolling;

  const movable = useMemo(() => {
    if (!state || !myTurn || state.phase !== 'move' || animating) return [];
    return legalMoves(state).map((token) => ({ color: turnSeat!.color, token }));
  }, [state, myTurn, animating, turnSeat]);

  // Auto-move when exactly one legal token exists would hide agency; instead just notify the user their turn began.
  const lastTurn = useRef<string>('');
  useEffect(() => {
    if (myTurn && state) {
      const k = `${state.turn}:${state.version}`;
      if (lastTurn.current !== k && state.phase === 'roll') { play('turn'); vibrate(80); }
      lastTurn.current = k;
    }
  }, [myTurn, state]);

  const iWon = !!(state?.phase === 'finished' && me?.color && state.rankings[0] === me.color);
  useEffect(() => {
    if (!celebrate || !state) return;
    if (iWon) {
      play('win');
      const end = Date.now() + 2500;
      const frame = () => {
        confetti({ particleCount: 6, angle: 60, spread: 70, origin: { x: 0 } });
        confetti({ particleCount: 6, angle: 120, spread: 70, origin: { x: 1 } });
        if (Date.now() < end) requestAnimationFrame(frame);
      };
      frame();
    } else if (me?.color) play('lose');
  }, [celebrate, iWon, state, me?.color]);

  const act = async (fn: (s: NonNullable<ReturnType<typeof getSocket>>) => Promise<unknown>) => {
    const s = getSocket();
    if (!s) return;
    setError(null);
    try { await fn(s); } catch (e) { setError((e as Error).message); }
  };
  // Start the dice tumbling at once; the server's answer (about one round trip later) lands the final face.
  const roll = async () => {
    const mine = me?.color;
    useGame.setState((st) => (mine ? { rolling: true, dice: { color: mine, value: st.dice?.color === mine ? st.dice.value : 1, key: st.dice?.key ?? 0 } } : { rolling: true }));
    try {
      await request((cb) => getSocket()!.emit('game:roll', cb));
      setError(null);
    } catch (e) {
      useGame.setState({ rolling: false });
      setError((e as Error).message);
    }
  };
  const move = (t: number) => act((s) => request((cb) => s.emit('game:move', { token: t }, cb)));
  const leave = async () => {
    await act((s) => request((cb) => s.emit('room:leave', cb)));
    useGame.getState().reset();
    router.push('/');
  };
  const send = (value: string, emoji = false) => {
    if (!value.trim()) return;
    void act((s) => request((cb) => s.emit('chat:send', { text: value, emoji }, cb)));
    if (!emoji) setText('');
  };

  if (!hydrated) return <Splash />;
  if (error && !room) {
    return <div className="glass mx-auto mt-20 max-w-md space-y-4 p-6 text-center"><p>{error}</p><button className="btn" onClick={() => router.push('/')}>Back to lobby</button></div>;
  }
  if (!room) return <div className="grid min-h-dvh place-items-center text-lg">Connecting to room {code}…</div>;

  const colorOf = (c: Color | null) => (c ? COLOR_HEX[c].base : '#94a3b8');

  const overlays = (
    <>
      <ReportModal target={reporting} onClose={() => setReporting(null)} />
      <AnimatePresence>
        {state?.phase === 'finished' && celebrate && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm">
            <motion.div initial={{ scale: 0.6, y: 40 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 16 }} className="glass w-full max-w-sm space-y-4 p-6 text-center">
              <div className="text-6xl">{iWon ? '🏆' : '🎲'}</div>
              <h2 className="text-3xl font-extrabold">{iWon ? 'You won!' : me ? 'Game over' : 'Match finished'}</h2>
              <ol className="space-y-2">
                {state.rankings.map((c, i) => {
                  const m = room.members.find((x) => x.color === c);
                  return (
                    <motion.li key={c} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 * i }} className="flex items-center gap-3 rounded-2xl p-2 text-left" style={{ background: `${COLOR_HEX[c].base}33` }}>
                      <span className="text-xl font-black">{['🥇', '🥈', '🥉', '4️⃣'][i]}</span>
                      <span className="font-semibold">{m?.name}</span>
                    </motion.li>
                  );
                })}
              </ol>
              <button className="btn w-full" onClick={leave}>Back to lobby</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );

  // Once the game has started the whole screen is the game table.
  if (state && room.status !== 'waiting') {
    return (
      <>
        <GameScreen
          room={room} state={state} me={me} userId={user?.id} shown={shown} dice={dice} lastRolls={lastRolls} rolling={rolling} liveMessage={liveMessage} cutFlash={cutFlash} movable={movable}
          secondsLeft={secondsLeft} theme={theme} diceSkin={diceSkin} looks={looks} emojis={emojis} chat={chat} typing={typing} connected={connected} error={error}
          onRoll={() => void roll()} onPick={(t) => void move(t)} onLeave={leave} onSend={(t, emoji) => send(t, emoji)}
          onTyping={() => getSocket()?.emit('chat:typing')} onReport={(m) => setReporting({ userId: m.userId, name: m.name, roomCode: room.code })}
        />
        {overlays}
      </>
    );
  }

  return (
    <>
      <TopBar />
      {!connected && <div role="status" className="mb-3 rounded-2xl bg-amber-400/90 p-3 text-center font-semibold text-slate-900">Connection lost – reconnecting. Your seat is held.</div>}
      <div className="flex flex-col gap-4 lg:flex-row landscape-row">
        <section className="w-full max-w-[min(92vw,78vh)] flex-1 self-center">
          <div className="glass grid aspect-square place-items-center p-6 text-center">
            <div className="space-y-4">
              <p className="text-sm opacity-70">Room code</p>
              <button className="text-5xl font-black tracking-widest" onClick={() => navigator.clipboard?.writeText(room.code)} title="Copy code">{room.code}</button>
              <p className="text-sm opacity-70">{room.members.length}/{room.maxPlayers} players · {room.mode}</p>
            </div>
          </div>
        </section>

        <aside className="w-full space-y-4 lg:w-80">
          <div className="glass space-y-2 p-4">
            {room.members.map((m) => (
              <div key={m.userId} className="flex items-center gap-3 rounded-2xl p-2">
                <span className="rounded-full p-[3px]" style={{ background: itemOf(m.equipped?.frame ?? 'frame-none', 'frame')?.style.ring }}>
                  <span className="block h-10 w-10 text-lg"><Avatar userId={m.userId} avatar={m.avatar} name={m.name} isBot={m.isBot} fallback="initial" background={colorOf(m.color)} /></span>
                </span>
                <span className="flex-1 truncate font-semibold">{m.name}{m.userId === user?.id ? ' (you)' : ''}{room.hostId === m.userId ? ' 👑' : ''}</span>
                {!m.connected && <span className="text-xs text-amber-500">offline</span>}
                {!m.isBot && m.userId !== user?.id && (
                  <>
                    <button aria-label={muted.includes(m.userId) ? `Unmute ${m.name}` : `Mute ${m.name}`} title={muted.includes(m.userId) ? 'Unmute chat' : 'Mute chat'} className="text-sm opacity-70 hover:opacity-100"
                      onClick={() => setSettings({ muted: muted.includes(m.userId) ? muted.filter((x) => x !== m.userId) : [...muted, m.userId] })}>{muted.includes(m.userId) ? '🔇' : '🔈'}</button>
                    <button aria-label={`Report ${m.name}`} title="Report player" className="text-sm opacity-70 hover:opacity-100" onClick={() => setReporting({ userId: m.userId, name: m.name, roomCode: room.code })}>🚩</button>
                  </>
                )}
              </div>
            ))}
            {room.spectators > 0 && <p className="text-xs opacity-70">👀 {room.spectators} watching</p>}
          </div>

          {room.status === 'waiting' && (
            <div className="glass space-y-2 p-4">
              {isHost ? (
                <>
                  <button className="btn w-full" disabled={room.members.length < 2} onClick={() => act((s) => request((cb) => s.emit('room:start', { fillWithBots: false }, cb)))}>Start game</button>
                  <button className="btn-ghost w-full" onClick={() => act((s) => request((cb) => s.emit('room:addBot', cb)))} disabled={room.members.length >= room.maxPlayers}>Add bot</button>
                  <button className="btn-ghost w-full" onClick={() => act((s) => request((cb) => s.emit('room:start', { fillWithBots: true }, cb)))}>Fill with bots & start</button>
                </>
              ) : <p className="text-center opacity-80">Waiting for the host to start…</p>}
              {room.members.length < room.maxPlayers && <InvitePanel memberIds={room.members.map((m) => m.userId)} />}
              <button className="btn-ghost w-full" onClick={leave}>Leave room</button>
            </div>
          )}

          <div className="glass flex h-64 flex-col p-3">
            <div ref={chatBox} className="flex-1 space-y-1 overflow-y-auto pr-1 text-sm" aria-live="polite">
              {chat.filter((m) => !muted.includes(m.userId)).map((m) => (
                <motion.p key={m.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className={m.emoji ? 'text-2xl' : ''}>
                  <b>{m.name}:</b> {m.text}
                </motion.p>
              ))}
              {typing && <p className="text-xs italic opacity-60">{typing} is typing…</p>}
            </div>
            <div className="mb-2 flex flex-wrap gap-1">{emojis.map((e) => <button key={e} aria-label={`Send ${e}`} className="rounded-lg px-1 text-xl transition hover:scale-125" onClick={() => send(e, true)}>{e}</button>)}</div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
              <input className="input !py-2" maxLength={200} placeholder="Say something…" value={text}
                onChange={(e) => { setText(e.target.value); getSocket()?.emit('chat:typing'); }} />
              <button className="btn !px-4 !py-2">Send</button>
            </form>
          </div>
          {error && <p role="alert" className="rounded-2xl bg-red-500/20 p-3 text-sm text-red-600 dark:text-red-300">{error}</p>}
        </aside>
      </div>
      {overlays}
    </>
  );
}

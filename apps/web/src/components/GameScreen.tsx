'use client';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BoardThemeStyle, ChatMessage, Color, Corner, currentSeat, GameState, itemOf, RoomMember, RoomView, screenCorner, viewTurns,
} from '@ludo/shared';
import { Board, COLOR_HEX, TokenLook } from '@/components/Board';
import { Dice } from '@/components/Dice';
import { useSettings } from '@/store/settings';
import { play } from '@/lib/sound';

type Skin = { face: string; pip: string; glow: string };
type ShownTokens = Partial<Record<Color, number[]>>;

export interface GameScreenProps {
  room: RoomView;
  state: GameState;
  me: RoomMember | undefined;
  userId: string | undefined;
  shown: ShownTokens;
  dice: { color: Color; value: number; key: number } | null;
  rolling: boolean;
  cutFlash: { color: Color; token: number; key: number } | null;
  movable: { color: Color; token: number }[];
  secondsLeft: number;
  theme?: BoardThemeStyle;
  diceSkin?: Skin;
  looks: Partial<Record<Color, TokenLook>>;
  emojis: string[];
  chat: ChatMessage[];
  typing: string | null;
  connected: boolean;
  error: string | null;
  onRoll: () => void;
  onPick: (token: number) => void;
  onLeave: () => void;
  onSend: (text: string, emoji: boolean) => void;
  onTyping: () => void;
  onReport: (m: RoomMember) => void;
}

/** Circular countdown drawn around an avatar; shifts green -> amber -> red as time runs out. */
function TimerRing({ seconds, total }: { seconds: number; total: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const frac = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
  const color = frac > 0.5 ? '#4ade80' : frac > 0.25 ? '#fbbf24' : '#f87171';
  return (
    <svg viewBox="0 0 60 60" className="pointer-events-none absolute -inset-1 h-[calc(100%+8px)] w-[calc(100%+8px)] -rotate-90" aria-hidden="true">
      <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="4" />
      <circle cx="30" cy="30" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: 'stroke-dashoffset .4s linear, stroke .4s' }} />
    </svg>
  );
}

function SeatBadge({ m, active, secondsLeft, total, rank, reaction, isMe, onClick, align }: {
  m: RoomMember; active: boolean; secondsLeft: number; total: number; rank: number; reaction?: string; isMe: boolean; onClick?: () => void; align: 'left' | 'right';
}) {
  const color = m.color ? COLOR_HEX[m.color].base : '#94a3b8';
  const frame = itemOf(m.equipped?.frame ?? 'frame-none', 'frame')?.style.ring;
  const body = (
    <>
      <span className="relative block h-14 w-14">
        {active && secondsLeft > 0 && <TimerRing seconds={secondsLeft} total={total} />}
        <span className="grid h-full w-full place-items-center rounded-full p-[3px]" style={{ background: frame ?? 'transparent' }}>
          <motion.span animate={{ scale: active ? [1, 1.06, 1] : 1 }} transition={{ repeat: active ? Infinity : 0, duration: 1.4 }}
            className="grid h-full w-full place-items-center rounded-full border-2 border-white/90 text-xl font-black text-white shadow-lg" style={{ background: color }}>
            {m.isBot ? '🤖' : m.name[0]?.toUpperCase()}
          </motion.span>
        </span>
        {rank > 0 && <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full bg-amber-400 text-xs font-black text-slate-900 shadow">{rank}</span>}
        {!m.connected && <span className="absolute -left-1 -top-1 rounded-full bg-amber-500 px-1 text-[9px] font-bold text-slate-900">off</span>}
        <AnimatePresence>
          {reaction && (
            <motion.span key={reaction} initial={{ opacity: 0, y: 6, scale: 0.4 }} animate={{ opacity: 1, y: -34, scale: 1.2 }} exit={{ opacity: 0, y: -50 }}
              className="pointer-events-none absolute left-1/2 top-0 z-20 -translate-x-1/2 text-3xl drop-shadow">{reaction}</motion.span>
          )}
        </AnimatePresence>
      </span>
      <span className={`max-w-[92px] truncate text-[11px] font-semibold text-white/90 ${align === 'right' ? 'text-right' : 'text-left'}`}>{isMe ? 'You' : m.name}</span>
    </>
  );
  const cls = `flex flex-col gap-1 ${align === 'right' ? 'items-end' : 'items-start'}`;
  return onClick
    ? <button type="button" aria-label={`${m.name} options`} onClick={onClick} className={cls}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** The die as shown next to an opponent while it is their turn. */
function OpponentDice({ value, rolling, color, skin }: { value: number; rolling: boolean; color: string; skin?: Skin }) {
  return (
    <div className="rounded-xl p-1 shadow-lg" style={{ background: color }}>
      <Dice value={value} rolling={rolling} canRoll={false} color={color} onRoll={() => undefined} size={40} flat skin={skin} />
    </div>
  );
}

export function GameScreen(p: GameScreenProps) {
  const { room, state, me, userId } = p;
  const settings = useSettings();
  const { muted } = settings;
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheet, setSheet] = useState<null | 'emoji' | 'chat'>(null);
  const [seen, setSeen] = useState(p.chat.length);
  const [text, setText] = useState('');
  const [actionFor, setActionFor] = useState<RoomMember | null>(null);
  const [reactions, setReactions] = useState<Record<string, string>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const lastChat = useRef(p.chat.length);

  const turns = viewTurns(me?.color);
  const turnSeat = state.phase !== 'finished' ? currentSeat(state) : null;
  const myTurn = !!turnSeat && turnSeat.userId === userId;
  const canRoll = myTurn && state.phase === 'roll' && !p.rolling;
  const mustPick = myTurn && state.phase === 'move' && !p.rolling;
  const visibleChat = p.chat.filter((m) => !muted.includes(m.userId));
  // Only other players' unmuted messages count as unread.
  const unread = sheet === 'chat' ? 0 : p.chat.slice(seen).filter((m) => m.userId !== userId && !muted.includes(m.userId)).length;

  // Show an incoming emoji as a floating reaction above its sender for a moment.
  useEffect(() => {
    const fresh = p.chat.slice(lastChat.current);
    lastChat.current = p.chat.length;
    for (const m of fresh) {
      if (!m.emoji || muted.includes(m.userId)) continue;
      setReactions((r) => ({ ...r, [m.userId]: m.text }));
      setTimeout(() => setReactions((r) => (r[m.userId] === m.text ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== m.userId)) : r)), 2600);
    }
  }, [p.chat, muted]);

  useEffect(() => { if (sheet === 'chat') setSeen(p.chat.length); }, [sheet, p.chat.length]);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [visibleChat.length, sheet]);

  const byCorner = (corner: Corner) => room.members.find((m) => m.color && screenCorner(m.color, turns) === corner);
  const rankOf = (c: Color | null) => (c ? state.rankings.indexOf(c) + 1 : 0);

  const badge = (m: RoomMember | undefined, align: 'left' | 'right') => {
    if (!m) return <div className="h-14 w-14" />;
    const active = turnSeat?.userId === m.userId;
    const isMe = m.userId === userId;
    const showDie = active && !isMe && p.dice?.color === m.color;
    const die = showDie ? <OpponentDice value={p.dice!.value} rolling={p.rolling} color={COLOR_HEX[m.color!].base} skin={p.diceSkin} /> : null;
    return (
      <div className={`flex items-center gap-2 ${align === 'right' ? 'flex-row-reverse' : ''}`}>
        <SeatBadge m={m} active={active} secondsLeft={p.secondsLeft} total={room.turnSeconds} rank={rankOf(m.color)} reaction={reactions[m.userId]} isMe={isMe}
          align={align} onClick={!m.isBot && !isMe ? () => setActionFor(m) : undefined} />
        {die}
      </div>
    );
  };

  const myColor = me?.color ? COLOR_HEX[me.color].base : '#ef4444';
  const bottomLeft = byCorner(3);
  const iAmBottomLeft = !!me && bottomLeft?.userId === me.userId;
  const hint = !turnSeat ? 'Game over'
    : !me ? `${turnSeat.name}'s turn`
      : canRoll ? 'Tap the dice!' : mustPick ? 'Pick a glowing token' : myTurn ? '…' : `${turnSeat.name} is playing`;

  const send = (value: string, emoji: boolean) => {
    if (!value.trim()) return;
    p.onSend(value, emoji);
    if (emoji) setSheet(null);
    else setText('');
  };

  return (
    <div className="fixed inset-0 z-20 overflow-y-auto" style={{ background: 'radial-gradient(120% 70% at 50% 0%, #7b3b7f 0%, #4a2358 45%, #25102f 100%)' }}>
      <div className="mx-auto grid min-h-full w-full max-w-[540px] grid-cols-2 content-center gap-x-2 gap-y-3 px-3 pb-4 pt-3 land:h-full land:max-w-none land:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] land:grid-rows-[auto_1fr_auto] land:gap-x-5 land:px-4 land:py-2">
        {!p.connected && <div role="status" className="fixed inset-x-3 top-2 z-40 mx-auto max-w-md rounded-xl bg-amber-400 px-3 py-2 text-center text-sm font-semibold text-slate-900">Reconnecting… your seat is held and a bot plays your turns meanwhile.</div>}

        {/* top row: menu + top-left seat, top-right seat */}
        <div className="relative col-start-1 row-start-1 flex items-start gap-3">
            <button type="button" aria-label="Menu" aria-expanded={menuOpen} onClick={() => { play('click'); setMenuOpen((o) => !o); }}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-black/30 text-xl text-white shadow">{menuOpen ? '✕' : '☰'}</button>
            {badge(byCorner(0), 'left')}
            <AnimatePresence>
              {menuOpen && (
                <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} role="menu"
                  className="absolute left-0 top-12 z-40 w-60 space-y-1 rounded-2xl bg-[#2b1538] p-2 text-sm font-semibold text-white shadow-2xl ring-1 ring-white/15">
                  <p className="px-3 py-1 text-xs uppercase tracking-wide text-white/60">Room {room.code} · {room.mode}{room.spectators > 0 ? ` · 👀 ${room.spectators}` : ''}</p>
                  <button role="menuitem" className="w-full rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => navigator.clipboard?.writeText(room.code)}>📋 Copy room code</button>
                  <button role="menuitem" className="w-full rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => settings.set({ sfx: !settings.sfx })}>{settings.sfx ? '🔊 Sound on' : '🔇 Sound off'}</button>
                  <button role="menuitem" className="w-full rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => settings.set({ music: !settings.music })}>{settings.music ? '🎵 Music on' : '🎶 Music off'}</button>
                  <button role="menuitem" className="w-full rounded-xl px-3 py-2 text-left text-red-300 hover:bg-white/10" onClick={() => { setMenuOpen(false); p.onLeave(); }}>
                    {me ? '🚪 Forfeit & leave' : '🚪 Stop watching'}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
        </div>
        <div className="col-start-2 row-start-1 justify-self-end land:col-start-3">{badge(byCorner(1), 'right')}</div>

        {/* board: sized so the controls below always stay on screen */}
        <div className="board-box col-span-2 row-start-2 land:col-span-1 land:col-start-2 land:row-span-3 land:row-start-1 land:self-center">
          <Board tokens={p.shown} movable={p.movable} cutFlash={p.cutFlash} theme={p.theme} looks={p.looks} viewer={me?.color ?? null} onPick={(t) => { play('click'); p.onPick(t); }} />
        </div>

        {/* bottom row: my seat with the dice, bottom-right seat */}
        <div className="col-start-1 row-start-3 flex items-end gap-3 land:self-end">
          <div className="flex items-end gap-3">
            {badge(bottomLeft, 'left')}
            {iAmBottomLeft && (
              <div className="relative">
                {canRoll && (
                  <>
                    <motion.span aria-hidden="true" animate={{ y: [0, 7, 0] }} transition={{ repeat: Infinity, duration: 0.9 }}
                      className="absolute -top-9 left-1/2 -translate-x-1/2 text-3xl leading-none text-lime-400 drop-shadow">▼</motion.span>
                    <span aria-hidden="true" className="absolute -left-2.5 top-1/2 h-0 w-0 -translate-y-1/2 border-y-[9px] border-r-[11px] border-y-transparent" style={{ borderRightColor: myColor }} />
                  </>
                )}
                <div className={`rounded-2xl p-1.5 shadow-xl transition ${canRoll ? 'opacity-100' : 'opacity-70'}`} style={{ background: myColor, boxShadow: canRoll ? `0 0 0 3px rgba(255,255,255,.55), 0 0 22px ${myColor}` : undefined }}>
                  <Dice value={myTurn ? (p.dice?.color === me?.color ? p.dice.value : state.dice) : p.dice?.color === me?.color ? p.dice.value : null} rolling={p.rolling} canRoll={canRoll} color={myColor} size={58} flat skin={p.diceSkin}
                    onRoll={() => { play('click'); p.onRoll(); }} />
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="col-start-2 row-start-3 justify-self-end land:col-start-3 land:self-end">{badge(byCorner(2), 'right')}</div>

        <div className="col-span-2 row-start-4 flex items-center justify-between gap-3 land:col-span-1 land:col-start-3 land:row-span-1 land:row-start-2 land:flex-col land:items-end land:justify-center land:gap-4">
          <div className="flex gap-2">
            <button type="button" onClick={() => { play('click'); setSheet('emoji'); }} className="rounded-full bg-white/15 px-4 py-2 text-xs font-extrabold tracking-wide text-white shadow">EMOJI</button>
            <button type="button" onClick={() => { play('click'); setSheet('chat'); }} className="relative rounded-full bg-white/15 px-4 py-2 text-xs font-extrabold tracking-wide text-white shadow">
              CHAT{unread > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px]">{unread}</span>}
            </button>
          </div>
          <p aria-live="polite" className="truncate text-right text-sm font-bold text-white/90">{hint}</p>
        </div>
        {p.error && <p role="alert" className="col-span-2 row-start-5 rounded-xl bg-red-500/30 px-3 py-2 text-center text-sm text-red-100 land:col-span-1 land:col-start-1 land:row-start-2 land:self-center">{p.error}</p>}
      </div>

      {/* emoji / chat sheet */}
      <AnimatePresence>
        {sheet && (
          <motion.div key="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-30 bg-black/50" onClick={() => setSheet(null)}>
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              role="dialog" aria-label={sheet === 'emoji' ? 'Emoji' : 'Chat'} onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-0 bottom-0 mx-auto max-h-[92dvh] w-full max-w-[540px] overflow-y-auto rounded-t-3xl bg-[#2b1538] p-4 text-white shadow-2xl">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex gap-2 text-xs font-extrabold">
                  {(['emoji', 'chat'] as const).map((t) => (
                    <button key={t} onClick={() => setSheet(t)} className={`rounded-full px-4 py-1.5 uppercase ${sheet === t ? 'bg-gradient-to-r from-indigo-500 to-pink-500' : 'bg-white/10'}`}>{t}</button>
                  ))}
                </div>
                <button aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full bg-white/10" onClick={() => setSheet(null)}>✕</button>
              </div>
              {sheet === 'emoji' ? (
                <div className="grid grid-cols-6 gap-2 pb-2">
                  {p.emojis.map((e) => <button key={e} aria-label={`Send ${e}`} onClick={() => send(e, true)} className="rounded-xl bg-white/10 py-2 text-3xl transition active:scale-90">{e}</button>)}
                </div>
              ) : (
                <>
                  <div ref={listRef} className="mb-3 h-52 space-y-1 land:h-28 overflow-y-auto pr-1 text-sm" aria-live="polite">
                    {visibleChat.length === 0 && <p className="pt-16 text-center text-white/50">No messages yet</p>}
                    {visibleChat.map((m) => (
                      <p key={m.id} className={m.emoji ? 'text-2xl' : ''}><b className="text-white/80">{m.name}:</b> {m.text}</p>
                    ))}
                    {p.typing && <p className="text-xs italic text-white/50">{p.typing} is typing…</p>}
                  </div>
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text, false); }}>
                    <input className="input !bg-white/10 !py-2 text-white placeholder:text-white/40" maxLength={200} placeholder="Say something…" value={text}
                      onChange={(e) => { setText(e.target.value); p.onTyping(); }} />
                    <button className="btn !px-4 !py-2">Send</button>
                  </form>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* other player's options */}
      <AnimatePresence>
        {actionFor && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-30 grid place-items-center bg-black/50 p-4" onClick={() => setActionFor(null)}>
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }} role="dialog" aria-label={`${actionFor.name} options`} onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs space-y-2 rounded-3xl bg-[#2b1538] p-4 text-center text-white shadow-2xl">
              <p className="text-lg font-extrabold">{actionFor.name}</p>
              <button className="btn-ghost w-full !bg-white/10 !text-white" onClick={() => { settings.set({ muted: muted.includes(actionFor.userId) ? muted.filter((x) => x !== actionFor.userId) : [...muted, actionFor.userId] }); setActionFor(null); }}>
                {muted.includes(actionFor.userId) ? '🔈 Unmute chat' : '🔇 Mute chat'}
              </button>
              <button className="btn-ghost w-full !bg-white/10 !text-white" onClick={() => { p.onReport(actionFor); setActionFor(null); }}>🚩 Report player</button>
              <button className="btn-ghost w-full !bg-transparent !text-white/70" onClick={() => setActionFor(null)}>Cancel</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

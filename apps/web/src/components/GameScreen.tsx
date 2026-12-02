'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BoardThemeStyle, ChatMessage, Color, Corner, currentSeat, FINISH, GameState, itemOf, RoomMember, RoomView, screenCorner, viewTurns,
} from '@ludo/shared';
import { Board, COLOR_HEX, TokenLook } from '@/components/Board';
import { Avatar } from '@/components/Avatar';
import { Dice } from '@/components/Dice';
import { useSettings } from '@/store/settings';
import { play } from '@/lib/sound';
import { Logo } from '@/components/Logo';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { useT } from '@/lib/i18n';

type Skin = { face: string; pip: string; glow: string };
type ShownTokens = Partial<Record<Color, number[]>>;

export interface GameScreenProps {
  room: RoomView;
  state: GameState;
  me: RoomMember | undefined;
  userId: string | undefined;
  shown: ShownTokens;
  dice: { color: Color; value: number; key: number } | null;
  /** Every player's latest roll: it stays next to their seat until they roll again, so you can always see what they got. */
  lastRolls: Partial<Record<Color, { value: number; key: number }>>;
  rolling: boolean;
  /** The latest event in words, announced to screen readers. */
  liveMessage: { text: string; n: number } | null;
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

/** True on a big, wide window: the game then uses the desktop layout (player list, big dice, chat panel). */
const DESKTOP_QUERY = '(min-width: 1100px) and (min-aspect-ratio: 5/4)';
function useDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(DESKTOP_QUERY); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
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
  const t = useT();
  const color = m.color ? COLOR_HEX[m.color].base : '#94a3b8';
  const frame = itemOf(m.equipped?.frame ?? 'frame-none', 'frame')?.style.ring;
  const body = (
    <>
      <span className="relative block h-14 w-14">
        {active && secondsLeft > 0 && <TimerRing seconds={secondsLeft} total={total} />}
        <span className="grid h-full w-full place-items-center rounded-full p-[3px]" style={{ background: frame ?? 'transparent' }}>
          <motion.span animate={{ scale: active ? [1, 1.06, 1] : 1 }} transition={{ repeat: active ? Infinity : 0, duration: 1.4 }}
            className="block h-full w-full rounded-full border-2 border-white/90 text-xl shadow-lg">
            <Avatar userId={m.userId} avatar={m.avatar} name={m.name} isBot={m.isBot} fallback="initial" background={color} />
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
      <span className={`max-w-[92px] truncate text-[11px] font-semibold text-white/90 ${align === 'right' ? 'text-right' : 'text-left'}`}>{isMe ? t('game.you') : m.name}</span>
    </>
  );
  const cls = `flex flex-col gap-1 ${align === 'right' ? 'items-end' : 'items-start'}`;
  return onClick
    ? <button type="button" aria-label={`${m.name} options`} onClick={onClick} className={cls}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** The die as shown next to an opponent while it is their turn. */
function OpponentDice({ value, rolling, active, color, skin, size = 40 }: { value: number; rolling: boolean; active: boolean; color: string; skin?: Skin; size?: number }) {
  return (
    <div className={`rounded-xl p-1 shadow-lg transition-opacity duration-300 ${active ? 'opacity-100' : 'opacity-60'}`} style={{ background: color, boxShadow: active ? `0 0 0 2px #fff8, 0 0 14px ${color}` : undefined }}>
      <Dice value={value} rolling={rolling} canRoll={false} color={color} onRoll={() => undefined} size={size} flat skin={skin} />
    </div>
  );
}

export function GameScreen(p: GameScreenProps) {
  const { room, state, me, userId } = p;
  const settings = useSettings();
  const { muted } = settings;
  const desktop = useDesktop();
  const t = useT();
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
  // Keyboard play: R (or Space/Enter when nothing else has focus) rolls, and 1 to 4 moves that token when it can move.
  const { onRoll, onPick, movable } = p;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const key = e.key.toLowerCase();
      const onBody = target === document.body;
      if (canRoll && (key === 'r' || (onBody && (key === ' ' || key === 'enter')))) {
        e.preventDefault();
        play('click');
        onRoll();
      } else if (mustPick && /^[1-4]$/.test(key) && movable.some((m) => m.token === Number(key) - 1)) {
        e.preventDefault();
        play('click');
        onPick(Number(key) - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canRoll, mustPick, movable, onRoll, onPick]);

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
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [visibleChat.length, sheet, desktop]);
  useEffect(() => { if (desktop) setSeen(p.chat.length); }, [desktop, p.chat.length]);

  const byCorner = (corner: Corner) => room.members.find((m) => m.color && screenCorner(m.color, turns) === corner);
  const rankOf = (c: Color | null) => (c ? state.rankings.indexOf(c) + 1 : 0);

  const badge = (m: RoomMember | undefined, align: 'left' | 'right') => {
    if (!m) return <div className="h-14 w-14" />;
    const active = turnSeat?.userId === m.userId;
    const isMe = m.userId === userId;
    const last = p.lastRolls[m.color!];
    const die = !isMe && last ? <OpponentDice value={last.value} rolling={p.rolling && p.dice?.color === m.color} active={active} color={COLOR_HEX[m.color!].base} skin={p.diceSkin} /> : null;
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
  const hint = !turnSeat ? t('game.over')
    : !me ? t('game.turnOf', { name: turnSeat.name })
      : canRoll ? t('game.tapDice') : mustPick ? t('game.pickToken') : myTurn ? '…' : t('game.isPlaying', { name: turnSeat.name });

  const send = (value: string, emoji: boolean) => {
    if (!value.trim()) return;
    p.onSend(value, emoji);
    if (emoji) setSheet(null);
    else setText('');
  };

  // ---- desktop table: players on the left, board in the middle, dice + chat on the right ----
  const iconBtn = 'grid h-9 w-9 place-items-center rounded-xl bg-white/10 text-base text-white transition hover:bg-white/20';
  const finishedOf = (c: Color) => (state.tokens[c] ?? []).filter((t) => t === FINISH).length;
  const dieColor = turnSeat?.color ? COLOR_HEX[turnSeat.color].base : myColor;
  const bigDie = me?.color ? me : undefined;
  const desktopTable = (
    <div className="relative mx-auto flex h-full w-full max-w-[1700px] flex-col px-6 pb-5 pt-3">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-0 opacity-40" style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, rgba(236,72,153,.18), transparent 40%), radial-gradient(circle at 85% 70%, rgba(99,102,241,.2), transparent 40%)' }} />
      {!p.connected && <div role="status" className="fixed inset-x-3 top-2 z-40 mx-auto max-w-md rounded-xl bg-amber-400 px-3 py-2 text-center text-sm font-semibold text-slate-900">{t('game.reconnecting')}</div>}

      <header className="relative z-10 flex h-12 shrink-0 items-center gap-3 text-white">
        <Logo height={30} />
        <span className="ml-3 rounded-full bg-white/10 px-3 py-1 text-xs font-bold tracking-wide">ROOM <span className="font-black tracking-widest">{room.code}</span> · {room.mode.toUpperCase()}{room.spectators > 0 ? ` · 👀 ${room.spectators}` : ''}</span>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold hover:bg-white/20" onClick={() => navigator.clipboard?.writeText(room.code)}>📋 {t('game.copyCode')}</button>
        <div className="ml-auto flex items-center gap-2">
          <LanguageSwitch className={iconBtn + ' !w-auto px-3 text-sm font-black'} />
          <button type="button" aria-label={settings.sfx ? 'Sound on' : 'Sound off'} title={settings.sfx ? 'Sound on' : 'Sound off'} className={iconBtn} onClick={() => settings.set({ sfx: !settings.sfx })}>{settings.sfx ? '🔊' : '🔇'}</button>
          <button type="button" aria-label={settings.memeSounds ? 'Meme sounds on' : 'Meme sounds off'} title={settings.memeSounds ? 'Meme sounds on' : 'Meme sounds off'} className={`${iconBtn} ${settings.memeSounds ? '' : 'opacity-50'}`} onClick={() => settings.set({ memeSounds: !settings.memeSounds })}>🤣</button>
          <button type="button" aria-label={settings.music ? 'Music on' : 'Music off'} title={settings.music ? 'Music on' : 'Music off'} className={`${iconBtn} ${settings.music ? '' : 'opacity-50'}`} onClick={() => settings.set({ music: !settings.music })}>🎵</button>
          <button type="button" className="ml-2 rounded-xl bg-red-500/25 px-4 py-2 text-sm font-bold text-red-100 transition hover:bg-red-500/40" onClick={p.onLeave}>{me ? t('game.forfeit') : t('game.stopWatching')}</button>
        </div>
      </header>

      <div className="relative z-10 mt-3 grid min-h-0 flex-1 grid-cols-[minmax(250px,300px)_minmax(0,1fr)_minmax(300px,360px)] gap-6">
        {/* players */}
        <aside aria-label="Players" className="flex min-h-0 flex-col gap-3 self-center">
          {room.members.filter((m) => m.color).map((m) => {
            const c = COLOR_HEX[m.color!].base;
            const active = turnSeat?.userId === m.userId;
            const isMe = m.userId === userId;
            const frame = itemOf(m.equipped?.frame ?? 'frame-none', 'frame')?.style.ring;
            const rank = rankOf(m.color);
            const done = finishedOf(m.color!);
            return (
              <div key={m.userId} className="relative flex items-center gap-3 rounded-2xl bg-white/[.07] p-3 text-white ring-1 ring-white/10 transition"
                style={active ? { boxShadow: `0 0 0 2px ${c}, 0 0 28px ${c}66`, background: `${c}22` } : undefined}>
                <span className="relative block h-14 w-14 shrink-0">
                  {active && p.secondsLeft > 0 && <TimerRing seconds={p.secondsLeft} total={room.turnSeconds} />}
                  <span className="grid h-full w-full place-items-center rounded-full p-[3px]" style={{ background: frame ?? 'transparent' }}>
                    <span className="block h-full w-full rounded-full border-2 border-white/90 text-xl shadow-lg"><Avatar userId={m.userId} avatar={m.avatar} name={m.name} isBot={m.isBot} fallback="initial" background={c} /></span>
                  </span>
                  {rank > 0 && <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full bg-amber-400 text-xs font-black text-slate-900 shadow">{rank}</span>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate font-bold">{isMe ? t('game.you') : m.name}</span>
                    {!m.connected && <span className="rounded bg-amber-500 px-1 text-[10px] font-bold text-slate-900">off</span>}
                  </span>
                  <span className="mt-1 flex items-center gap-1" aria-label={`${done} of 4 tokens home`}>
                    {[0, 1, 2, 3].map((i) => <span key={i} className="h-2 w-5 rounded-full" style={{ background: i < done ? c : 'rgba(255,255,255,.18)' }} />)}
                  </span>
                  <span className="mt-1 block text-[11px] font-semibold text-white/60">{active ? (isMe ? t('game.yourTurn') : t('game.playing')) : rank > 0 ? `#${rank}` : t('game.waiting')}</span>
                </span>
                {!isMe && p.lastRolls[m.color!] && (
                  <OpponentDice value={p.lastRolls[m.color!]!.value} rolling={p.rolling && p.dice?.color === m.color} active={active} color={c} skin={p.diceSkin} size={44} />
                )}
                <AnimatePresence>
                  {reactions[m.userId] && (
                    <motion.span key={reactions[m.userId]} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1.2 }} exit={{ opacity: 0 }} className="absolute -right-2 -top-3 text-3xl drop-shadow">{reactions[m.userId]}</motion.span>
                  )}
                </AnimatePresence>
                {!m.isBot && !isMe && (
                  <button type="button" aria-label={`${m.name} options`} title="Mute or report" onClick={() => setActionFor(m)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white">⋯</button>
                )}
              </div>
            );
          })}
        </aside>

        {/* board */}
        <main className="grid min-h-0 place-items-center">
          <div className="rounded-[2rem] bg-black/25 p-3 shadow-2xl ring-1 ring-white/10" style={{ width: 'min(calc(100dvh - 130px), 100%)', boxShadow: `0 20px 80px -20px ${dieColor}88` }}>
            <Board tokens={p.shown} movable={p.movable} cutFlash={p.cutFlash} theme={p.theme} looks={p.looks} viewer={me?.color ?? null} onPick={(t) => { play('click'); p.onPick(t); }} />
          </div>
        </main>

        {/* dice + chat */}
        <aside aria-label="Dice and chat" className="flex min-h-0 flex-col gap-4">
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-white/[.07] p-5 text-white ring-1 ring-white/10">
            {bigDie ? (
              <div className="relative">
                {canRoll && <motion.span aria-hidden="true" animate={{ y: [0, 6, 0] }} transition={{ repeat: Infinity, duration: 0.9 }} className="absolute -top-8 left-1/2 -translate-x-1/2 text-3xl leading-none text-lime-400 drop-shadow">▼</motion.span>}
                <div className={`rounded-3xl p-2 shadow-xl transition ${canRoll ? 'opacity-100' : 'opacity-75'}`} style={{ background: myColor, boxShadow: canRoll ? `0 0 0 3px rgba(255,255,255,.55), 0 0 30px ${myColor}` : undefined }}>
                  <Dice value={p.dice && p.dice.color === me?.color ? p.dice.value : myTurn ? state.dice : null} rolling={p.rolling && p.dice?.color === me?.color} canRoll={canRoll} color={myColor} size={96} flat skin={p.diceSkin}
                    onRoll={() => { play('click'); p.onRoll(); }} />
                </div>
              </div>
            ) : (
              <div className="rounded-3xl p-2 shadow-xl" style={{ background: dieColor }}>
                <Dice value={p.dice?.value ?? null} rolling={p.rolling} canRoll={false} color={dieColor} size={96} flat skin={p.diceSkin} onRoll={() => undefined} />
              </div>
            )}
            <p aria-live="polite" className="text-center text-lg font-extrabold">{hint}</p>
            <p className="text-center text-xs text-white/60">{t('game.keyboard')}</p>
            {p.error && <p role="alert" className="w-full rounded-xl bg-red-500/30 px-3 py-2 text-center text-sm text-red-100">{p.error}</p>}
          </div>

          <div className="flex min-h-0 flex-1 flex-col rounded-3xl bg-white/[.07] p-4 text-white ring-1 ring-white/10">
            <p className="mb-2 text-xs font-extrabold uppercase tracking-widest text-white/60">{t('game.chat')}</p>
            <div ref={listRef} className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 text-sm" aria-live="polite">
              {visibleChat.length === 0 && <p className="pt-6 text-center text-white/40">{t('game.noMessages')}</p>}
              {visibleChat.map((m) => <p key={m.id} className={m.emoji ? 'text-2xl' : ''}><b className="text-white/80">{m.name}:</b> {m.text}</p>)}
              {p.typing && <p className="text-xs italic text-white/50">{p.typing} is typing…</p>}
            </div>
            <div className="my-2 flex flex-wrap gap-1">
              {p.emojis.slice(0, 12).map((e) => <button key={e} type="button" aria-label={`Send ${e}`} onClick={() => send(e, true)} className="rounded-lg px-1.5 py-0.5 text-2xl transition hover:scale-125 active:scale-90">{e}</button>)}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text, false); }}>
              <input className="input !bg-white/10 !py-2 text-white placeholder:text-white/40" maxLength={200} placeholder={t('game.sayHi')} value={text}
                onChange={(e) => { setText(e.target.value); p.onTyping(); }} />
              <button className="btn !px-4 !py-2">{t('game.send')}</button>
            </form>
          </div>
        </aside>
      </div>
    </div>
  );

  // What a screen reader needs that the picture of the board does not give: events as they happen, and where everyone's tokens are.
  const live = (
    <>
      <div className="sr-only" role="status" aria-live="assertive" aria-atomic="true"><span key={p.liveMessage?.n}>{p.liveMessage?.text}</span></div>
      <ul className="sr-only" aria-label="Token positions">
        {state.seats.map((seat) => {
          const toks = state.tokens[seat.color] ?? [];
          const home = toks.filter((t) => t === FINISH).length;
          const yard = toks.filter((t) => t === -1).length;
          return <li key={seat.color}>{seat.userId === userId ? 'You' : seat.name}, {seat.color}: {home} home, {toks.length - home - yard} on the board, {yard} in the yard.</li>;
        })}
      </ul>
    </>
  );

  return (
    <div className="fixed inset-0 z-20 overflow-y-auto" style={{ background: 'radial-gradient(120% 70% at 50% 0%, #7b3b7f 0%, #4a2358 45%, #25102f 100%)' }}>
      {live}
      {desktop ? desktopTable : (
      <div className="mx-auto grid min-h-full w-full max-w-[540px] grid-cols-2 content-center gap-x-2 gap-y-3 px-3 pb-4 pt-3 land:h-full land:max-w-none land:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] land:grid-rows-[auto_1fr_auto] land:gap-x-5 land:px-4 land:py-2">
        {!p.connected && <div role="status" className="fixed inset-x-3 top-2 z-40 mx-auto max-w-md rounded-xl bg-amber-400 px-3 py-2 text-center text-sm font-semibold text-slate-900">{t('game.reconnecting')}</div>}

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
                  <button role="menuitem" className="w-full rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => settings.set({ memeSounds: !settings.memeSounds })}>{settings.memeSounds ? '🤣 Meme sounds on' : '😐 Meme sounds off'}</button>
                  <button role="menuitem" className="w-full rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => settings.set({ music: !settings.music })}>{settings.music ? '🎵 Music on' : '🎶 Music off'}</button>
                  <button role="menuitem" className="w-full rounded-xl px-3 py-2 text-left text-red-300 hover:bg-white/10" onClick={() => { setMenuOpen(false); p.onLeave(); }}>
                    🚪 {me ? t('game.forfeit') : t('game.stopWatching')}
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
                  <Dice value={myTurn ? (p.dice?.color === me?.color ? p.dice.value : state.dice) : p.dice?.color === me?.color ? p.dice.value : null} rolling={p.rolling && p.dice?.color === me?.color} canRoll={canRoll} color={myColor} size={58} flat skin={p.diceSkin}
                    onRoll={() => { play('click'); p.onRoll(); }} />
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="col-start-2 row-start-3 justify-self-end land:col-start-3 land:self-end">{badge(byCorner(2), 'right')}</div>

        <div className="col-span-2 row-start-4 flex items-center justify-between gap-3 land:col-span-1 land:col-start-3 land:row-span-1 land:row-start-2 land:flex-col land:items-end land:justify-center land:gap-4">
          <div className="flex gap-2">
            <button type="button" onClick={() => { play('click'); setSheet('emoji'); }} className="rounded-full bg-white/15 px-4 py-2 text-xs font-extrabold tracking-wide text-white shadow">{t('game.emoji').toUpperCase()}</button>
            <button type="button" onClick={() => { play('click'); setSheet('chat'); }} className="relative rounded-full bg-white/15 px-4 py-2 text-xs font-extrabold tracking-wide text-white shadow">
              CHAT{unread > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px]">{unread}</span>}
            </button>
          </div>
          <p aria-live="polite" className="truncate text-right text-sm font-bold text-white/90">{hint}</p>
        </div>
        {p.error && <p role="alert" className="col-span-2 row-start-5 rounded-xl bg-red-500/30 px-3 py-2 text-center text-sm text-red-100 land:col-span-1 land:col-start-1 land:row-start-2 land:self-center">{p.error}</p>}
      </div>
      )}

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
                    {visibleChat.length === 0 && <p className="pt-16 text-center text-white/50">{t('game.noMessages')}</p>}
                    {visibleChat.map((m) => (
                      <p key={m.id} className={m.emoji ? 'text-2xl' : ''}><b className="text-white/80">{m.name}:</b> {m.text}</p>
                    ))}
                    {p.typing && <p className="text-xs italic text-white/50">{p.typing} is typing…</p>}
                  </div>
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text, false); }}>
                    <input className="input !bg-white/10 !py-2 text-white placeholder:text-white/40" maxLength={200} placeholder={t('game.sayHi')} value={text}
                      onChange={(e) => { setText(e.target.value); p.onTyping(); }} />
                    <button className="btn !px-4 !py-2">{t('game.send')}</button>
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

import { create } from 'zustand';
import { describeStep } from '@ludo/shared';
import type { TournamentMatchCall, AchievementUnlock, PublicUser, ChatMessage, Color, GameEvent, GameState, InviteView, RoomView } from '@ludo/shared';
import type { LudoClient } from '@/lib/socket';
import { play, vibrate } from '@/lib/sound';
import { queryClient } from '@/lib/queryClient';
import { useSocial } from '@/store/social';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { isReducedMotion } from '@/lib/motion';

type Tokens = Partial<Record<Color, number[]>>;

interface GameStore {
  connected: boolean;
  latency: number | null;
  room: RoomView | null;
  state: GameState | null;
  /** Token positions currently drawn; trails `state` while events animate. */
  shown: Tokens;
  dice: { color: Color; value: number; key: number } | null;
  /** The latest roll of every player, kept on screen next to their seat until they roll again. */
  lastRolls: Partial<Record<Color, { value: number; key: number }>>;
  rolling: boolean;
  /** The latest thing that happened, in words, for screen readers (see the live region in the game screen). */
  liveMessage: { text: string; n: number } | null;
  cutFlash: { color: Color; token: number; key: number } | null;
  celebrate: boolean;
  chat: ChatMessage[];
  typing: string | null;
  reset: () => void;
}

const initial = {
  room: null, state: null, shown: {} as Tokens, dice: null, lastRolls: {}, rolling: false, liveMessage: null, cutFlash: null,
  celebrate: false, chat: [] as ChatMessage[], typing: null,
};

export const useGame = create<GameStore>()((set) => ({
  connected: false,
  latency: null,
  ...initial,
  reset: () => set({ ...initial }),
}));

/**
 * Animation pacing. When events pile up (a slow phone or a background tab) everything speeds up so the board never lags far behind the
 * game, and players who asked for reduced motion get short pauses.
 */
const sleep = (ms: number) => {
  const backlog = queue.length > 6 ? 0.25 : queue.length > 3 ? 0.5 : 1;
  return new Promise((r) => setTimeout(r, ms * backlog * (isReducedMotion() ? 0.3 : 1)));
};

let spoken = 0;
/** Posts a sentence for screen readers. */
const say = (text: string) => { if (text) useGame.setState({ liveMessage: { text, n: ++spoken } }); };
const nameOfColor = (c: Color) => {
  const m = useGame.getState().room?.members.find((x) => x.color === c);
  return m && m.userId === useAuth.getState().user?.id ? 'You' : m?.name ?? c;
};
let queue: GameEvent[] = [];
let running = false;
let diceKey = 0;

/** The colour the signed-in user plays, if any (used to pick "you got cut" vs "you cut" sounds). */
const myColor = (): Color | null => {
  const id = useAuth.getState().user?.id;
  return useGame.getState().room?.members.find((m) => m.userId === id)?.color ?? null;
};

const clone = (t: Tokens): Tokens => JSON.parse(JSON.stringify(t));

async function run() {
  if (running) return;
  running = true;
  while (queue.length) {
    if (queue.length > 30) { queue = []; break; } // far behind (e.g. throttled tab): skip ahead and snap to the real state
    const ev = queue.shift()!;
    const s = useGame.getState();
    say(describeStep([ev], nameOfColor));
    switch (ev.type) {
      case 'rolled':
        play('dice');
        vibrate(40);
        useGame.setState((st) => ({ rolling: true, dice: { color: ev.color, value: ev.value, key: ++diceKey }, lastRolls: { ...st.lastRolls, [ev.color]: { value: ev.value, key: diceKey } } }));
        await sleep(650);
        useGame.setState({ rolling: false });
        if (ev.value === 6) play('six');
        else if (ev.value === 1 && ev.color === myColor()) play('one');
        break;
      case 'moved': {
        const shown = clone(s.shown);
        const toks = shown[ev.color] ?? [-1, -1, -1, -1];
        if (ev.from === -1) {
          toks[ev.token] = 0;
          shown[ev.color] = toks;
          useGame.setState({ shown });
          play('enter');
          await sleep(200);
        } else {
          for (let p = ev.from + 1; p <= ev.to; p++) {
            const cur = clone(useGame.getState().shown);
            cur[ev.color]![ev.token] = p;
            useGame.setState({ shown: cur });
            play('step');
            await sleep(120);
          }
        }
        break;
      }
      case 'cut': {
        play(ev.color === myColor() ? 'gotCut' : 'cut');
        vibrate([60, 40, 60]);
        useGame.setState({ cutFlash: { color: ev.color, token: ev.token, key: ++diceKey } });
        await sleep(380);
        const shown = clone(useGame.getState().shown);
        shown[ev.color]![ev.token] = -1;
        // The flash is over: clear it, or the captured token would stay shrunk where it lands in its yard.
        useGame.setState({ shown, cutFlash: null });
        await sleep(180);
        break;
      }
      case 'finishedToken':
        play('home');
        await sleep(220);
        break;
      case 'skipped':
        if (ev.reason === 'three-sixes') play('threeSixes');
        else if (ev.color === myColor()) play('skip');
        await sleep(500);
        break;
      case 'gameOver':
        useGame.setState({ celebrate: true });
        break;
      default:
        break;
    }
  }
  running = false;
  const st = useGame.getState().state;
  if (st) useGame.setState({ shown: clone(st.tokens), ...(st.phase === 'finished' ? { celebrate: true } : {}) });
}

/**
 * The three things a game produces, whether it runs on the server (see bindSocket) or in the browser (see lib/offlineMatch.ts).
 * The game screen only ever looks at the store these fill.
 */
export const receiveRoom = (room: RoomView) => useGame.setState({ room });
export const receiveState = (state: GameState) => {
  useGame.setState({ state });
  if (!running && queue.length === 0) useGame.setState({ shown: clone(state.tokens), ...(state.phase === 'finished' ? { celebrate: true } : {}) });
};
export const receiveEvents = (events: GameEvent[]) => {
  // Nobody is watching a hidden tab: don't build a backlog of animations, the next state snapshot snaps the board.
  if (typeof document !== 'undefined' && document.hidden) { queue = []; return; }
  queue.push(...events);
  void run();
};

/** Wires socket events into the store. Returns an unsubscribe function. */
export function bindSocket(socket: LudoClient): () => void {
  const onConnect = () => useGame.setState({ connected: true });
  const onDisconnect = () => useGame.setState({ connected: false });
  const onRoom = receiveRoom;
  const onState = receiveState;
  const onEvents = receiveEvents;
  const onChat = (m: ChatMessage) => useGame.setState((s) => ({ chat: [...s.chat.slice(-99), m] }));
  let typingTimer: ReturnType<typeof setTimeout>;
  const onTyping = (p: { name: string }) => {
    useGame.setState({ typing: p.name });
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => useGame.setState({ typing: null }), 2000);
  };
  const onClosed = () => useGame.getState().reset();
  const onInvite = (i: InviteView) => { play('turn'); vibrate(100); useSocial.getState().addInvite(i); };
  const onUnlock = (a: AchievementUnlock) => {
    play('reward');
    vibrate([60, 40, 60]);
    useSocial.getState().addUnlock(a);
    void queryClient.invalidateQueries({ queryKey: ['achievements'] });
    // Rewards were credited server-side; refresh the balance shown in the top bar.
    api<PublicUser>('/api/users/me').then((u) => useAuth.getState().setUser(u)).catch(() => undefined);
  };
  const onMatch = (m: TournamentMatchCall) => { play('turn'); vibrate(150); useSocial.getState().addMatch(m); void queryClient.invalidateQueries({ queryKey: ['tournaments'] }); };
  const onTournament = () => void queryClient.invalidateQueries({ queryKey: ['tournaments'] });
  const onFriends = () => void queryClient.invalidateQueries({ queryKey: ['friends'] });

  socket.on('connect', onConnect);
  socket.on('disconnect', onDisconnect);
  socket.on('room:update', onRoom);
  socket.on('game:state', onState);
  socket.on('game:events', onEvents);
  socket.on('chat:message', onChat);
  socket.on('chat:typing', onTyping);
  socket.on('room:closed', onClosed);
  socket.on('invite:received', onInvite);
  socket.on('friends:changed', onFriends);
  socket.on('achievement:unlocked', onUnlock);
  socket.on('tournament:match', onMatch);
  socket.on('tournament:update', onTournament);
  socket.on('friends:presence', onFriends);
  if (socket.connected) onConnect();

  const ping = setInterval(() => {
    const t = performance.now();
    if (socket.connected) socket.emit('sync:ping', () => useGame.setState({ latency: Math.round(performance.now() - t) }));
  }, 5000);

  return () => {
    clearInterval(ping);
    socket.off('connect', onConnect);
    socket.off('disconnect', onDisconnect);
    socket.off('room:update', onRoom);
    socket.off('game:state', onState);
    socket.off('game:events', onEvents);
    socket.off('chat:message', onChat);
    socket.off('chat:typing', onTyping);
    socket.off('room:closed', onClosed);
    socket.off('invite:received', onInvite);
    socket.off('friends:changed', onFriends);
    socket.off('achievement:unlocked', onUnlock);
    socket.off('tournament:match', onMatch);
    socket.off('tournament:update', onTournament);
    socket.off('friends:presence', onFriends);
    queue = [];
  };
}

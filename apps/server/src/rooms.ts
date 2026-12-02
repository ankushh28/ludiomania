import { randomBytes, randomUUID } from 'node:crypto';
import xss from './lib/sanitize';
import {
  applyMove, applyRoll, chooseBotMove, ChatMessage, Color, createGame, currentSeat, dropPlayer, GameEvent,
  DEFAULT_EQUIPPED, Equipped, GameMode, GameStats, GameState, ReplayData, ReplayStep, RoomMember, RoomView, RuleError, skipTurn, stepOf,
} from '@ludo/shared';
import { secureRandom } from './lib/dice';

export interface Emitter {
  toRoom(code: string, event: string, payload?: unknown): void;
}

export interface FinishedGame {
  code: string;
  /** A pre-seated tournament match (as opposed to a normal room). */
  fixed: boolean;
  mode: GameMode;
  startedAt: number;
  moves: number;
  players: { userId: string; name: string; color: Color; isBot: boolean; rank: number; stats: GameStats }[];
  replay: ReplayData;
}

/** Everything needed to rebuild a game in progress on another process. Plain JSON. */
export interface RoomSnapshot {
  code: string;
  hostId: string;
  maxPlayers: number;
  mode: GameMode;
  isPrivate: boolean;
  quick: boolean;
  fixed: boolean;
  startedAt: number;
  moves: number;
  members: { userId: string; name: string; avatar: string; isBot: boolean; color: Color | null; equipped: Equipped }[];
  game: GameState;
  stats: [string, GameStats][];
  /** Absent in snapshots written before replays existed. */
  replay?: ReplayStep[];
}

export interface RoomServiceOptions {
  turnSeconds: number;
  graceSeconds: number;
  botDelayMs: number;
  quickFillMs: number;
  random?: () => number;
  onFinish?: (g: FinishedGame) => void | Promise<void>;
  /** A human joined (`active`) or left a room. Lets a cluster keep a shared user -> room index. */
  onMembership?: (userId: string, code: string, active: boolean) => void;
  /** Room lifecycle, for a cluster-wide room directory and quick-match lobby index. */
  /** A game in progress changed (snapshot) or ended (null): lets the caller persist it so a restart or crash does not lose it. */
  onPersist?: (code: string, snapshot: RoomSnapshot | null) => void;
  onRoom?: (code: string, event: 'open' | 'started' | 'closed', info: { quick: boolean; maxPlayers: number; mode: GameMode; isPrivate: boolean }) => void;
}

interface Member extends RoomMember {
  autopilot: boolean;
  missed: number;
}

interface Room {
  code: string;
  hostId: string;
  maxPlayers: number;
  mode: GameMode;
  isPrivate: boolean;
  quick: boolean;
  status: 'waiting' | 'playing' | 'finished';
  members: Member[];
  spectators: Set<string>;
  game: GameState | null;
  moves: number;
  startedAt: number;
  turnDeadline: number | null;
  turnTimer?: NodeJS.Timeout;
  botTimer?: NodeJS.Timeout;
  fillTimer?: NodeJS.Timeout;
  graceTimers: Map<string, NodeJS.Timeout>;
  chatAt: Map<string, number[]>;
  stats: Map<string, GameStats>;
  /** Every roll, move and departure so far, in order: enough to replay the finished game. */
  replay: ReplayStep[];
  /** Pre-seated room (tournament match): starts once every player has opened it, or after a ready window. */
  fixed: boolean;
  arrived: Set<string>;
}

export interface RoomUser { id: string; name: string; avatar: string; equipped?: Equipped }

export class RoomError extends Error {
  name = 'RoomError';
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomService {
  private rooms = new Map<string, Room>();
  private userRoom = new Map<string, string>();
  private draining = false;

  constructor(private emitter: Emitter, private opts: RoomServiceOptions) {}

  private rand = () => (this.opts.random ?? secureRandom)();

  private newCode(): string {
    for (;;) {
      const bytes = randomBytes(5);
      const code = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
      if (!this.rooms.has(code)) return code;
    }
  }

  private bind(userId: string, code: string) {
    this.userRoom.set(userId, code);
    this.opts.onMembership?.(userId, code, true);
  }

  private unbind(userId: string, code: string) {
    this.userRoom.delete(userId);
    this.opts.onMembership?.(userId, code, false);
  }

  private announce(r: Room, event: 'open' | 'started' | 'closed') {
    this.opts.onRoom?.(r.code, event, { quick: r.quick, maxPlayers: r.maxPlayers, mode: r.mode, isPrivate: r.isPrivate });
  }

  /** Codes of the rooms this node owns. */
  codes(): string[] {
    return [...this.rooms.keys()];
  }

  /** While draining (shutting down) no new rooms or games start, but games in progress carry on. */
  setDraining(on: boolean) { this.draining = on; }
  get isDraining() { return this.draining; }

  private refuseIfDraining() {
    if (this.draining) throw new RoomError('The server is restarting. Please try again in a moment.');
  }

  /** Opens a public matchmaking room that bots fill after a short wait. */
  createQuick(user: RoomUser, opts: { maxPlayers: number; mode: GameMode }): string {
    return this.create(user, { ...opts, isPrivate: false }, true);
  }

  unspectate(userId: string, code: string): void {
    const r = this.rooms.get(code.toUpperCase());
    if (r?.spectators.delete(userId)) this.broadcastRoom(r);
  }

  /**
   * Frees a player whose part in the previous game is over, so they can create or join another room: the whole game is
   * finished, or they already finished (took a rank) or were dropped while the others play on.
   */
  releaseFinished(userId: string) {
    const code = this.userRoom.get(userId);
    const r = code ? this.rooms.get(code) : undefined;
    if (!code || !r) return;
    const color = this.memberOf(r, userId)?.color;
    const g = r.game;
    const done = r.status === 'finished' || (r.status === 'playing' && !!g && !!color && (g.rankings.includes(color) || g.out.includes(color)));
    if (done) this.leave(userId);
  }

  roomOf(userId: string): string | undefined {
    return this.userRoom.get(userId);
  }

  view(code: string): RoomView {
    const r = this.mustGet(code);
    return {
      code: r.code,
      hostId: r.hostId,
      maxPlayers: r.maxPlayers,
      mode: r.mode,
      isPrivate: r.isPrivate,
      status: r.status,
      members: r.members.map(({ autopilot: _a, missed: _m, ...m }) => m),
      spectators: r.spectators.size,
      turnDeadline: r.turnDeadline,
      turnSeconds: this.opts.turnSeconds,
    };
  }

  gameOf(code: string): GameState | null {
    return this.mustGet(code).game;
  }

  private mustGet(code: string): Room {
    const r = this.rooms.get(code.toUpperCase());
    if (!r) throw new RoomError('Room not found');
    return r;
  }

  private broadcastRoom(r: Room) {
    this.emitter.toRoom(r.code, 'room:update', this.view(r.code));
  }

  private broadcastGame(r: Room, events: GameEvent[]) {
    if (events.length) this.emitter.toRoom(r.code, 'game:events', events);
    this.emitter.toRoom(r.code, 'game:state', r.game);
  }

  private memberOf(r: Room, userId: string): Member | undefined {
    return r.members.find((m) => m.userId === userId);
  }

  create(user: RoomUser, opts: { maxPlayers: number; mode: GameMode; isPrivate: boolean }, quick = false): string {
    this.refuseIfDraining();
    this.releaseFinished(user.id);
    if (this.userRoom.has(user.id)) throw new RoomError('Leave your current room first');
    if (![2, 3, 4].includes(opts.maxPlayers)) throw new RoomError('Rooms hold 2 to 4 players');
    const code = this.newCode();
    const room: Room = {
      code, hostId: user.id, maxPlayers: opts.maxPlayers, mode: opts.mode, isPrivate: opts.isPrivate, quick,
      status: 'waiting', members: [], spectators: new Set(), game: null, moves: 0, startedAt: 0,
      turnDeadline: null, graceTimers: new Map(), chatAt: new Map(), stats: new Map(), replay: [], fixed: false, arrived: new Set(),
    };
    this.rooms.set(code, room);
    this.announce(room, 'open');
    this.addMember(room, { ...user, isBot: false });
    if (quick) {
      room.fillTimer = setTimeout(() => this.fillAndStart(room), this.opts.quickFillMs);
    }
    return code;
  }

  private addMember(r: Room, u: RoomUser & { isBot: boolean }) {
    r.members.push({
      userId: u.id, name: xss(u.name), avatar: u.avatar, isBot: u.isBot, connected: true, color: null,
      equipped: u.equipped ?? { ...DEFAULT_EQUIPPED },
      autopilot: false, missed: 0,
    });
    if (!u.isBot) this.bind(u.id, r.code);
    this.broadcastRoom(r);
  }

  join(user: RoomUser, code: string): void {
    const r = this.mustGet(code);
    const existing = this.memberOf(r, user.id);
    if (existing) {
      this.reconnect(user.id);
      if (r.fixed && r.status === 'waiting') {
        r.arrived.add(user.id);
        if (r.members.every((m) => r.arrived.has(m.userId))) this.begin(r);
      }
      return;
    }
    this.releaseFinished(user.id);
    if (this.userRoom.has(user.id)) throw new RoomError('Leave your current room first');
    if (r.status !== 'waiting') throw new RoomError('Game already started');
    if (r.members.length >= r.maxPlayers) throw new RoomError('Room is full');
    this.addMember(r, { ...user, isBot: false });
    if (r.members.length === r.maxPlayers && r.quick) this.start(r.hostId, false);
  }

  spectate(userId: string, code: string): void {
    const r = this.mustGet(code);
    if (this.userRoom.has(userId) && this.userRoom.get(userId) !== r.code) throw new RoomError('Leave your current room first');
    if (!this.memberOf(r, userId)) r.spectators.add(userId);
    this.broadcastRoom(r);
  }

  /** Public matchmaking: join a waiting public quick room with space, else open one. */
  quick(user: RoomUser, opts: { maxPlayers: number; mode: GameMode }): string {
    this.releaseFinished(user.id);
    if (this.userRoom.has(user.id)) throw new RoomError('Leave your current room first');
    for (const r of this.rooms.values()) {
      if (r.quick && !r.isPrivate && r.status === 'waiting' && r.maxPlayers === opts.maxPlayers && r.mode === opts.mode && r.members.length < r.maxPlayers) {
        this.join(user, r.code);
        return r.code;
      }
    }
    return this.create(user, { ...opts, isPrivate: false }, true);
  }

  addBot(userId: string): void {
    const r = this.hostRoom(userId);
    if (r.status !== 'waiting') throw new RoomError('Game already started');
    if (r.members.length >= r.maxPlayers) throw new RoomError('Room is full');
    const n = r.members.filter((m) => m.isBot).length + 1;
    this.addMember(r, { id: `bot-${randomUUID()}`, name: `Bot ${n}`, avatar: `avatar-${1 + (n % 8)}`, isBot: true });
  }

  private hostRoom(userId: string): Room {
    const code = this.userRoom.get(userId);
    if (!code) throw new RoomError('You are not in a room');
    const r = this.mustGet(code);
    if (r.hostId !== userId) throw new RoomError('Only the host can do that');
    return r;
  }

  private fillAndStart(r: Room) {
    if (r.status !== 'waiting') return;
    while (r.members.length < r.maxPlayers) {
      const n = r.members.filter((m) => m.isBot).length + 1;
      this.addMember(r, { id: `bot-${randomUUID()}`, name: `Bot ${n}`, avatar: `avatar-${1 + (n % 8)}`, isBot: true });
    }
    this.start(r.hostId, false);
  }

  start(userId: string, fillWithBots: boolean): void {
    this.refuseIfDraining();
    const r = this.hostRoom(userId);
    if (r.status !== 'waiting') throw new RoomError('Game already started');
    if (fillWithBots) {
      clearTimeout(r.fillTimer);
      this.fillAndStart(r);
      return;
    }
    if (r.members.length < 2) throw new RoomError('At least 2 players are needed');
    this.begin(r);
  }

  /** Starts the game for the current members. */
  private begin(r: Room) {
    if (r.status !== 'waiting') return;
    clearTimeout(r.fillTimer);
    r.game = createGame(
      r.members.map((m) => ({ userId: m.userId, name: m.name, isBot: m.isBot })),
      r.mode,
    );
    r.members.forEach((m, i) => (m.color = r.game!.seats[i].color));
    r.status = 'playing';
    r.startedAt = Date.now();
    this.announce(r, 'started');
    this.broadcastRoom(r);
    this.broadcastGame(r, []);
    this.schedule(r);
    this.persist(r);
  }

  /**
   * Creates a private room with every player already seated (used for tournament matches).
   * The game starts when all players have opened the room, or after `readyMs`. Offline players
   * get the normal reconnect grace period and forfeit if they never show up.
   */
  createFixed(users: (RoomUser & { online: boolean })[], mode: GameMode, readyMs: number): string {
    this.refuseIfDraining();
    if (users.length < 2 || users.length > 4) throw new RoomError('Rooms hold 2 to 4 players');
    for (const u of users) if (this.userRoom.has(u.id)) throw new RoomError(`${u.name} is already in a room`);
    const code = this.newCode();
    const room: Room = {
      code, hostId: users[0].id, maxPlayers: users.length, mode, isPrivate: true, quick: false,
      status: 'waiting', members: [], spectators: new Set(), game: null, moves: 0, startedAt: 0,
      turnDeadline: null, graceTimers: new Map(), chatAt: new Map(), stats: new Map(), replay: [], fixed: true, arrived: new Set(),
    };
    this.rooms.set(code, room);
    this.announce(room, 'open');
    for (const u of users) this.addMember(room, { ...u, isBot: false });
    room.fillTimer = setTimeout(() => this.begin(room), readyMs);
    for (const u of users) if (!u.online) this.disconnect(u.id);
    return code;
  }

  /** Whether the user currently sits in a room whose game is in progress. */
  isPlaying(userId: string): boolean {
    const code = this.userRoom.get(userId);
    return !!code && this.rooms.get(code)?.status === 'playing';
  }

  roll(userId: string): void {
    const r = this.playingRoom(userId);
    this.assertTurn(r, userId);
    this.humanActed(r, userId);
    this.step(r, () => applyRoll(r.game!, this.rand));
  }

  move(userId: string, token: number): void {
    const r = this.playingRoom(userId);
    this.assertTurn(r, userId);
    this.humanActed(r, userId);
    this.step(r, () => applyMove(r.game!, token));
  }

  private humanActed(r: Room, userId: string) {
    const m = this.memberOf(r, userId)!;
    m.missed = 0;
    m.autopilot = false;
  }

  private playingRoom(userId: string): Room {
    const code = this.userRoom.get(userId);
    if (!code) throw new RoomError('You are not in a room');
    const r = this.mustGet(code);
    if (r.status !== 'playing' || !r.game) throw new RoomError('Game is not in progress');
    return r;
  }

  private assertTurn(r: Room, userId: string) {
    if (currentSeat(r.game!).userId !== userId) throw new RoomError('Not your turn');
  }

  private step(r: Room, fn: () => { state: GameState; events: GameEvent[] }) {
    try {
      const res = fn();
      r.game = res.state;
      if (res.events.some((e) => e.type === 'moved')) r.moves++;
      this.track(r, res.events);
      this.afterChange(r, res.events);
    } catch (e) {
      if (e instanceof RuleError) throw new RoomError(e.message);
      throw e;
    }
  }

  /** Accumulates per-player counters (cuts, tokens home, sixes) for achievements. */
  private track(r: Room, events: GameEvent[]) {
    const stat = (color: Color) => {
      const m = r.members.find((x) => x.color === color);
      if (!m) return null;
      let s = r.stats.get(m.userId);
      if (!s) r.stats.set(m.userId, (s = { cuts: 0, home: 0, sixes: 0, timesCut: 0 }));
      return s;
    };
    for (const e of events) {
      if (e.type === 'rolled' && e.value === 6) { const s = stat(e.color); if (s) s.sixes++; }
      else if (e.type === 'cut') { const v = stat(e.color); if (v) v.timesCut++; const a = stat(e.by); if (a) a.cuts++; }
      else if (e.type === 'finishedToken') { const s = stat(e.color); if (s) s.home++; }
    }
  }

  private afterChange(r: Room, events: GameEvent[]) {
    const step = stepOf(events);
    if (step) r.replay.push(step);
    this.broadcastGame(r, events);
    if (r.game!.phase === 'finished') {
      this.finish(r);
      return;
    }
    this.schedule(r);
    this.persist(r);
  }

  /** Hands the caller a fresh snapshot of a game in progress (and forgets finished ones). */
  private persist(r: Room) {
    if (!this.opts.onPersist) return;
    this.opts.onPersist(r.code, r.status === 'playing' && r.game ? this.snapshot(r) : null);
  }

  private snapshot(r: Room): RoomSnapshot {
    return {
      code: r.code, hostId: r.hostId, maxPlayers: r.maxPlayers, mode: r.mode, isPrivate: r.isPrivate, quick: r.quick, fixed: r.fixed,
      startedAt: r.startedAt, moves: r.moves, game: structuredClone(r.game!), stats: [...r.stats.entries()].map(([k, v]) => [k, { ...v }]), replay: [...r.replay],
      members: r.members.map((m) => ({ userId: m.userId, name: m.name, avatar: m.avatar, isBot: m.isBot, color: m.color, equipped: { ...m.equipped } })),
    };
  }

  /**
   * Rebuilds a game from a snapshot (after a restart, or when adopting a crashed node's game). Nobody is connected yet, so
   * bots and autopilot keep the game moving; humans get the normal grace period to reconnect before they are dropped.
   */
  restore(snap: RoomSnapshot): string | null {
    if (this.rooms.has(snap.code) || snap.game.phase === 'finished') return null;
    const room: Room = {
      code: snap.code, hostId: snap.hostId, maxPlayers: snap.maxPlayers, mode: snap.mode, isPrivate: snap.isPrivate, quick: snap.quick,
      status: 'playing', spectators: new Set(), game: snap.game, moves: snap.moves, startedAt: snap.startedAt, turnDeadline: null,
      graceTimers: new Map(), chatAt: new Map(), stats: new Map(snap.stats), replay: snap.replay ?? [], fixed: snap.fixed, arrived: new Set(),
      members: snap.members.map((m) => ({ ...m, equipped: m.equipped ?? { ...DEFAULT_EQUIPPED }, connected: false, autopilot: false, missed: 0 })),
    };
    this.rooms.set(room.code, room);
    this.announce(room, 'open');
    this.announce(room, 'started');
    for (const m of room.members) {
      if (m.isBot) continue;
      this.bind(m.userId, room.code);
      room.graceTimers.set(m.userId, setTimeout(() => this.leave(m.userId), this.opts.graceSeconds * 1000));
    }
    this.schedule(room);
    return room.code;
  }

  /**
   * Drops a room from this node without telling anyone: used when another node has adopted the game (it owns the
   * snapshot now), so this copy is stale. Timers are cleared and nothing is persisted or announced.
   */
  forget(code: string): void {
    const r = this.rooms.get(code);
    if (!r) return;
    clearTimeout(r.turnTimer);
    clearTimeout(r.botTimer);
    clearTimeout(r.fillTimer);
    r.graceTimers.forEach((t) => clearTimeout(t));
    for (const m of r.members) if (this.userRoom.get(m.userId) === code) this.userRoom.delete(m.userId);
    this.rooms.delete(code);
  }

  /** Codes of rooms whose game is in progress on this node. */
  playingCodes(): string[] {
    return [...this.rooms.values()].filter((r) => r.status === 'playing').map((r) => r.code);
  }

  private finish(r: Room) {
    this.opts.onPersist?.(r.code, null);
    clearTimeout(r.turnTimer);
    clearTimeout(r.botTimer);
    r.status = 'finished';
    r.turnDeadline = null;
    this.broadcastRoom(r);
    const g = r.game!;
    const players = r.members.map((m) => ({
      userId: m.userId, name: m.name, color: m.color!, isBot: m.isBot, rank: g.rankings.indexOf(m.color!) + 1,
      stats: r.stats.get(m.userId) ?? { cuts: 0, home: 0, sixes: 0, timesCut: 0 },
    }));
    const replay: ReplayData = { mode: r.mode, players: g.seats.map(({ userId, name, isBot }) => ({ userId, name, isBot })), steps: r.replay };
    void Promise.resolve(this.opts.onFinish?.({ code: r.code, fixed: r.fixed, mode: r.mode, startedAt: r.startedAt, moves: r.moves, players, replay })).catch(() => undefined);
  }

  /** Drives bots, autopilot (disconnected / AFK) players and the human turn timer. */
  private schedule(r: Room) {
    clearTimeout(r.turnTimer);
    clearTimeout(r.botTimer);
    if (r.status !== 'playing' || !r.game) return;
    const seat = currentSeat(r.game);
    const m = this.memberOf(r, seat.userId)!;
    if (m.isBot || m.autopilot || !m.connected) {
      r.turnDeadline = null;
      r.botTimer = setTimeout(() => this.autoplay(r), this.opts.botDelayMs);
      return;
    }
    r.turnDeadline = Date.now() + this.opts.turnSeconds * 1000;
    r.turnTimer = setTimeout(() => this.onTurnTimeout(r), this.opts.turnSeconds * 1000);
    this.broadcastRoom(r);
  }

  private onTurnTimeout(r: Room) {
    if (r.status !== 'playing' || !r.game) return;
    const m = this.memberOf(r, currentSeat(r.game).userId)!;
    m.missed++;
    if (m.missed >= 3) m.autopilot = true;
    this.autoplay(r);
  }

  private autoplay(r: Room) {
    if (r.status !== 'playing' || !r.game) return;
    const g = r.game;
    if (g.phase === 'roll') this.step(r, () => applyRoll(g, this.rand));
    else if (g.phase === 'move') this.step(r, () => applyMove(g, chooseBotMove(g)));
    else this.step(r, () => skipTurn(g));
  }

  leave(userId: string): void {
    const code = this.userRoom.get(userId);
    if (!code) {
      for (const r of this.rooms.values()) if (r.spectators.delete(userId)) this.broadcastRoom(r);
      return;
    }
    const r = this.mustGet(code);
    this.unbind(userId, code);
    clearTimeout(r.graceTimers.get(userId));
    r.graceTimers.delete(userId);
    const m = this.memberOf(r, userId);
    if (!m) return;
    if (r.status === 'playing' && r.game && m.color) {
      const res = dropPlayer(r.game, m.color);
      r.game = res.state;
      m.connected = false;
      m.autopilot = true;
      this.afterChange(r, res.events);
    } else if (r.status === 'waiting') {
      r.members = r.members.filter((x) => x.userId !== userId);
    }
    this.afterLeave(r, userId);
  }

  private afterLeave(r: Room, leaver: string) {
    const humans = r.members.filter((m) => !m.isBot && this.userRoom.get(m.userId) === r.code);
    if (humans.length === 0) {
      this.destroy(r);
      return;
    }
    if (r.hostId === leaver) r.hostId = humans[0].userId;
    this.broadcastRoom(r);
    this.persist(r);
  }

  /** `keepSnapshot` is for a process shutting down: the game must survive it, so its snapshot is not deleted. */
  private destroy(r: Room, keepSnapshot = false) {
    if (!keepSnapshot) this.opts.onPersist?.(r.code, null);
    clearTimeout(r.turnTimer);
    clearTimeout(r.botTimer);
    clearTimeout(r.fillTimer);
    r.graceTimers.forEach((t) => clearTimeout(t));
    for (const m of r.members) if (this.userRoom.get(m.userId) === r.code) this.unbind(m.userId, r.code);
    this.rooms.delete(r.code);
    this.announce(r, 'closed');
    this.emitter.toRoom(r.code, 'room:closed');
  }

  disconnect(userId: string): void {
    const code = this.userRoom.get(userId);
    if (!code) {
      for (const r of this.rooms.values()) r.spectators.delete(userId);
      return;
    }
    const r = this.mustGet(code);
    const m = this.memberOf(r, userId);
    if (!m) return;
    m.connected = false;
    this.broadcastRoom(r);
    if (r.status === 'playing') this.schedule(r);
    r.graceTimers.set(userId, setTimeout(() => this.leave(userId), this.opts.graceSeconds * 1000));
  }

  /** Returns the room code the user was restored to, if any. */
  reconnect(userId: string): string | undefined {
    const code = this.userRoom.get(userId);
    if (!code) return undefined;
    const r = this.rooms.get(code);
    const m = r && this.memberOf(r, userId);
    if (!r || !m) return undefined;
    clearTimeout(r.graceTimers.get(userId));
    r.graceTimers.delete(userId);
    m.connected = true;
    m.autopilot = false;
    m.missed = 0;
    this.broadcastRoom(r);
    if (r.status === 'playing') this.schedule(r);
    return code;
  }

  chat(user: { id: string; name: string }, text: string, emoji: boolean): ChatMessage {
    const code = this.userRoom.get(user.id) ?? [...this.rooms.values()].find((r) => r.spectators.has(user.id))?.code;
    if (!code) throw new RoomError('You are not in a room');
    const r = this.mustGet(code);
    const now = Date.now();
    const recent = (r.chatAt.get(user.id) ?? []).filter((t) => now - t < 10_000);
    if (recent.length >= 8) throw new RoomError('You are sending messages too fast');
    r.chatAt.set(user.id, [...recent, now]);
    const clean = xss(text.trim()).slice(0, 200);
    if (!clean) throw new RoomError('Message is empty');
    const msg: ChatMessage = { id: randomUUID(), userId: user.id, name: user.name, text: clean, emoji, at: now };
    this.emitter.toRoom(r.code, 'chat:message', msg);
    return msg;
  }

  /** Counts for metrics: rooms owned by this node and how many are mid-game. */
  stats() {
    let playing = 0;
    for (const r of this.rooms.values()) if (r.status === 'playing') playing++;
    return { rooms: this.rooms.size, playing };
  }

  shutdown() {
    for (const r of [...this.rooms.values()]) this.destroy(r, true);
  }
}

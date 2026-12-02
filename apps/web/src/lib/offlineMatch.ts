import {
  applyMove, applyRoll, chooseBotMove, createGame, currentSeat, DEFAULT_EQUIPPED, seatColorsFor,
  type GameEvent, type GameMode, type GameState, type RoomMember, type RoomView, type StepResult,
} from '@ludo/shared';

export const OFFLINE_USER_ID = 'local';

/** Where an offline match reports to: the same three things the server sends to a connected game. */
export interface MatchSink {
  room(view: RoomView): void;
  events(events: GameEvent[]): void;
  state(state: GameState): void;
}

export interface OfflineOptions {
  players: 2 | 3 | 4;
  mode: GameMode;
  name: string;
  avatar: string;
  sink: MatchSink;
  /** Dice source in [0,1). Defaults to the browser's cryptographic generator. */
  rand?: () => number;
  /** Pause before a bot acts. */
  botDelayMs?: number;
}

const secureRand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/**
 * A whole game against bots that runs inside the browser, with no server: the same rules engine and bot as online games. Nothing is
 * saved or rewarded, so it works without an account or a connection.
 */
export class OfflineMatch {
  private current: GameState | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly rand: () => number;
  private readonly botDelay: number;
  private readonly members: RoomMember[];

  constructor(private readonly opts: OfflineOptions) {
    this.rand = opts.rand ?? secureRand;
    this.botDelay = opts.botDelayMs ?? 800;
    const colors = seatColorsFor(opts.players);
    const bots = Array.from({ length: opts.players - 1 }, (_, i): RoomMember => ({
      userId: `bot-${i + 1}`, name: `Bot ${i + 1}`, avatar: `avatar-${2 + i}`, isBot: true, connected: true, color: colors[i + 1], equipped: { ...DEFAULT_EQUIPPED },
    }));
    this.members = [{ userId: OFFLINE_USER_ID, name: opts.name, avatar: opts.avatar, isBot: false, connected: true, color: colors[0], equipped: { ...DEFAULT_EQUIPPED } }, ...bots];
  }

  get state(): GameState | null { return this.current; }

  start(): void {
    this.current = createGame(this.members.map((m) => ({ userId: m.userId, name: m.name, isBot: m.isBot })), this.opts.mode);
    this.opts.sink.room(this.view());
    this.opts.sink.state(this.current);
    this.schedule();
  }

  /** Stops the bots. Call when leaving the page. */
  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  roll(): void {
    const g = this.mustHaveTurn('roll');
    this.apply(applyRoll(g, this.rand));
  }

  move(token: number): void {
    const g = this.mustHaveTurn('move');
    this.apply(applyMove(g, token));
  }

  private mustHaveTurn(phase: 'roll' | 'move'): GameState {
    const g = this.current;
    if (!g || g.phase !== phase) throw new Error(phase === 'roll' ? 'Not in roll phase' : 'Not in move phase');
    if (currentSeat(g).userId !== OFFLINE_USER_ID) throw new Error('Not your turn');
    return g;
  }

  private view(): RoomView {
    return {
      code: 'OFFLINE', hostId: OFFLINE_USER_ID, maxPlayers: this.opts.players, mode: this.opts.mode, isPrivate: true,
      status: this.current?.phase === 'finished' ? 'finished' : 'playing', members: this.members, spectators: 0, turnDeadline: null, turnSeconds: 0,
    };
  }

  /** Same order as the server: the events first (so the board can animate them), then the new state. */
  private apply(result: StepResult): void {
    this.current = result.state;
    this.opts.sink.events(result.events);
    this.opts.sink.state(result.state);
    if (result.state.phase === 'finished') this.opts.sink.room(this.view());
    this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    const g = this.current;
    if (!g || g.phase === 'finished' || !currentSeat(g).isBot) return;
    this.timer = setTimeout(() => {
      const now = this.current;
      if (!now || now.phase === 'finished') return;
      this.apply(now.phase === 'roll' ? applyRoll(now, this.rand) : applyMove(now, chooseBotMove(now)));
    }, this.botDelay);
  }
}

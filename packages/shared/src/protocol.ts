import type { Color, GameEvent, GameMode, GameState } from './engine';
import type { Equipped } from './catalog';

export interface PublicUser {
  id: string;
  name: string;
  avatar: string;
  coins: number;
  diamonds: number;
  xp: number;
  level: number;
  stats: { played: number; won: number };
  inventory: string[];
  equipped: Equipped;
  role: 'user' | 'moderator' | 'admin';
}

export interface RoomMember {
  userId: string;
  name: string;
  avatar: string;
  isBot: boolean;
  connected: boolean;
  color: Color | null;
  equipped: Equipped;
}

export interface RoomView {
  code: string;
  hostId: string;
  maxPlayers: number;
  mode: GameMode;
  isPrivate: boolean;
  status: 'waiting' | 'playing' | 'finished';
  members: RoomMember[];
  spectators: number;
  turnDeadline: number | null;
  /** Length of one turn, so clients can draw a countdown ring. */
  turnSeconds: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  text: string;
  emoji?: boolean;
  at: number;
}

export interface InviteView {
  from: { id: string; name: string; avatar: string };
  code: string;
  at: number;
}

export interface AchievementUnlock { id: string; title: string; icon: string; reward: { coins?: number; diamonds?: number; xp?: number } }

export interface TournamentMatchCall { tournamentId: string; tournament: string; code: string; round: string; opponent: string }

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** A public game in progress that anyone can watch. */
export interface LiveGame {
  code: string;
  mode: GameMode;
  spectators: number;
  players: { name: string; avatar: string; userId: string; color: Color | null; isBot: boolean }[];
}

export interface ClientToServer {
  'room:create': (p: { maxPlayers: number; mode: GameMode; isPrivate: boolean }, cb: (r: Ack<{ code: string }>) => void) => void;
  'room:join': (p: { code: string }, cb: (r: Ack) => void) => void;
  'room:spectate': (p: { code: string }, cb: (r: Ack) => void) => void;
  'room:quick': (p: { maxPlayers: number; mode: GameMode }, cb: (r: Ack<{ code: string }>) => void) => void;
  /** Practice game: a private room, already started, with bots in every other seat. Either fully succeeds or leaves nothing behind. */
  'room:practice': (p: { maxPlayers: number; mode: GameMode }, cb: (r: Ack<{ code: string }>) => void) => void;
  /** Public games being played right now, busiest first. */
  'games:live': (cb: (r: Ack<{ games: LiveGame[] }>) => void) => void;
  'room:addBot': (cb: (r: Ack) => void) => void;
  'room:start': (p: { fillWithBots: boolean }, cb: (r: Ack) => void) => void;
  'room:leave': (cb: (r: Ack) => void) => void;
  'game:roll': (cb: (r: Ack) => void) => void;
  'game:move': (p: { token: number }, cb: (r: Ack) => void) => void;
  'chat:send': (p: { text: string; emoji?: boolean }, cb: (r: Ack) => void) => void;
  'chat:typing': () => void;
  'invite:send': (p: { userId: string }, cb: (r: Ack) => void) => void;
  'sync:ping': (cb: (serverTime: number) => void) => void;
}

export interface ServerToClient {
  'room:update': (room: RoomView) => void;
  'room:closed': () => void;
  'game:state': (state: GameState) => void;
  'game:events': (events: GameEvent[]) => void;
  'chat:message': (m: ChatMessage) => void;
  'chat:typing': (p: { userId: string; name: string }) => void;
  'invite:received': (invite: InviteView) => void;
  'friends:changed': () => void;
  'achievement:unlocked': (a: AchievementUnlock) => void;
  'tournament:match': (m: TournamentMatchCall) => void;
  'tournament:update': (p: { tournamentId: string }) => void;
  'friends:presence': (p: { userId: string; online: boolean }) => void;
}

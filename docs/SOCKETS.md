# Realtime (Socket.IO) reference

_Generated from `packages/shared/src/protocol.ts` by `npm run docs:api`. Do not edit by hand._

Connect to the API origin with `io(API_URL, { auth: { token }, transports: ['websocket'] })` (or the session cookie in cookie mode). Client calls take an
optional payload and a callback that receives `{ ok: true, ... }` or `{ ok: false, error }`. The server never trusts the client: it checks
the turn, the dice phase and every move itself.

## Client to server

| Event | Payload and reply | What it does |
|---|---|---|
| `room:create` | `(p: { maxPlayers: number; mode: GameMode; isPrivate: boolean }, cb: (r: Ack<{ code: string }>) => void) => void` |  |
| `room:join` | `(p: { code: string }, cb: (r: Ack) => void) => void` |  |
| `room:spectate` | `(p: { code: string }, cb: (r: Ack) => void) => void` |  |
| `room:quick` | `(p: { maxPlayers: number; mode: GameMode }, cb: (r: Ack<{ code: string }>) => void) => void` |  |
| `room:practice` | `(p: { maxPlayers: number; mode: GameMode }, cb: (r: Ack<{ code: string }>) => void) => void` | Practice game: a private room, already started, with bots in every other seat. Either fully succeeds or leaves nothing behind. |
| `games:live` | `(cb: (r: Ack<{ games: LiveGame[] }>) => void) => void` | Public games being played right now, busiest first. |
| `room:addBot` | `(cb: (r: Ack) => void) => void` |  |
| `room:start` | `(p: { fillWithBots: boolean }, cb: (r: Ack) => void) => void` |  |
| `room:leave` | `(cb: (r: Ack) => void) => void` |  |
| `game:roll` | `(cb: (r: Ack) => void) => void` |  |
| `game:move` | `(p: { token: number }, cb: (r: Ack) => void) => void` |  |
| `chat:send` | `(p: { text: string; emoji?: boolean }, cb: (r: Ack) => void) => void` |  |
| `chat:typing` | `() => void` |  |
| `invite:send` | `(p: { userId: string }, cb: (r: Ack) => void) => void` |  |
| `sync:ping` | `(cb: (serverTime: number) => void) => void` |  |

## Server to client

| Event | Payload and reply | What it does |
|---|---|---|
| `room:update` | `(room: RoomView) => void` |  |
| `room:closed` | `() => void` |  |
| `game:state` | `(state: GameState) => void` |  |
| `game:events` | `(events: GameEvent[]) => void` |  |
| `chat:message` | `(m: ChatMessage) => void` |  |
| `chat:typing` | `(p: { userId: string; name: string }) => void` |  |
| `invite:received` | `(invite: InviteView) => void` |  |
| `friends:changed` | `() => void` |  |
| `achievement:unlocked` | `(a: AchievementUnlock) => void` |  |
| `tournament:match` | `(m: TournamentMatchCall) => void` |  |
| `tournament:update` | `(p: { tournamentId: string }) => void` |  |
| `friends:presence` | `(p: { userId: string; online: boolean }) => void` |  |

# Ludomania (ludomania.in)

Real-time multiplayer Ludo. Server-authoritative engine, Socket.IO rooms, bots, Next.js client.

## Layout

```
packages/shared   Pure TS game engine (rules, bot AI), board geometry, socket protocol types
apps/server       Express REST + Socket.IO + MongoDB (mongoose)
apps/web          Next.js 15, Tailwind, Framer Motion, Zustand, React Query
```

## Run

```bash
cp .env.example .env      # set JWT_SECRET at minimum
docker compose up --build # web :3000, server :4000, mongo
```

Without Docker: start MongoDB, export the variables from `.env`, then `npm install`, `npm run dev:server`, `npm run dev:web` (web needs `NEXT_PUBLIC_API_URL`).

Tests: `npm test` (engine + socket integration), `npm run typecheck`. With a MongoDB available, also run the REST suite against a real database (it wipes that database first):

```bash
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/ludo-itest npm test -w @ludo/server
```

It covers sign-up/login, atomic daily rewards, spins, purchases, season claims and tournament entry under parallel requests, the match-result ledger, friends, reports and bans, and finished-tournament payouts. Without `TEST_MONGODB_URI` those tests are skipped. The Playwright spec in `apps/web/e2e` needs the full stack running: `npx playwright install chromium && npx playwright test -w @ludo/web`.

## Rules implemented (`packages/shared/src/engine.ts`)

Six to leave the yard; exact roll to finish; extra turn on a six, a cut, or a token reaching home; three sixes in a row forfeits the turn; cutting on non-safe squares (starts and stars are safe); no legal move passes the turn; 2/3/4 players; ranking until one player remains; abandoning removes a player; Master mode requires a cut before entering the home column. The engine is pure and takes an injected RNG; the server supplies `crypto.randomInt`.

## Server behaviour

- Season pass: admins start a season (name + end date); a new season resets everyone to level 0 lazily. Finished games earn season XP (win 40, play 15); every 100 XP is a level, 30 levels. Each level has a free reward and a premium reward (coins, diamonds, and exclusive cosmetics at levels 10/20/30 that can't be bought in the store). Premium costs 100 diamonds and extra levels cost 10 diamonds each (diamonds are earned in game; there is no real-money payment). Rewards are defined in `packages/shared/src/season.ts`, and every claim is one guarded atomic update, so nothing pays twice.

- Tournaments: admins create 4/8/16-player single-elimination events with an entry fee and start time. Players join (fee charged atomically, refunded if they leave or the event is cancelled). The event starts when full or at its start time (byes fill short fields, top seeds get them; fewer than 2 players cancels with refunds). Every match is a pre-seated 2-player room; players get a popup to join, the game starts once both open it (or after 45s), and anyone who stays offline past the reconnect grace forfeits. Prize pool = entry fees, paid 60% winner / 25% runner-up / 7.5% each semifinal loser, each payout claimed atomically so nobody is paid twice. Bracket logic is pure and tested (`packages/shared/src/tournament.ts`). Tournament state is serialised in-process and rooms are in memory, so this requires a single server instance; after a restart interrupted matches are replayed.

- Achievements: 15 achievements (games, wins, cuts, tokens home, sixes, win streaks, flawless wins) defined in `packages/shared/src/achievements.ts`. The room service counts cuts/tokens home/sixes per player during play; after each game the server updates lifetime counters in one atomic pipeline update, unlocks anything newly completed (each unlock claimed atomically, so rewards pay once), and pushes `achievement:unlocked` to the player. Games under 10 moves don't count, to stop instant-leave farming.

- Reports: players can report anyone from the room's player list (cheating, abusive chat, offensive name, spam, AFK, other) with optional details; one report per target per 24h, 10 per day, rate-limited. Admins (emails listed in `ADMIN_EMAILS`, promoted at login) review them through `/api/admin/reports` and can dismiss, action or ban; a ban revokes all sessions, removes the player from their room and closes their sockets. Muting a player hides their chat on that device; blocking uses the friends block list.

- Store and inventory: catalog lives in `packages/shared/src/catalog.ts` (board themes, dice skins, token skins, frames, emoji packs; coins or diamonds; optional `availableUntil` for limited items). Purchases are one atomic Mongo update guarded by balance and ownership, and every coin/diamond movement from buying, spinning and missions is written to a `Transaction` ledger. Equipped token skins and frames are sent to other players in the room.
- Rewards: lucky spin (free every 24h, extra spins cost 5 diamonds, prize picked server-side with a CSPRNG), daily login streak, and daily missions (play/win counts, reset 00:00 UTC, claimed atomically).

- Friends: search by name, send/accept/decline requests (a reverse request auto-accepts), remove, block/unblock. Online presence is pushed to friends over sockets. Invites (`invite:send`) go only to online, unblocked friends from a room you are in, are rate-limited per target, and show as a popup with a Join button.

- Server owns all state. Clients only send `game:roll` / `game:move`; turn order, phase and legality are validated by the engine.
- Turn timer (`TURN_SECONDS`): on timeout the server auto-plays; three misses put the seat on autopilot until the player acts again.
- Disconnect: bots/autopilot play your turns; reconnecting within `RECONNECT_GRACE_SECONDS` restores room and state; after that the player is dropped.
- Quick match joins a public waiting room or opens one; after 10s empty seats are filled with bots.
- Spectators, in-room chat (rate-limited, sanitised), emoji, typing indicator, latency ping.
- Security: JWT with revocable sessions, bcrypt, zod validation, helmet, CORS, rate limiting (HTTP and per-socket), Mongo operator sanitising, XSS sanitising of user text.

## Socket events

Client → server (all acked `{ok}` / `{ok:false,error}`): `room:create`, `room:join`, `room:spectate`, `room:quick`, `room:addBot`, `room:start`, `room:leave`, `game:roll`, `game:move`, `chat:send`, `chat:typing`, `invite:send`, `sync:ping`.
Server → client: `room:update`, `room:closed`, `game:state`, `game:events`, `chat:message`, `chat:typing`, `invite:received`, `friends:changed`, `friends:presence`. Types are in `packages/shared/src/protocol.ts`.

## REST

`POST /api/auth/{guest,register,login,google,apple,logout}`, `GET|PATCH /api/users/me`, `POST /api/users/me/daily-reward`, `GET /api/users/leaderboard`, `GET /api/users/me/matches`, `GET|POST /api/friends`, `/api/friends/{search,requests,blocked,block}` (see `routes/friends.ts`), `GET /api/store`, `POST /api/store/{buy,equip}`, `GET|POST /api/rewards/spin`, `GET /api/rewards/missions`, `POST /api/rewards/missions/:id/claim`, `GET /api/season`, `POST /api/season/{premium,level,claim}`, admin `GET|POST /api/admin/seasons`, `GET /api/tournaments`, `GET /api/tournaments/:id`, `POST /api/tournaments/:id/{join,leave}`, admin `POST /api/admin/tournaments[/:id/{start,cancel}]`, `GET /api/achievements`, `POST /api/reports`, `/admin` dashboard (API: `GET /api/admin/{stats,users,matches,logs}`, `POST /api/admin/users/:id/{ban,grant}`), admin: `GET /api/admin/reports`, `PATCH /api/admin/reports/:id`, `POST /api/admin/users/:id/unban`, `GET /health`.

## Operations

- `GET /health`: liveness (process is up). `GET /ready`: readiness (MongoDB, and Redis when configured); returns 503 when a dependency is down, so load balancers and orchestrators should use this one for traffic.
- `GET /metrics`: Prometheus metrics (HTTP latency by route pattern, process stats, `ludo_rooms_active`, `ludo_games_in_progress`, `ludo_sockets_connected`, `ludo_users_online`, `client_errors_total`). Protect it with `METRICS_TOKEN`.
- Every response carries `X-Request-Id` (an incoming id from your load balancer is kept); the id is in the access log line and in 500 responses, so a user-reported failure can be found in the logs. Logs are JSON (pino), level via `LOG_LEVEL`, and credentials are redacted.
- The web app reports crashes (React error boundaries, uncaught errors, unhandled rejections) to `POST /api/client-errors`, which logs them and counts them in `client_errors_total`.
- In production (`NODE_ENV=production`, which docker compose sets) the server refuses to start with a `JWT_SECRET` shorter than 32 characters or still starting with `change-me`. Empty `KEY=` lines copied from `.env.example` are treated as unset.
- CI (`.github/workflows/ci.yml`) runs typecheck, all tests including the real-database suite against a MongoDB service, the production build, a dependency audit, and builds and smoke-tests the Docker stack.

## Game screen

Styled like a classic mobile Ludo game: a purple table, the board in a wooden frame, and each player's avatar at their corner with a countdown ring while it is their turn. The board is turned so **your colour is always in the bottom-left**, next to your dice (a coloured pad with a pointer arrow; opponents get a small die beside their avatar while they roll). Emoji and chat open from the EMOJI / CHAT buttons as a bottom sheet, and emoji float above the sender's avatar. Tap another player's avatar to mute or report them; the menu (top-left) has sound, music and forfeit.

Landscape: on any window at least 5:4 wide (a phone turned sideways, a tablet, a desktop window) the screen switches to three columns: your seat and dice bottom-left, the other seats at the corners, the board in the middle sized by the window height (never so wide that the side columns get squeezed), and EMOJI / CHAT with the turn hint on the right. Portrait keeps the single column.

Board details: thin light grid lines, larger safe-square stars, centre triangles inset with white space around them, yard spots centred in their white boxes, and finished tokens get four separate slots inside their colour's triangle instead of piling on one point (all of this geometry is unit-tested in `packages/shared/tests/board.test.ts`).

## Google and Apple sign-in

The login screen shows "Continue with Google" / "Continue with Apple" only for providers the server has configured (`GET /api/auth/providers`), and nothing if neither is.

- **Google:** create an OAuth client of type *Web application* in Google Cloud, add your web app's origin (e.g. `https://play.example.com`) under *Authorized JavaScript origins*, and set `GOOGLE_CLIENT_ID` on the server.
- **Apple:** create a *Services ID* with Sign in with Apple enabled, register your web domain and an HTTPS return URL (Apple does not accept `localhost`), then set `APPLE_CLIENT_ID` to the Services ID and `APPLE_REDIRECT_URI` to the return URL.
- **Replay protection:** before each attempt the client gets a one-time nonce from the server (`POST /api/auth/nonce`); the provider embeds it in the signed ID token and the server accepts the token only if the nonce was issued by it and is spent exactly once. A captured token can't be reused.
- Social accounts are never auto-linked to an existing email account (that would allow account takeover); they get their own profile.
- Verified in a browser against a stubbed API (buttons render, Apple's SDK loads and the popup is requested, errors show a message). A complete sign-in with real Google/Apple credentials has not been run.

## Scaling out (Redis)

Set `REDIS_URL` (docker-compose does) and run as many server instances as you like behind any load balancer; without it the server runs as a single node with no Redis at all.

- **Rooms live on one node.** The node that creates a room owns it. A cluster-wide directory in Redis (`room:<code>` -> node, `urm:<user>` -> room) lets every node find a room's owner, and room commands (join, roll, move, chat, start, leave...) are forwarded to it over Redis pub/sub RPC with the original error types preserved. Any node can accept any socket, so no sticky sessions are needed.
- **Events reach everyone.** Room, game, chat, invite and notification events go through the Socket.IO Redis adapter, so a player connected to node B sees a game running on node A.
- **Presence** is cluster-wide (a user stays online while any node holds a socket; a crashed node's entries expire after 45s).
- **Quick match** pools open public rooms across nodes.
- **Rate limits** (HTTP) are shared through Redis; the leaderboard is cached for 30s in Redis.
- **Tournaments** run on a single elected leader (lease in Redis, taken over within ~15s if it dies); admin actions on other nodes are forwarded to it, and tournament rooms are created on the leader.
- **Failure behaviour:** if a node dies, the rooms it owned are lost (their directory entries expire within 60s, after which affected players are simply "not in a room"); running tournament matches are replayed by the new leader. Rooms are not migrated between nodes and game state is not persisted to Redis.
- Run it: `docker compose -f docker-compose.yml -f docker-compose.scale.yml up --build --scale server=3` (nginx config in `deploy/nginx.conf`).
- Tested with two in-process nodes sharing a bus and the real Redis adapter on `ioredis-mock` (`apps/server/tests/cluster.test.ts`); not yet run against a real Redis server or real multiple containers.

## Security and robustness notes

- Tokens are HS256 only (algorithm pinned); sessions are revocable; banned users are cut off immediately (sockets closed, sessions revoked).
- Login does a password comparison even for unknown emails so timing doesn't reveal registered addresses.
- User text is cleaned of angle brackets, control and bidi-override characters (React escapes on output, so nothing is double-encoded).
- Money-like operations (purchases, spins, daily reward, missions, season claims, tournament entry/refunds/prizes) are single guarded atomic updates, never read-then-write.
- Games that can never finish (Master mode, no token able to enter home) end as a stalemate after 30 empty rolls per seat and are ranked by progress.
- Known limits: a room lives in its owner node's memory (see Scaling out); the web app sets security headers but no script CSP; JWTs live in localStorage; there is no email verification, password reset or 2FA; Apple/Google login has no web buttons yet; payments are not implemented.

## Not built yet

Announcements, avatar store, bundles/offers, gifting, referral rewards, wallet and real-money payments, team mode, Firebase push, Cloudinary uploads, voice chat, skill-based matchmaking, and the remaining static pages (about, privacy, terms, support). The Docker images, the Playwright specs and a real multi-node Redis cluster have not been run.

## Configuration and operations

Every environment variable, secrets-from-files, operator endpoints, the load test, restart check and monitoring stack are documented in [docs/CONFIGURATION.md](docs/CONFIGURATION.md). Games are snapshotted to MongoDB and survive a server restart; set a stable `NODE_ID` per instance.

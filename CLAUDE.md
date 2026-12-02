# Ludomania (ludomania.in): project context

Real-time multiplayer Ludo, public brand **Ludomania** (domain ludomania.in; the old working name "Ludo Star" is a third party's trademark, do not use it in UI or store listings; internal package names stay `@ludo/*`). This file is read automatically by Claude Code when it is opened in this folder.
Read `docs/ROADMAP.md` for what is left to build and `README.md` for features, routes and setup.
**Update this file and the roadmap at the end of every piece of work** (state, decisions, gotchas).

## Stack and layout
npm workspaces monorepo, TypeScript strict everywhere.
- `packages/shared`: pure game engine (`engine.ts`, rules + bot AI, takes an injected RNG), board geometry (`board.ts`), socket protocol types (`protocol.ts`), catalog/store, rewards, achievements, tournament bracket logic. **No I/O. Both server and web import it.** Tests: vitest.
- `apps/server`: Express + Socket.IO + Mongoose. `app.ts` (HTTP), `sockets.ts` (socket layer, talks only to a `RoomPort`), `rooms.ts` (in-memory `RoomService`: one room = one game, turn timers, bots, reconnect), `gateway.ts` (routes room commands to the node that owns the room; Redis optional), `lib/` (bus, rpc, presence, leader, nonce, cache, sanitize), `routes/`, `models/`, `tournaments.ts`, `results.ts`.
- `apps/web`: Next.js 15 (app router) + React 19 + Tailwind + Framer Motion + Zustand + React Query. Game UI: `components/Board.tsx` (SVG board + token overlay), `GameScreen.tsx` (full game table, portrait + landscape), `app/room/[code]/page.tsx` (lobby view + game view).
- Infra: `Dockerfile.server`, `Dockerfile.web`, `docker-compose.yml` (+ `docker-compose.scale.yml`, `deploy/nginx.conf`), `.github/workflows/ci.yml`.

## Commands (run from repo root)
```bash
npm install
npm run typecheck            # all workspaces
npm test                     # shared + server (14 DB tests skip without Mongo)
TEST_MONGODB_URI=mongodb://127.0.0.1:27018/ludo-itest npm test -w @ludo/server   # real-DB suite (WIPES that db)
npm run dev:server           # needs MONGODB_URI, JWT_SECRET (>=16 chars), CLIENT_ORIGIN
npm run dev:web              # needs NEXT_PUBLIC_API_URL (default http://localhost:4000)
npm run build
docker compose up --build    # see README; copy .env.example to .env first
```
Last verified state (2026-12-02): typecheck clean, 89 shared + 183 server (with `TEST_MONGODB_URI`; 136 without Mongo) + 13 web unit tests, 28 Playwright e2e tests, production web build passes; earlier: security UI (2FA login, device list, sign out others) checked in the browser, `check:restart` crash-recovery script passes, local load test (40 bot games) clean.

## Architecture rules (keep them)
- **Server-authoritative.** Clients send intents (`game:roll`, `game:move`); the engine validates everything. Dice come from `crypto.randomInt`.
- **Money-like changes are single atomic Mongo updates** guarded by balance/ownership/claimed flags (daily reward, store buy, spin, mission claims, tournament entry/prize/refund, achievements). Never read-then-write. Every coin/diamond movement writes a `Transaction`.
- **Game state is snapshotted** (`lib/persistence.ts`, `GameSnapshot` model, debounced 250 ms, TTL 24 h) and restored on boot; a node with a stable `NODE_ID` reclaims its games, others adopt orphans. SIGTERM drains (`DRAIN_SECONDS`). See `docs/CONFIGURATION.md` for every env var (incl. `*_FILE` secrets).
- **Roles and permissions** live in `packages/shared/src/permissions.ts` (user / moderator / admin); staff routes use `need('permission')` from `lib/guard.ts` behind the admin gate in `routes/admin.ts`. Never check `role === 'admin'` directly.
- **Account security**: lockout counters are atomic (`lib/lockout.ts`), TOTP in `lib/totp.ts` (no dependency), sessions carry display metadata in `User.sessionMeta`; the web `api()` only signs the user out on error code `UNAUTHORIZED`, so wrong-password errors must use `INVALID_CREDENTIALS`.
- **Browser security**: web CSP with per-request nonce lives in `apps/web/src/middleware.ts` (policy in `packages/shared/src/csp.ts`; any new third-party script/host must be added there, and the root layout reads the nonce so all pages are dynamic). Cookie sessions are opt-in (`COOKIE_AUTH`, `lib/cookies.ts`): the cookie is turned into a bearer header by middleware, so routes never read cookies directly. `api()` sends `credentials: 'include'` and no Authorization when the stored token is the placeholder `cookie`.
- **API errors are `{ error, code }`** (`lib/errors.ts` catalogue; `HttpError(status, msg, code?)`).
- **Rooms live in the memory of one node.** With `REDIS_URL` set, a directory in Redis maps room -> owner node and `gateway.ts` forwards commands over pub/sub RPC; Socket.IO Redis adapter fans events out. If a node dies its games are adopted from snapshots by another node. Tournaments run on one elected leader.
- User text goes through `lib/sanitize.ts` (strips `<>`/control/bidi chars; React escapes on output, do not HTML-encode).
- Social login uses server-issued one-time nonces; JWT is HS256-only; sessions are revocable (stored in `User.sessions`).
- Shared types live in `packages/shared`; add protocol changes there first, then server, then web.
- Add tests with every change. Pure logic goes in `packages/shared` with unit tests; DB behaviour gets a case in `apps/server/tests/integration.test.ts`.

## Environment / tooling gotchas (Windows, Git Bash)
- The repo path may be long; always `cd` to the repo root with an absolute path before commands (shell cwd drifts between calls).
- Shell heredocs with quotes/backslashes often break. Write helper scripts with the file tool, then run them. When writing code that needs `\uXXXX` characters, build them from numeric code points (the file tool turns `\u` escapes into raw characters).
- Real MongoDB 7.0 is installed (`C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe`). For tests/e2e run a throwaway `mongod --dbpath <tmp> --port 27018`; do not touch the user's `MongoDB` service or data.
- Do not run `next dev` and `next build` at the same time (shared `.next`); after deleting a route delete `.next`.
- `next dev` hot reload can show a transient "Invalid or unexpected token" chunk error: hard reload.
- In the in-app browser, a hidden page freezes Framer Motion animations (content looks blank at opacity 0); popups are blocked; wait max 10s per wait call.
- `createApp` takes `registerLimit`, `loginLimit`, `authLimit` so tests can raise the per-IP limits (the real-DB suite does). Auth rate limit is 60 requests / 15 min / IP, so load tests from one machine are capped at ~60 guests.
- Docker: the daemon was not running on the dev machine when this was built, so **the Docker images and compose files have never been built in this environment** (only their install/build steps were reproduced). The user did run `docker compose up` and hit an "Application error: a client-side exception" in the browser that could not be reproduced; the console error is still needed.
- Never leave test servers running (ports 3000/3100/4000/27018); stop what you start.
- In production mode the server rejects a JWT_SECRET under 32 chars or starting with `change-me` (so `.env.example` must be edited before `docker compose up`).
- Ops endpoints: `/health`, `/ready`, `/metrics` (optional `METRICS_TOKEN`), `/api/client-errors`; every response has `X-Request-Id`.

## Current state
Built and tested: engine (classic + master mode, stalemate rule), bots, rooms/reconnect/AFK/spectators/chat/emoji, guest/email/Google/Apple auth, friends + invites + presence, reports + admin dashboard (reports, users, tournaments, matches, logs), store/inventory/lucky spin/missions/daily reward/achievements/tournaments, Redis scaling layer, Ludo-Star-style game screen (portrait + landscape + a separate desktop table layout).
Phase 1 of the roadmap is done except what needs outside access: observability, error codes, loading states, game-state persistence + graceful drain, `*_FILE` secrets, load-test script, monitoring files, CI (test + coverage, e2e, docker). Still unverified: Docker images/compose/monitoring profile never built (daemon not running here), CI never run on GitHub, real multi-node Redis load test, and the user's Docker browser "client-side exception" (needs their console error).
Phase 2 part 2 (2026-11-30): nonce CSP, API CSP, cookie sessions + CSRF/ws origin checks (verified live in the browser: no CSP violations, game playable, token not visible to JS). Phase 2 part 1 (2026-11-30): sessions list, change password, TOTP 2FA, lockout and throttles, staff roles + audit export. Needs outside input: email verification/reset (email provider). Deploy guide for non-experts: `docs/DEPLOY.md` (GitHub public repo, AWS EC2 on **Amazon Linux** (user `ec2-user`, `dnf`, Docker Compose + Buildx plugins installed manually), Elastic IP, DNS for ludomania.in / www / api, Docker + Caddy HTTPS via `docker-compose.prod.yml`, backups with `deploy/backup.sh`; Docker path never run end to end). Brand + site (2026-11-30): logo generated by `python brand/build-logo.py` (SVGs in `brand/` and `apps/web/public/brand`, `apps/web/src/lib/brand.ts`, favicon `app/icon.svg`); public identity constants in `apps/web/src/lib/site.ts`; server-rendered landing in `components/landing.tsx` + `components/Home.tsx` (signed-out visitors see it, signed-in players see the lobby); pages /about /privacy /terms in `app/(info)` (there is deliberately no support email or contact page); robots, sitemap, manifest, Open Graph image. Legal text is a plain-language draft that needs a lawyer. Production server (AWS EC2 `ludo`, Sydney ap-southeast-2b, t3.micro 1 GB, Elastic IP 16.178.129.166): too small to build/run the stack, DEPLOY.md Part 1 says to resize to t3.small; prod compose caps MongoDB cache at 0.25 GB. Mobile: the user wants a real native app (React Native/Expo, `apps/mobile`, reusing `packages/shared` and the same API), not built yet. Not built: see `docs/ROADMAP.md`.

## Product decisions already made
No real-money payments yet. The season pass was removed on 2026-12-02 (code, API, admin tab, catalog items). Games under 10 moves do not count toward achievements. Tournaments are single elimination, 1v1 rooms, prize pool 60/25/7.5/7.5, run on one leader node. Finished-token slots, yard layout and board rotation (your colour bottom-left) are specified and tested in `packages/shared/tests/board.test.ts`.

## Game screen and sound (2026-12-02)
- `GameScreen.tsx` switches layout with `useDesktop()` (window >= 1100px wide and aspect >= 5/4): desktop shows a player list (timer ring, tokens home, rank), the board in a frame, a big dice card and an inline chat panel; anything narrower keeps the phone/landscape grid. Both share the same state and the modals.
- `lib/sound.ts`: meme sounds (default, setting `memeSounds`) are synthesised in WebAudio (formant-filtered sawtooth "voices" for FAAAH/aiyoo/hype shout, air horn, dhol/tabla hits, sad trombone), so nothing copyrighted ships. Events: `six`, `one` (only for you), `enter` (token leaves yard), `cut`, `gotCut` (your token), `home`, `win`, `lose`, `threeSixes`, `skip`. Real recordings can override any of them: put the file in `apps/web/public/sounds/` and list it in `manifest.json` (see the README there). Sounds were verified for no runtime errors only, not by ear: tune pitches/gains in `sound.ts` after listening.
- `RoomService.releaseFinished` frees a player whose game finished OR who already took a rank / was dropped while others play on (they used to get "Leave your current room first" until the whole game ended).

## Lobby and SEO (2026-12-02)
- Signed-in home is `components/Lobby.tsx` (player card with XP ring + daily reward, big Play now stage, vs computer / private room / join code, top-5 leaderboard, shortcut tiles). `Home.tsx` only decides landing vs lobby; the root `<main>` is `max-w-7xl` on `/` and `max-w-5xl` elsewhere (`Providers.tsx`).
- SEO: guide pages live in `app/(info)/<slug>` and are driven by `lib/guides.ts` (feeds metadata, sitemap, footer, related links, landing "Learn Ludo"). JSON-LD builders in `lib/seo.ts` (`ldString` escapes `<`). `middleware.ts` adds `X-Robots-Tag: noindex` on player-only paths; `public/llms.txt`; Search Console / Bing codes come from `GOOGLE_SITE_VERIFICATION` / `BING_SITE_VERIFICATION` (Docker build args). Never add fake ratings to structured data or other companies' trademarks to page text. The owner's to-do list (Search Console, backlinks, Hindi pages) is in `docs/SEO.md`. Logo SVG `<title>` tags are stripped in `Logo.tsx` so pages have one `<title>`.
- Mobile `TopBar` uses the compact logo mark below `sm` (the full logo pushed the buttons off screen).

## Dice and smoothness (2026-12-02)
- `components/Dice.tsx` is a CSS-3D cube: rolling adds whole extra turns and lands on the face with a pure CSS transition (`.dice-hop` keyframes in `globals.css`), no per-frame React work. Only the roller's own die spins (`rolling && dice.color === colour`).
- `store/game.ts` keeps `lastRolls` (each player's latest roll, shown beside their seat until they roll again, dimmed when it is not their turn). The page starts the roll animation the instant you tap (optimistic, hides network latency); an error resets it. Event pacing is shorter now (dice 650 ms, 120 ms per step) and speeds up automatically when the queue backs up.
- `Board.tsx` moves tokens with GPU `transform` (x/y in % of the token) instead of animating left/top/width/height, and is `memo`ised so the 1 s turn timer does not re-render it. Server bot delay is 800 ms.
- If players in India still report lag, the biggest remaining cause is distance: the server is in Sydney. A Mumbai (ap-south-1) server cuts about 100-150 ms per action.

## Game look and logo (2026-12-02)
- One design system in `globals.css`: purple game background, `.glass` panels (chunky bottom shadow), `.btn` (green, pressable lip), `.btn-ghost`, `.input`, `.tab` / `.tab-on`, `.chip`, `.bar-track` / `.bar-fill`, `.banner`. Every signed-in screen = `<TopBar />` + `<PageBanner icon title tone subtitle />` + panels; do not hand-roll gradient tabs or headings.
- `TopBar.tsx` is the HUD (logo, icon nav with the active label, coins, gems, sound). On phones nav moves to a fixed bottom tab bar (Home, Cups, Store, Friends, More sheet); `Providers.tsx` adds bottom padding for it.
- Logo: `python brand/build-logo.py` now draws chunky sticker lettering (dark outline, yellow-orange face) next to the die mark; same file for dark and light backgrounds. Headers use height 34 (compact mark on phones).

## Work of 2026-12-02 (second half): what exists and where
- **Email** (Resend, `lib/mailer.ts`, `routes/authEmail.ts`, `models/AuthToken.ts`): password reset and email confirmation; whole feature is off when `RESEND_API_KEY` is unset (the web hides "Forgot password?" via `GET /api/auth/providers` `email`). Links are single-use, hashed in the DB, 30 min (reset) / 24 h (confirm), one email per account per minute, answer is the same for unknown addresses.
- **Your data** (`lib/accountData.ts`, `routes/account.ts`): export JSON and delete. Deletion keeps an anonymous `User` shell (ledger, matches and reports point at it) and refuses while the player is in an open tournament.
- **Profile photos** (`routes/account.ts` PUT, `routes/avatars.ts`, `lib/imageInfo.ts`, web `Avatar`/`AvatarEditor`, `lib/image.ts`): browser crops to 256 px WebP; server reads type and size from the file header (PNG/JPEG/WebP, 32-512 px, 150 KB), stores it in Mongo, serves `/api/avatars/:id?v=` publicly with immutable cache. `User.avatar` is `avatar-N` or `photo:<version>`. CSP `img-src` includes the API origin.
- **Admin** (`routes/adminContent.ts`, `lib/analytics.ts`, `lib/bans.ts`, `lib/storeCatalog.ts`, `components/admin/*`): announcements, catalog overrides (`withOverride` in shared; price/disabled/end date; applied at checkout via `effectiveItem`), temporary bans (`bannedUntil`, lifted at next sign-in by `enforceBan`), activity rows + analytics, tournament templates. New permissions `announcements.manage`, `catalog.manage`.
- **Replays and live list**: `RoomService` records `ReplayStep`s (`stepOf` in shared) and `onFinish` saves them on the `Match`; `replayFrames` rebuilds the game with the real rules; `/replays/[id]`; `games:live` socket call + `live` directory set; `/watch`.
- **Practice games** start with one atomic `room:practice` call (no half-made rooms).
- **Accessibility** (`lib/motion.ts`, live region in `GameScreen`, hotkeys R and 1-4, `[data-motion=reduced]` CSS) and **Hindi** (`lib/i18n/{en,hi}.ts`: add every new UI string to `en.ts` and `hi.ts`; `apps/web/tests/i18n.test.ts` checks parity and placeholders).
- **Offline play** (`lib/offlineMatch.ts`, `/offline`, `public/sw.js`): same engine and bot in the browser, feeding `receiveRoom/State/Events` in `store/game.ts`; the service worker caches only `/offline` and `/_next/static`.
- **Docs**: `docs/API.md` and `docs/SOCKETS.md` are generated (`npm run docs:api`: rerun after adding routes or events); `docs/ARCHITECTURE.md`, `docs/RUNBOOKS.md`, `docs/ROADMAP.md`.

### Gotchas learned in this stretch
- Run e2e like this: start Mongo on 27018, the server with `ADMIN_EMAILS=e2e-admin@ludo.test AUTH_RATE_LIMIT=100000 LOGIN_RATE_LIMIT=100000 REGISTER_RATE_LIMIT=100000`, a production web build on 3000, then in `apps/web`: `npx playwright test` (set `E2E_CHROMIUM` to an installed Chromium if Playwright's own download is missing). The board screenshot baseline is `e2e/__screenshots__/board-start.png` (regenerate with `--update-snapshots`).
- Never delete `apps/web/.next` while `next dev` or `next start` runs (the page then answers 500); stop it first. After deleting a route, delete `.next` (stale `.next/types` break `tsc`).
- `tsx watch` can race on restart (`EADDRINUSE`); restart the server by hand after editing shared code.
- A shell command with `rm` on a relative `../..` path is refused by the safety check; use absolute paths.
- Production CSP has `upgrade-insecure-requests`, so a service worker cannot register on plain `http://localhost` in a production build (fine over https).
- Pages hidden in the in-app browser freeze Framer Motion at opacity 0; contrast audits must ignore inline-style opacity (see `e2e/support/contrast.js`).
- Board tokens are positioned in container-width units (`cqw`, see `cells()` in `Board.tsx`), not in percent of their own size: a token that changes size (stacked, entering a yard) must never move. `cutFlash` is cleared right after the capture animation, otherwise the captured token stays shrunk. Docker Desktop may hold port 3000 on the dev machine: run `next dev -p 3200`.

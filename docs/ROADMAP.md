# Roadmap to enterprise-grade production

Work top to bottom. Tick items and note the date when done. Each item needs tests (and a README/CLAUDE.md update if behaviour or setup changed).
Items marked **(needs you)** require external accounts/credentials or a product decision.

## Phase 1: Production foundations (no external accounts needed)
- [x] App-wide React error boundary + `not-found` + global error page, crash reporting to `/api/client-errors`, root and room `loading` states (2026-11-30).
- [x] Request IDs, structured access logs, `/metrics`, `/ready` vs `/health`, central error-code catalogue (`code` on every API error), Prometheus alert rules + Grafana dashboard + compose `monitoring` profile (2026-11-30; **the monitoring files have not been loaded into a live Prometheus/Grafana**, tune thresholds on real traffic).
- [x] CI: MongoDB service, Docker build + smoke job, Playwright e2e job (guest vs bots + reload-in-room), coverage floors (`npm run test:coverage`), audit at critical (2026-11-30; **the workflow has never run on GitHub, first run may need fixes**; web has no coverage gate).
- [ ] Verify the Docker images and compose files by actually building them; fix whatever breaks; add a smoke test script (`docker compose up`, hit /health, guest login).
- [ ] Reproduce and fix the browser "client-side exception" seen when running through Docker (needs the console error).
- [x] Fail fast on weak/placeholder `JWT_SECRET` in production, empty env values unset, `*_FILE` secrets support, env-var table in `docs/CONFIGURATION.md` (2026-11-30).
- [x] Game state persisted (debounced Mongo snapshots), restored on boot, orphans adopted by live nodes, split-brain protection; verified by killing the real server mid-game (`npm run check:restart -w @ludo/server`) (2026-11-30). Not verified: a real multi-node Redis cluster.
- [x] Graceful drain on SIGTERM (`DRAIN_SECONDS`, `/ready` 503, no new games) and local load test script (`apps/server/scripts/loadtest.mjs`; 40 bot games for 30 s on one dev machine: 0 errors, ack p95 8 ms, 116 MB RSS) (2026-11-30). Still to do: the 2k-socket / 500-game run on real hardware with Redis and several nodes, publish results; SIGTERM path untested on Windows.

## Phase 2: Accounts and security
- [~] Done 2026-11-30: change password, active sessions list, sign out one/other devices (`/api/auth/security`, `/sessions/:sid`, `/logout-others`, `/password`). **Still needs an email provider:** email verification and password reset.
- [x] TOTP 2FA for email accounts (setup/enable/disable, encrypted secret, replay protection, 8 hashed recovery codes), prompted in the login form; `REQUIRE_STAFF_2FA=true` makes staff routes require a 2FA session (2026-11-30). Social-login accounts rely on the provider's own 2FA, so with the flag on, staff must use email + password + code.
- [x] Roles user / moderator / admin with permission checks per route (`packages/shared/src/permissions.ts`, `lib/guard.ts`), role changes via `POST /api/admin/users/:id/role` (audit-logged), audit log filters + CSV export, staff cannot be banned by moderators (2026-11-30). Not built: support role, in-UI audit-log date filters.
- [x] Nonce-based CSP for the web app (`src/middleware.ts`, `packages/shared/src/csp.ts`, strict-dynamic, no inline/eval scripts in production), strict API CSP, opt-in httpOnly cookie sessions (`COOKIE_AUTH=true`) with Origin-based CSRF check and websocket origin check, socket stops on sign-out (2026-11-30). Not done: Trusted Types, CSP violation reporting endpoint (`report-to`), cookie mode across unrelated sites (needs `COOKIE_SAMESITE=none` + CORS review).
- [~] Done 2026-11-30: account lockout (5 failures -> 15 min, atomic), per-IP login (30 / 15 min) and sign-up (10 / hour) throttles. Still to do: CAPTCHA hook on guest/register, CSP with nonces, secure-cookie option and CSRF review (separate items above).
- [ ] Anti-cheat review (multi-account detection, win-trading in tournaments), report-evidence capture (chat transcript, game id).
- [ ] GDPR/privacy: data export, account deletion with ledger retention rules, consent banner, retention policy.
- [ ] Third-party security review / pen-test checklist; dependency policy (renovate/dependabot).

## Phase 3: Remaining product features
- [x] Static pages: About, Privacy, Terms (2026-12-02). There is deliberately no support email or contact page: users reach their data through in-app export and deletion.
- [ ] Notifications center (in-app, persisted) + announcements from admin + push via Firebase Cloud Messaging **(needs you: Firebase project)**.
- [ ] Avatar/profile images via Cloudinary upload (signed, size/type limited) **(needs you: Cloudinary)**; avatar store; frames already exist.
- [ ] Wallet and real-money payments (Stripe/Google Play/App Store IAP), receipts, refunds, fraud checks, tax fields; bundles, offers, limited-time items, gifting **(needs you: provider + legal)**.
- [ ] Referral system with rewards and abuse protection.
- [ ] Ranked mode with skill-based matchmaking (Elo/Glicko), seasons for ranked, leaderboards by period/country, regional matchmaking.
- [ ] Team mode (2v2), practice mode, offline mode (local vs bots without server), custom rules (e.g. safe-square variants).
- [ ] Direct messages, recent players list, friend rooms/lobbies, voice chat (WebRTC signalling architecture) **(decision: provider)**.
- [ ] Spectator experience (live list of public games, delayed view), match replays from move log.
- [ ] Admin: announcements, store/catalog management, bans with expiry, analytics (DAU/retention/revenue), tournament templates.
- [ ] Google/Apple sign-in end-to-end with real credentials; Facebook optional **(needs you: OAuth apps)**.

## Phase 4: Quality, accessibility, scale
- [ ] Browser-test every screen again after each phase; Playwright suites for auth, game, store, tournaments, admin; visual regression for the board.
- [ ] Accessibility pass (keyboard play, screen-reader announcements for turns/moves, contrast in light mode, reduced-motion setting).
- [ ] i18n (extract strings, RTL support) and localisation of currency/dates.
- [ ] Performance budget (bundle size, LCP), image/audio assets (real sound files, optional), PWA/offline shell, mobile wrappers (Capacitor) for store release.
- [ ] Kubernetes manifests/Helm chart, autoscaling, Redis/Mongo managed-service configs, backups and restore drill, disaster-recovery doc, SLOs and alerts.
- [ ] Documentation: architecture diagrams, API reference (OpenAPI), socket event reference, runbooks, admin guide, ERD.

## Known issues / unverified
- `npm audit` (production deps): high advisories in postcss (build-time inside Next) and zod 3 (memory exhaustion on huge constrained collections; request bodies are capped at 20kb) need breaking major upgrades (Next latest, zod 4). Plan a dedicated upgrade + test pass; CI currently gates on critical only.
- The web auth store repairs old/damaged saved profiles (`normalizeUser`), added while chasing a user-reported "client-side exception" under Docker; the root cause there is still unconfirmed.
- Docker images, compose health checks, nginx scale-out and real Redis have not been run here.
- Light theme only spot-checked; landscape only for the game screen.
- A rare failure of "Play vs Computer" (room created but not started) happened once in the browser and was not reproduced.
- Finished tokens in the centre are small (about 12px on desktop) by design of the inset triangles.


## Mobile (Android)
- [ ] PWA: web manifest, icons, service worker, `/.well-known/assetlinks.json`; then Trusted Web Activity build with Bubblewrap/PWABuilder and Play Console listing (plan in `docs/DEPLOY.md`). Needs: Play Console account, privacy policy + terms pages (Phase 3 static pages), app icon/screenshots.

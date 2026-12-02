# Roadmap

Ticked items are done (with the date). Items marked **(needs you)** wait on an outside account or a product decision.

## Done

- **Foundations (2026-11-30):** error boundary and error pages, request IDs, `/metrics`, `/ready`, error-code catalogue, Prometheus alerts and Grafana dashboard files, CI (tests, coverage floors, e2e, docker), weak-secret refusal, `*_FILE` secrets, game snapshots and graceful drain, load-test script.
- **Accounts and security (2026-11-30):** sessions list, change password, TOTP 2FA, lockout and throttles, roles with permissions, audit log and CSV export, nonce CSP, cookie sessions with CSRF and websocket origin checks.
- **Look and brand (2026-12-02):** game-style design system and phone tab bar, new logo, light theme checked with an automated contrast audit, desktop game table, meme sounds, 3D dice, smoother token movement.
- **Email (2026-12-02):** password reset and email confirmation through Resend (off when no key is set).
- **Your data (2026-12-02):** download everything we hold, delete the account (anonymous shell kept for the ledger), profile photo upload with moderation.
- **Admin (2026-12-02):** announcements, store prices and on/off sale, temporary bans, analytics (daily/weekly/monthly actives, signups, retention), tournament templates.
- **Watching (2026-12-02):** live list of public games, spectating, replays of finished games (players only).
- **Accessibility (2026-12-02):** keyboard play, screen-reader announcements and token summary, reduced-motion setting, focus rings, skip link.
- **Languages (2026-12-02):** Hindi for the main screens, Hindi landing and rules pages with hreflang. Every message is a typed key (`apps/web/src/lib/i18n`).
- **Offline (2026-12-02):** play against bots with no server, and (after one visit) with no internet.
- **Quality (2026-12-02):** Playwright specs for store, tournaments, admin, game, accessibility and a board screenshot (28 tests); API, realtime, architecture and runbook docs.
- **Support:** there is deliberately no support email or contact page. People reach their data through the in-app download and delete.

## Still open

### Needs you
- [ ] Verify the Docker images, compose files and Caddy by running them end to end on the server; the deployed stack works but the monitoring profile and the multi-node Redis setup were never run.
- [ ] Run CI on GitHub once; it has never run and the first run may need small fixes (the e2e job now needs `ADMIN_EMAILS` and the rate-limit variables, already added).
- [ ] Google and Apple sign-in with real credentials (written, never tried against the real services).
- [ ] A lawyer's review of the Privacy Policy and Terms (plain-language drafts).
- [ ] Hindi review by a native speaker; the text was written by the assistant.
- [ ] Wallet and real-money payments, receipts, refunds (needs a payment provider and legal advice).
- [ ] Firebase push notifications (needs a Firebase project).

### Product features not built
- [ ] Notifications centre (in-app, saved) and admin push.
- [ ] Referral rewards with abuse protection.
- [ ] Ranked mode with skill-based matchmaking (Elo/Glicko), leaderboards by period or country.
- [ ] Team mode (2v2), custom rules.
- [ ] Direct messages, recent players, voice chat.
- [ ] Delayed spectator view (so watchers cannot help a player), shareable replay links.
- [ ] Tournament templates that launch themselves on a schedule (today an admin launches them).
- [ ] Revenue analytics (there is no revenue yet).
- [ ] The native Android and iOS app (React Native / Expo, reusing `packages/shared`).

### Security and privacy
- [ ] Cookie consent banner and a written data-retention policy.
- [ ] Anti-cheat review: multi-account detection, win-trading in tournaments, chat evidence attached to reports.
- [ ] CAPTCHA on guest and sign-up, Trusted Types, CSP violation reporting.
- [ ] Third-party penetration test and a dependency-update bot.

### Quality and scale
- [ ] Translate the remaining screens (store items, achievements, admin, guides) and add more languages.
- [ ] Screen-reader pass over every screen (modals trap focus, form errors are announced).
- [ ] Kubernetes manifests, autoscaling, managed Redis/Mongo configs, disaster-recovery drill.
- [ ] A 2,000-socket load test on real hardware with several nodes and Redis, published results.
- [ ] Bundle-size and loading-speed budgets.
- [ ] A real-device pass of the sounds (they were written and checked for errors, never listened to).

## Known issues
- `npm audit` reports high advisories in postcss (inside Next's build) and zod 3; fixing needs major upgrades of Next and zod. CI gates on critical only.
- The offline page's service worker was tested with unit tests against stand-ins, and registration was checked in a browser, but a real no-internet launch was not (the test browser could not go offline).
- Token pictures in the centre of the board are small by design of the inset triangles.
- Some games finished before 2026-12-02 have no replay (recording started that day).

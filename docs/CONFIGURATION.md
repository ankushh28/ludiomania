# Configuration

All server settings are environment variables, validated at boot by `apps/server/src/config.ts` (the process exits with a clear message if something is wrong). Empty values (`KEY=` lines copied from `.env.example`) count as unset.

## Server (`apps/server`)

| Variable | Default | Required | Purpose |
|---|---|---|---|
| `NODE_ENV` | `development` | | `production` enables the strict JWT secret rule. |
| `PORT` | `4000` | | HTTP + websocket port. |
| `MONGODB_URI` | | **yes** | MongoDB connection string. |
| `JWT_SECRET` | | **yes** | HS256 signing key, at least 16 chars. In production at least 32 chars and must not start with `change-me`. |
| `CLIENT_ORIGIN` | `http://localhost:3000` | | Allowed CORS / websocket origin (the web app URL). |
| `REDIS_URL` | unset | | Enables multi-node mode (room routing, presence, Socket.IO adapter, shared rate limits). Unset = single node. |
| `NODE_ID` | random per start | recommended with several nodes | Stable node identity (pod/host name). A restarted node with the same id reclaims its own games immediately; otherwise another node adopts them within ~15 s. |
| `DRAIN_SECONDS` | `30` | | On SIGTERM: stop taking new games, wait this long for running games, then save the rest and exit. Set your orchestrator's termination grace period higher than this. |
| `TURN_SECONDS` | `20` | | Turn timer. |
| `RECONNECT_GRACE_SECONDS` | `60` | | How long a disconnected player keeps their seat. |
| `ADMIN_EMAILS` | empty | | Comma-separated emails that get the admin role on sign-up/login. |
| `GOOGLE_CLIENT_ID` | unset | | Enables Google sign-in. |
| `APPLE_CLIENT_ID` | unset | | Enables Apple sign-in (Services ID). |
| `APPLE_REDIRECT_URI` | web origin | | Must match a Return URL on the Apple Services ID. |
| `REQUIRE_STAFF_2FA` | `false` | | `true`: admin/moderator routes only accept sessions opened with email + password + a two-factor code. Staff must first turn on 2FA on their profile, then sign in again. |
| `AUTH_RATE_LIMIT`, `LOGIN_RATE_LIMIT`, `REGISTER_RATE_LIMIT` | 60 / 30 / 10 | | Per-IP limits for all sign-in requests (per 15 min), password log-ins (per 15 min) and sign-ups (per hour). Leave unset in production; the end-to-end test run raises them because it creates many accounts from one address. |
| `RESEND_API_KEY` | unset | | API key from https://resend.com. Turns on password-reset and email-confirmation emails. Unset = those features are off and the "Forgot password" link is hidden. |
| `MAIL_FROM` | unset | | Sender, e.g. `Ludomania <noreply@ludomania.in>`. The domain must be verified in Resend. Required when `RESEND_API_KEY` is set. |
| `COOKIE_AUTH` | `false` | recommended in production | `true`: the session lives in an httpOnly cookie (`ludo_session`) and the login response carries only the placeholder `cookie`, so page scripts never see a token. Requires the web app and API on the same site (e.g. `app.example.com` + `api.example.com`; set `COOKIE_DOMAIN=.example.com` if the cookie must be shared). Browsers drop the cookie over plain http in production (it is `Secure`). |
| `COOKIE_SAMESITE` | `lax` | | `lax`, `strict` or `none`. `none` is needed only if web and API are on unrelated sites, and forces `Secure`. |
| `COOKIE_DOMAIN` | unset | | Optional cookie domain. |
| `METRICS_TOKEN` | unset | | If set (min 16 chars), `/metrics` requires `Authorization: Bearer <token>`. |
| `LOG_LEVEL` | `info` | | `fatal` … `trace`, `silent`. |

### Secrets from files (Docker / Kubernetes secrets)

Any variable above can be supplied as `NAME_FILE=/path/to/file`; the file's contents (trailing newline trimmed) become the value. Setting both `NAME` and `NAME_FILE` is an error. Example for Docker Compose:

```yaml
services:
  server:
    environment:
      JWT_SECRET_FILE: /run/secrets/jwt_secret
      MONGODB_URI_FILE: /run/secrets/mongodb_uri
    secrets: [jwt_secret, mongodb_uri]
secrets:
  jwt_secret: { file: ./secrets/jwt_secret.txt }
  mongodb_uri: { file: ./secrets/mongodb_uri.txt }
```

## Web (`apps/web`)

| Variable | Default | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Server base URL. **Baked in at build time** (a Docker build arg), so rebuild the web image to change it. |

## Endpoints for operators

| Path | Purpose |
|---|---|
| `GET /health` | Liveness: the process is up. |
| `GET /ready` | Readiness: 503 while MongoDB/Redis is down or the node is draining. Point load-balancer checks here. |
| `GET /metrics` | Prometheus metrics (see `deploy/monitoring/`). |
| `POST /api/client-errors` | Browser crash reports (rate limited, counted in `client_errors_total`). |

Every response carries `X-Request-Id`; API errors are `{ "error": message, "code": CODE }` (codes in `apps/server/src/lib/errors.ts`; 500s also include `requestId`).

## Tools

- `npm run check:restart -w @ludo/server`: kills and restarts the real server mid-game and verifies the game resumes (needs `MONGODB_BASE`).
- `API_URL=… GAMES=40 DURATION=30 node apps/server/scripts/loadtest.mjs`: bot-game load test. The auth endpoints allow 60 sign-ups per 15 minutes per IP, so a single machine can drive at most ~60 games per quarter hour.
- `npm run test:coverage`: tests with coverage floors (see each `vitest.config.ts`).
- Monitoring: `docker compose --profile monitoring up` (Prometheus :9090, Grafana :3001); rules in `deploy/monitoring/alerts.yml`, dashboard in `deploy/monitoring/grafana-dashboard.json`.

## Account security

| Endpoint | Purpose |
|---|---|
| `GET /api/auth/security` | Signed-in devices (time, IP, browser, whether 2FA was used) and 2FA status. |
| `DELETE /api/auth/sessions/:sid`, `POST /api/auth/logout-others` | Sign out one or all other devices. |
| `POST /api/auth/password` | Change password (needs the current one); signs out every other device. |
| `POST /api/auth/2fa/setup` / `enable` / `disable` | TOTP setup. `enable` returns 8 one-time recovery codes (shown once, only hashes stored). The secret is stored AES-256-GCM encrypted with a key derived from `JWT_SECRET`, so **changing `JWT_SECRET` also invalidates every stored 2FA secret** (and signs everyone out). |
| `POST /api/auth/login` | Also accepts `totp` or `recoveryCode`; answers `TOTP_REQUIRED` (401) when the account has 2FA and no code was sent. |

Abuse limits: 5 wrong passwords or codes lock an account for 15 minutes (`ACCOUNT_LOCKED`, 429); per IP, 30 password logins per 15 minutes, 10 sign-ups per hour and 60 `/api/auth` calls per 15 minutes. A lock also stops the real owner, which is the usual trade-off; a lock clears itself after 15 minutes.

Roles (`packages/shared/src/permissions.ts`): `moderator` can view stats and users, review reports and ban/unban regular users; `admin` can do everything, including money grants, tournaments, the audit log and changing roles. Guests cannot hold staff roles. Accounts listed in `ADMIN_EMAILS` become admins at sign-in.

## Browser security

- **Web CSP** is built per request in `apps/web/src/middleware.ts`: scripts need the request's nonce (`strict-dynamic` lets them load the Google/Apple SDKs), no `unsafe-inline`/`unsafe-eval` scripts in production, framing and `<base>`/plugins blocked, connections limited to the page, the API (`NEXT_PUBLIC_API_URL`, http + ws) and the sign-in providers. Because of the nonce every page renders per request (no static pages); CDN-cache only `/_next/static`. Behind a reverse proxy, keep the proxy from adding its own CSP header.
- **API CSP** is `default-src 'none'` (it only returns JSON).
- **CSRF**: with bearer tokens there is nothing to forge. In cookie mode, any state-changing request authenticated by the cookie must carry `Origin` equal to `CLIENT_ORIGIN` (else 403 `CSRF_REJECTED`), the cookie is `SameSite=Lax` by default, and websocket handshakes are accepted from that origin only. Non-browser clients should keep using `Authorization: Bearer` (it bypasses the cookie path).
- Existing sessions keep working when you turn `COOKIE_AUTH` on (old localStorage tokens are still sent as bearer); new logins use the cookie. Turning it off signs cookie users out.

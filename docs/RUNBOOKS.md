# Runbooks

Short, copy-and-paste answers for things that go wrong. Commands run on the server (`ssh ec2-user@<ip>`, then `cd ~/ludomania`). First look at what is running:

```bash
docker compose ps
```

```bash
docker compose logs --tail 60 server
```

## The site does not open

1. `docker compose ps`: every service should say `Up` (and `healthy` for server, web, mongo, redis).
2. Something `Restarting`? Read its log: `docker compose logs --tail 60 <service>`.
   - **server**: usually a bad `.env` value (`JWT_SECRET` too short or still `change-me…`, or `MONGODB_URI`). Fix `.env`, then `docker compose up -d --force-recreate server`.
   - **caddy** (no HTTPS): DNS for `@`, `www` and `api` must point at the server's Elastic IP and ports 80 and 443 must be open in the security group.
3. Check from outside: `curl https://api.ludomania.in/ready` should print JSON with `"ok":true`.

## `no space left on device` (builds fail, MongoDB stops)

```bash
df -h /
```

```bash
docker system df
```

Free space, keeping the database volume:

```bash
docker builder prune -af
```

```bash
docker image prune -af
```

Still above 85%? Enlarge the disk: EC2 → Volumes → Modify volume (for example 30 GB), then on the server `sudo growpart /dev/nvme0n1 1` and `sudo xfs_growfs -d /`. Never run `docker system prune --volumes`: it can delete the database.

## Deploy a new version, or go back

```bash
git pull
```

```bash
docker compose up -d --build
```

To go back, find the last good commit with `git log --oneline`, then `git checkout <commit>` and run the build line again. Games in progress are saved every few hundred milliseconds and restored when the server starts; players reconnect on their own.

## Restart without cutting games off

`docker compose stop -t 60 server` (the server stops taking new games, lets running ones finish for up to `DRAIN_SECONDS`, then exits), then `docker compose up -d server`.

## Restore the database from a backup

Backups are written by `deploy/backup.sh` into `~/ludomania/backups`.

```bash
docker compose exec -T mongo mongorestore --archive --gzip --drop < backups/<file>.gz
```

`--drop` replaces what is there. Stop the server first (`docker compose stop server`) and start it again afterwards.

## Password-reset and confirmation emails do not arrive

1. `docker compose logs server | grep -i "email provider"`: a `403` or `422` from Resend almost always means the sending domain is not verified (Resend → Domains) or `MAIL_FROM` uses another domain.
2. No lines at all and no "Forgot password?" link on the site: `RESEND_API_KEY` is empty, so email is switched off by design.
3. After changing `.env` run `docker compose up -d --force-recreate server`.

## A player is locked out

- **Forgot the password**: they use "Forgot password?" on the log-in form (needs email set up, above).
- **Locked after too many tries**: the lock lifts by itself after 15 minutes, and a password reset lifts it at once.
- **Lost the 2FA phone**: they can use one of the recovery codes shown when they turned 2FA on. Without those the account cannot be recovered by design.
- **Banned or suspended** (admin → users): a suspension ends by itself at its end date, at the player's next sign-in.

## Remove a picture, a player or a bad announcement

Admin → users → Ban (with days for a suspension). A profile picture: `POST /api/admin/users/:id/remove-avatar` (moderators can do it from the report flow). Announcements: admin → announcements → Delete. Every one of these is written to the audit log (admin → logs, with CSV export).

## Change a store price or take an item off sale

Admin → store → Edit. This works at once, for new purchases only; items players already own stay theirs. "Undo my changes" restores the built-in price.

## Rotate the JWT secret

Changing `JWT_SECRET` signs everyone out and invalidates 2FA setups started with the old value. Do it only if the secret leaked: put a new random value (`openssl rand -hex 32`) in `.env`, then `docker compose up -d --force-recreate server`.

## The server is slow or players report lag

1. `docker stats --no-stream`: memory near the limit means the instance is too small (`t3.small` is the minimum).
2. `curl -s https://api.ludomania.in/metrics -H "Authorization: Bearer $METRICS_TOKEN"` shows request times and active games.
3. Distance matters: players in India talking to a server in Sydney pay roughly 100 to 150 ms per action. A Mumbai (`ap-south-1`) server removes most of it.

## Search engines

See [SEO.md](SEO.md) for Search Console and sitemap steps. If a private page shows up in search results, check that its path is in `PRIVATE_PREFIXES` in `apps/web/src/middleware.ts` (it then sends `X-Robots-Tag: noindex`).

# HTTP API reference

_Generated from the source by `npm run docs:api`. Do not edit by hand._

Every error is JSON: `{ "error": "human message", "code": "STABLE_CODE" }` (codes in `apps/server/src/lib/errors.ts`). Send the session as
`Authorization: Bearer <token>` (or rely on the session cookie when the server runs with `COOKIE_AUTH=true`).
**Access** column: _public_ needs nothing, _signed in_ needs a session, _staff_ needs a moderator or admin session with the listed permission.

## /api/achievements

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| GET | `/api/achievements` | signed in |  | achievements.ts |

## /api/admin

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| GET | `/api/admin/analytics` | staff | `stats.view` | adminContent.ts |
| DELETE | `/api/admin/announcements/:id` | staff | `announcements.manage` | adminContent.ts |
| GET | `/api/admin/announcements` | staff | `announcements.manage` | adminContent.ts |
| POST | `/api/admin/announcements` | staff | `announcements.manage` | adminContent.ts |
| DELETE | `/api/admin/catalog/:itemId` | staff | `catalog.manage` | adminContent.ts |
| PUT | `/api/admin/catalog/:itemId` | staff | `catalog.manage` | adminContent.ts |
| GET | `/api/admin/catalog` | staff | `catalog.manage` | adminContent.ts |
| GET | `/api/admin/logs/export` | staff | `logs.view` | adminExtra.ts |
| GET | `/api/admin/logs` | staff | `logs.view` | adminExtra.ts |
| GET | `/api/admin/matches` | staff | `matches.view` | adminExtra.ts |
| GET | `/api/admin/me` | staff |  | adminExtra.ts |
| PATCH | `/api/admin/reports/:id` | staff | `reports.review` | admin.ts |
| GET | `/api/admin/reports` | staff | `reports.review` | admin.ts |
| GET | `/api/admin/stats` | staff | `stats.view` | adminExtra.ts |
| POST | `/api/admin/tournament-templates/:id/launch` | staff | `tournaments.manage` | adminContent.ts |
| DELETE | `/api/admin/tournament-templates/:id` | staff | `tournaments.manage` | adminContent.ts |
| GET | `/api/admin/tournament-templates` | staff | `tournaments.manage` | adminContent.ts |
| POST | `/api/admin/tournament-templates` | staff | `tournaments.manage` | adminContent.ts |
| POST | `/api/admin/tournaments/:id/cancel` | staff | `tournaments.manage` | tournaments.ts |
| POST | `/api/admin/tournaments/:id/start` | staff | `tournaments.manage` | tournaments.ts |
| POST | `/api/admin/tournaments` | staff | `tournaments.manage` | tournaments.ts |
| POST | `/api/admin/users/:id/ban` | staff | `users.ban` | adminExtra.ts |
| POST | `/api/admin/users/:id/grant` | staff | `economy.grant` | adminExtra.ts |
| POST | `/api/admin/users/:id/remove-avatar` | staff | `reports.review` | adminExtra.ts |
| POST | `/api/admin/users/:id/role` | staff | `roles.manage` | adminExtra.ts |
| POST | `/api/admin/users/:id/unban` | staff | `users.ban` | admin.ts |
| GET | `/api/admin/users` | staff | `users.list` | adminExtra.ts |

## /api/announcements

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| GET | `/api/announcements` | public |  | adminContent.ts |

## /api/auth

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| POST | `/api/auth/2fa/disable` | signed in |  | auth.ts |
| POST | `/api/auth/2fa/enable` | signed in |  | auth.ts |
| POST | `/api/auth/2fa/setup` | signed in |  | auth.ts |
| POST | `/api/auth/apple` | public |  | auth.ts |
| POST | `/api/auth/forgot` | public |  | authEmail.ts |
| POST | `/api/auth/google` | public |  | auth.ts |
| POST | `/api/auth/guest` | public |  | auth.ts |
| POST | `/api/auth/login` | public |  | auth.ts |
| POST | `/api/auth/logout-others` | signed in |  | auth.ts |
| POST | `/api/auth/logout` | public |  | auth.ts |
| POST | `/api/auth/nonce` | public |  | auth.ts |
| POST | `/api/auth/password` | signed in |  | auth.ts |
| GET | `/api/auth/providers` | public |  | auth.ts |
| POST | `/api/auth/register` | public |  | auth.ts |
| POST | `/api/auth/reset` | public |  | authEmail.ts |
| GET | `/api/auth/security` | signed in |  | auth.ts |
| DELETE | `/api/auth/sessions/:sid` | signed in |  | auth.ts |
| POST | `/api/auth/verify/send` | signed in |  | authEmail.ts |
| POST | `/api/auth/verify` | public |  | authEmail.ts |

## /api/avatars

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| GET | `/api/avatars/:userId` | public |  | avatars.ts |

## /api/friends

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| DELETE | `/api/friends/:userId` | signed in |  | friends.ts |
| DELETE | `/api/friends/blocked/:userId` | signed in |  | friends.ts |
| GET | `/api/friends/blocked` | signed in |  | friends.ts |
| POST | `/api/friends/block` | signed in |  | friends.ts |
| POST | `/api/friends/requests/:id/accept` | signed in |  | friends.ts |
| DELETE | `/api/friends/requests/:id` | signed in |  | friends.ts |
| GET | `/api/friends/requests` | signed in |  | friends.ts |
| POST | `/api/friends/requests` | signed in |  | friends.ts |
| GET | `/api/friends/search` | signed in |  | friends.ts |
| GET | `/api/friends` | signed in |  | friends.ts |

## /api/reports

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| POST | `/api/reports` | public |  | reports.ts |

## /api/rewards

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| POST | `/api/rewards/missions/:id/claim` | signed in |  | rewards.ts |
| GET | `/api/rewards/missions` | signed in |  | rewards.ts |
| GET | `/api/rewards/spin` | signed in |  | rewards.ts |
| POST | `/api/rewards/spin` | signed in |  | rewards.ts |

## /api/store

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| POST | `/api/store/buy` | signed in |  | store.ts |
| POST | `/api/store/equip` | signed in |  | store.ts |
| GET | `/api/store` | signed in |  | store.ts |

## /api/tournaments

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| POST | `/api/tournaments/:id/join` | signed in |  | tournaments.ts |
| POST | `/api/tournaments/:id/leave` | signed in |  | tournaments.ts |
| GET | `/api/tournaments/:id` | signed in |  | tournaments.ts |
| GET | `/api/tournaments` | signed in |  | tournaments.ts |

## /api/users

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| GET | `/api/users/leaderboard` | signed in |  | users.ts |
| POST | `/api/users/me/daily-reward` | signed in |  | users.ts |
| GET | `/api/users/me/matches/:id/replay` | signed in |  | users.ts |
| GET | `/api/users/me/matches` | signed in |  | users.ts |
| GET | `/api/users/me` | signed in |  | users.ts |
| PATCH | `/api/users/me` | signed in |  | users.ts |

## /api/users/me

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| DELETE | `/api/users/me/avatar` | signed in |  | account.ts |
| PUT | `/api/users/me/avatar` | signed in |  | account.ts |
| GET | `/api/users/me/export` | signed in |  | account.ts |
| DELETE | `/api/users/me` | signed in |  | account.ts |

## Service

| Method | Path | Access | Permission | Source |
|---|---|---|---|---|
| GET | `/health` | public |  | app.ts |
| GET | `/metrics` | public |  | app.ts |
| GET | `/ready` | public |  | app.ts |


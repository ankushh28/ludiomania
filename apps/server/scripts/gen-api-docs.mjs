#!/usr/bin/env node
/**
 * Writes docs/API.md (every HTTP route) and docs/SOCKETS.md (every realtime event) from the source code, so the reference cannot drift
 * from what the server really does. Run from the repo root:  npm run docs:api
 *
 * HTTP: each route file is scanned for `xRouter.get('/path', ...)` style calls; the mount point comes from app.ts. A route is marked
 * "staff" when it sits behind the admin gate, with the permission named in its `need('...')` guard.
 * Sockets: ClientToServer and ServerToClient in packages/shared/src/protocol.ts, with their doc comments.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');

// ---------- HTTP ----------
const appSource = read('apps/server/src/app.ts');
/** [mount path, router variable or factory name] pairs from app.ts */
const mounts = [...appSource.matchAll(/app\.use\('(\/api[^']*)'[^;\n]*?\b(\w+Router)\b/g)].map((m) => ({ base: m[1], router: m[2] }));
const FILES = {
  authRouter: ['auth.ts', 'authEmail.ts'], accountRouter: ['account.ts'], avatarsRouter: ['avatars.ts'], announcementsRouter: ['adminContent.ts'],
  usersRouter: ['users.ts'], friendsRouter: ['friends.ts'], storeRouter: ['store.ts'], reportsRouter: ['reports.ts'],
  adminRouter: ['admin.ts', 'adminExtra.ts', 'adminContent.ts', 'tournaments.ts'], achievementsRouter: ['achievements.ts'],
  tournamentsRouter: ['tournaments.ts'], rewardsRouter: ['rewards.ts'],
};
const SIGNED_IN = new Set(['usersRouter', 'friendsRouter', 'storeRouter', 'achievementsRouter', 'tournamentsRouter', 'rewardsRouter', 'accountRouter']);
const ROUTE = /\b(\w+)\.(get|post|put|patch|delete)\(\s*'([^']*)'([^\n]*)/g;

const rows = [];
for (const { base, router } of mounts) {
  for (const file of FILES[router] ?? []) {
    const src = read(`apps/server/src/routes/${file}`);
    // In files that serve two routers, only take the calls that belong to this one.
    const own = router === 'announcementsRouter' ? 'announcementsRouter' : router === 'tournamentsRouter' ? 'tournamentsRouter' : router === 'adminRouter' ? null : router;
    for (const m of src.matchAll(ROUTE)) {
      const [, target, method, path, rest] = m;
      const isAdminFile = router === 'adminRouter';
      if (isAdminFile && !['adminRouter', 'router'].includes(target)) continue;
      if (!isAdminFile && own && target !== own && !(router === 'authRouter' && target === 'router')) continue;
      if (file === 'adminContent.ts' && router === 'adminRouter' && target !== 'router') continue;
      if (file === 'tournaments.ts' && router === 'adminRouter' && target !== 'router') continue;
      const permission = /need\('([\w.]+)'\)/.exec(rest)?.[1];
      const auth = isAdminFile ? 'staff' : /secure\(/.test(rest) || SIGNED_IN.has(router) ? 'signed in' : 'public';
      rows.push({ base, method: method.toUpperCase(), path: path === '/' ? '' : path, auth, permission, file });
    }
  }
}
// A few routes are registered straight on the app.
for (const [, method, path] of appSource.matchAll(/app\.(get|post)\('(\/[^']*)'/g)) rows.push({ base: '', method: method.toUpperCase(), path, auth: 'public', file: 'app.ts' });

const seen = new Set();
const unique = rows.filter((r) => { const k = `${r.method} ${r.base}${r.path}`; if (seen.has(k)) return false; seen.add(k); return true; });
const groups = new Map();
for (const r of unique) groups.set(r.base || 'Service', [...(groups.get(r.base || 'Service') ?? []), r]);

let api = `# HTTP API reference

_Generated from the source by \`npm run docs:api\`. Do not edit by hand._

Every error is JSON: \`{ "error": "human message", "code": "STABLE_CODE" }\` (codes in \`apps/server/src/lib/errors.ts\`). Send the session as
\`Authorization: Bearer <token>\` (or rely on the session cookie when the server runs with \`COOKIE_AUTH=true\`).
**Access** column: _public_ needs nothing, _signed in_ needs a session, _staff_ needs a moderator or admin session with the listed permission.

`;
for (const [base, list] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
  api += `## ${base}\n\n| Method | Path | Access | Permission | Source |\n|---|---|---|---|---|\n`;
  for (const r of list.sort((a, b) => (a.path + a.method).localeCompare(b.path + b.method))) {
    api += `| ${r.method} | \`${base === 'Service' ? '' : base}${r.path}\` | ${r.auth} | ${r.permission ? `\`${r.permission}\`` : ''} | ${r.file} |\n`;
  }
  api += '\n';
}
writeFileSync(join(root, 'docs', 'API.md'), api);

// ---------- sockets ----------
const proto = read('packages/shared/src/protocol.ts');
function events(name) {
  const body = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(proto)?.[1] ?? '';
  const out = [];
  let doc = '';
  for (const line of body.split('\n')) {
    const c = /\/\*\*\s*(.*?)\s*\*\//.exec(line);
    if (c) { doc = c[1]; continue; }
    const m = /^\s*'([\w:]+)':\s*(.*?);?\s*$/.exec(line);
    if (m) { out.push({ name: m[1], signature: m[2], doc }); doc = ''; }
  }
  return out;
}
const table = (list) => `| Event | Payload and reply | What it does |\n|---|---|---|\n${list.map((e) => `| \`${e.name}\` | \`${e.signature.replace(/\|/g, '\\|')}\` | ${e.doc} |`).join('\n')}\n`;
const sockets = `# Realtime (Socket.IO) reference

_Generated from \`packages/shared/src/protocol.ts\` by \`npm run docs:api\`. Do not edit by hand._

Connect to the API origin with \`io(API_URL, { auth: { token }, transports: ['websocket'] })\` (or the session cookie in cookie mode). Client calls take an
optional payload and a callback that receives \`{ ok: true, ... }\` or \`{ ok: false, error }\`. The server never trusts the client: it checks
the turn, the dice phase and every move itself.

## Client to server

${table(events('ClientToServer'))}
## Server to client

${table(events('ServerToClient'))}`;
writeFileSync(join(root, 'docs', 'SOCKETS.md'), sockets);
console.log(`docs/API.md: ${unique.length} routes. docs/SOCKETS.md written.`);

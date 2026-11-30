// End-to-end check that a game survives the server process being killed and restarted.
//   MONGODB_BASE=mongodb://127.0.0.1:27017 node scripts/restart-check.mjs
// Starts the real server twice against a throwaway database (dropped at the end), hard-kills it mid-game, and verifies the
// same game comes back and keeps being played. Runs once with a stable NODE_ID and once with a random one.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mongoose from 'mongoose';
import { io } from 'socket.io-client';

const base = process.env.MONGODB_BASE ?? 'mongodb://127.0.0.1:27017';
const dbName = `ludo-restart-check-${Date.now()}`;
const PORT = Number(process.env.PORT ?? 4311);
const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer(extraEnv) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: serverDir,
    env: {
      ...process.env, MONGODB_URI: `${base}/${dbName}`, JWT_SECRET: 'restart-check-secret-restart-check', PORT: String(PORT),
      CLIENT_ORIGIN: 'http://localhost:3000', TURN_SECONDS: '1', RECONNECT_GRACE_SECONDS: '60', NODE_ENV: 'development', LOG_LEVEL: 'info', ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`server did not start:\n${log.slice(-800)}`)), 60_000);
    const poll = setInterval(() => {
      if (log.includes('server listening')) { clearTimeout(t); clearInterval(poll); resolve({ child, log: () => log }); }
    }, 100);
    child.on('exit', (code) => { clearTimeout(t); clearInterval(poll); reject(new Error(`server exited early (${code}):\n${log.slice(-800)}`)); });
  });
}

const kill = (s) => new Promise((resolve) => { s.child.removeAllListeners('exit'); s.child.once('exit', resolve); s.child.kill('SIGKILL'); });

async function waitFor(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(100); }
  throw new Error(`timed out waiting for ${what}`);
}

async function scenario(label, env) {
  console.log(`\n== ${label}`);
  const s1 = await startServer(env);
  const res = await fetch(`http://localhost:${PORT}/api/auth/guest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then((r) => r.json());
  const sock = io(`http://localhost:${PORT}`, { auth: { token: res.token }, transports: ['websocket'], reconnection: true, reconnectionDelay: 300, reconnectionDelayMax: 1000 });
  let version = -1;
  let room = null;
  sock.on('game:state', (s) => { version = s.version; });
  sock.on('room:update', (v) => { room = v; });
  const ask = (ev, p) => new Promise((r) => (p === undefined ? sock.emit(ev, r) : sock.emit(ev, p, r)));
  await new Promise((r) => sock.on('connect', r));
  const created = await ask('room:create', { maxPlayers: 4, mode: 'classic', isPrivate: true });
  await ask('room:start', { fillWithBots: true });
  await waitFor(() => version >= 8, 30_000, 'the game to make progress');
  const before = version;
  await sleep(600); // let the debounced snapshot reach the database
  console.log(`   game ${created.code} running, version ${before}; killing the server process`);
  await kill(s1);
  version = -1;
  room = null;

  const s2 = await startServer(env);
  console.log('   server restarted; waiting for the client to reconnect');
  await waitFor(() => room && room.code === created.code, 30_000, 'the room to come back');
  if (room.status !== 'playing') throw new Error(`room came back as ${room.status}`);
  await waitFor(() => version >= 0, 10_000, 'the game state to be re-sent');
  const restored = version;
  if (restored < before - 3) throw new Error(`restored an old state: ${restored} vs ${before}`);
  await waitFor(() => version > restored + 1, 30_000, 'the restored game to keep being played');
  console.log(`   OK: restored at version ${restored} (was ${before}) and advanced to ${version}`);

  await ask('room:leave');
  sock.close();
  await kill(s2);
}

let failed = false;
try {
  await scenario('stable NODE_ID (reclaims its own games immediately)', { NODE_ID: 'restart-check-node' });
  await scenario('random node id (adopts the dead node\'s games at boot)', {});
  console.log('\nPASS');
} catch (err) {
  failed = true;
  console.error('\nFAIL:', err.message);
} finally {
  try {
    await mongoose.connect(`${base}/${dbName}`);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  } catch { /* best effort */ }
}
process.exit(failed ? 1 : 0);

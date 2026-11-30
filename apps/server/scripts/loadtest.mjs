// Load test: many simultaneous games, each played by bot-filled rooms, driven by real socket clients.
//   API_URL=http://localhost:4000 GAMES=50 DURATION=30 node scripts/loadtest.mjs
// Each "game" is one guest user who creates a private room, starts it with bots and stays connected, so the server runs the
// full engine + timers + broadcasts for GAMES rooms at once. Reports connect/ack latency percentiles, state-update rate and
// errors. Needs a running server (TURN_SECONDS small makes games move faster). Not a substitute for testing real hardware
// and a real network, but it shows how one node behaves as rooms grow.
import { io } from 'socket.io-client';

const API = process.env.API_URL ?? 'http://localhost:4000';
const GAMES = Number(process.env.GAMES ?? 50);
const DURATION = Number(process.env.DURATION ?? 30);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ackLatency = [];
const connectLatency = [];
let stateEvents = 0;
let errors = 0;
let started = 0;
let finished = 0;

const pct = (arr, p) => (arr.length ? [...arr].sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))] : NaN);

async function runClient(i, stopAt) {
  let token;
  try {
    const r = await fetch(`${API}/api/auth/guest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error(`guest ${r.status}`);
    token = (await r.json()).token;
  } catch { errors++; return; }

  const t0 = performance.now();
  const sock = io(API, { auth: { token }, transports: ['websocket'], reconnection: false });
  const ask = (ev, p) => new Promise((resolve) => {
    const s = performance.now();
    const done = (res) => { ackLatency.push(performance.now() - s); resolve(res); };
    p === undefined ? sock.emit(ev, done) : sock.emit(ev, p, done);
  });
  sock.on('game:state', (s) => { stateEvents++; if (s.winner || s.status === 'finished') finished++; });
  sock.on('connect_error', () => { errors++; });
  try {
    await new Promise((resolve, reject) => { sock.on('connect', resolve); sock.on('connect_error', reject); setTimeout(() => reject(new Error('connect timeout')), 10_000); });
    connectLatency.push(performance.now() - t0);
    const created = await ask('room:create', { maxPlayers: 4, mode: 'classic', isPrivate: true });
    if (created?.error) { errors++; return; }
    const st = await ask('room:start', { fillWithBots: true });
    if (st?.error) { errors++; return; }
    started++;
    while (Date.now() < stopAt) await sleep(500);
    await ask('room:leave');
  } catch { errors++; } finally { sock.close(); }
}

const before = await fetch(`${API}/ready`).then((r) => r.status).catch(() => 0);
if (before !== 200) { console.error(`server at ${API} is not ready (/ready -> ${before})`); process.exit(2); }

console.log(`Running ${GAMES} bot games for ${DURATION}s against ${API}`);
const stopAt = Date.now() + DURATION * 1000;
const t = performance.now();
// Ramp up over ~2s so we measure steady state rather than a thundering herd.
await Promise.all(Array.from({ length: GAMES }, async (_, i) => { await sleep((i / GAMES) * 2000); await runClient(i, stopAt); }));
const secs = (performance.now() - t) / 1000;

const metrics = await fetch(`${API}/metrics`, { headers: process.env.METRICS_TOKEN ? { authorization: `Bearer ${process.env.METRICS_TOKEN}` } : {} }).then((r) => (r.ok ? r.text() : '')).catch(() => '');
const gauge = (name) => Number(new RegExp(`^${name} (\\S+)`, 'm').exec(metrics)?.[1] ?? NaN);

const f = (n) => (Number.isFinite(n) ? n.toFixed(1) : 'n/a');
console.log('\n--- results ---');
console.log(`games started:        ${started}/${GAMES}`);
console.log(`errors:               ${errors}`);
console.log(`connect latency ms:   p50 ${f(pct(connectLatency, 50))}  p95 ${f(pct(connectLatency, 95))}  max ${f(pct(connectLatency, 100))}`);
console.log(`ack latency ms:       p50 ${f(pct(ackLatency, 50))}  p95 ${f(pct(ackLatency, 95))}  max ${f(pct(ackLatency, 100))}`);
console.log(`game:state events:    ${stateEvents} (${f(stateEvents / secs)}/s received)`);
console.log(`games finished:       ${finished}`);
console.log(`server cpu seconds:   ${f(gauge('process_cpu_user_seconds_total') + gauge('process_cpu_system_seconds_total'))}`);
console.log(`server rss MB:        ${f(gauge('process_resident_memory_bytes') / 1048576)}`);
process.exit(errors > GAMES * 0.02 || started < GAMES * 0.98 ? 1 : 0);

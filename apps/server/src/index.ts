import http from 'node:http';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import mongoose from 'mongoose';
import RedisStore from 'rate-limit-redis';
import { config } from './config';
import { createApp } from './app';
import { createResendMailer } from './lib/mailer';
import { dbFriends } from './friends';
import { createRoomSystem } from './gateway';
import { Bus, MemoryBus, RedisBus, RedisClientLike } from './lib/bus';
import { useCacheBus } from './lib/cache';
import { Leader } from './lib/leader';
import { logger } from './lib/logger';
import { GamePersistence, MongoSnapshotStore } from './lib/persistence';
import { BusPresence, LocalPresence, notify, presence } from './lib/presence';
import { recordResult } from './results';
import { attachSockets, dbAuthenticator } from './sockets';
import { TournamentService, tournamentRef } from './tournaments';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  await mongoose.connect(config.MONGODB_URI);

  /** Identifies this node in the cluster directory, RPC and game snapshots. Set NODE_ID to keep it stable across restarts. */
  const nodeId = config.NODE_ID ?? `${os.hostname()}-${process.pid}-${randomUUID().slice(0, 6)}`;

  // Redis is optional: without it everything runs in this process exactly as a single node.
  const redis = config.REDIS_URL ? new Redis(config.REDIS_URL, { maxRetriesPerRequest: 3 }) : null;
  const busSub = redis?.duplicate();
  const adapterSub = redis?.duplicate();
  const bus: Bus = redis && busSub ? new RedisBus(redis as unknown as RedisClientLike, busSub as unknown as RedisClientLike) : new MemoryBus();
  useCacheBus(bus);
  presence.use(redis ? new BusPresence(bus, nodeId) : new LocalPresence());
  presence.start();

  let draining = false;
  const cookieAuth = config.COOKIE_AUTH
    ? { origin: new URL(config.CLIENT_ORIGIN).origin, sameSite: config.COOKIE_SAMESITE, secure: config.NODE_ENV === 'production' || config.COOKIE_SAMESITE === 'none', domain: config.COOKIE_DOMAIN }
    : undefined;
  const app = createApp(config.CLIENT_ORIGIN, {
    mailer: config.RESEND_API_KEY && config.MAIL_FROM ? createResendMailer(config.RESEND_API_KEY, config.MAIL_FROM) : undefined,
    cookieAuth,
    authLimit: config.AUTH_RATE_LIMIT,
    loginLimit: config.LOGIN_RATE_LIMIT,
    registerLimit: config.REGISTER_RATE_LIMIT,
    metricsToken: config.METRICS_TOKEN,
    // Not ready while draining: load balancers stop sending new traffic here while running games finish.
    readiness: async () => !draining && mongoose.connection.readyState === 1 && (!redis || (await redis.ping()) === 'PONG'),
    rateLimitStore: redis
      ? (prefix) => new RedisStore({ sendCommand: (...args: string[]) => redis.call(args[0], ...args.slice(1)) as Promise<never>, prefix }) as never
      : undefined,
  });
  const server = http.createServer(app);

  const snapshotStore = new MongoSnapshotStore();
  let persistence!: GamePersistence;
  let io!: ReturnType<typeof attachSockets>;
  const system = createRoomSystem(
    { toRoom: (code, event, payload) => (io.to(code) as unknown as { emit: (e: string, p?: unknown) => void }).emit(event, payload) },
    {
      turnSeconds: config.TURN_SECONDS,
      graceSeconds: config.RECONNECT_GRACE_SECONDS,
      botDelayMs: 800,
      quickFillMs: 10_000,
      onPersist: (code, snap) => persistence.queue(code, snap),
      onFinish: (g) => {
        recordResult(g).catch((err) => logger.error({ err }, 'failed to record result'));
        tournamentRef.current?.onGameFinished(g).catch((err) => logger.error({ err }, 'tournament result failed'));
      },
    },
    bus,
    nodeId,
  );
  io = attachSockets(server, system.gateway, config.CLIENT_ORIGIN, dbAuthenticator, dbFriends, {
    cookieAuth,
    adapter: redis && adapterSub ? (createAdapter(redis, adapterSub) as never) : undefined,
  });
  const toUser = (id: string) => io.to(`user:${id}`) as unknown as { emit: (e: string, p?: unknown) => void };
  notify.setEmitter((id, event, payload) => toUser(id).emit(event, payload));
  notify.setKicker((id) => {
    system.gateway.leave(id).catch((err) => logger.error({ err }, 'kick: leave failed'));
    io.in(`user:${id}`).disconnectSockets(true); // reaches sockets on every node through the adapter
  });

  const metrics = app.locals.metrics as import('./lib/metrics').Metrics;
  metrics.gauge('ludo_rooms_active', 'Rooms owned by this node', () => system.rooms.stats().rooms);
  metrics.gauge('ludo_games_in_progress', 'Games being played on this node', () => system.rooms.stats().playing);
  metrics.gauge('ludo_sockets_connected', 'Open websocket connections on this node', () => io.engine.clientsCount);
  metrics.gauge('ludo_users_online', 'Users online across the cluster', () => presence.count());
  metrics.gauge('ludo_draining', '1 while this node is shutting down gracefully', () => (draining ? 1 : 0));

  await system.rpc.start();
  system.gateway.beginHeartbeat();

  // A room is alive if some node still registers it. Games saved by a dead node are adopted by a live one.
  const registered = async (code: string) => (await bus.get(`room:${code}`)) !== null;
  persistence = new GamePersistence(snapshotStore, system.rooms, registered, nodeId);
  await persistence.restoreMine(); // games this node id was running before it stopped
  await persistence.adoptOrphans(); // games whose node is gone (on a single node: all leftovers from the last run)
  persistence.start();

  tournamentRef.current = new TournamentService(
    {
      isPlaying: (id) => system.gateway.isPlaying(id),
      leave: (id) => system.gateway.leave(id),
      createFixed: (u, m, t) => system.rooms.createFixed(u, m, t),
      roomAlive: async (code) => (await registered(code)) || (await snapshotStore.has(code)),
    },
    { leader: new Leader(bus, nodeId), rpc: system.rpc },
  );
  await tournamentRef.current.startScheduler();

  server.listen(config.PORT, () => logger.info({ nodeId, redis: !!redis, gamesRestored: system.rooms.stats().playing }, `server listening on :${config.PORT}`));

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    draining = true;
    system.rooms.setDraining(true);
    logger.info({ signal, playing: system.rooms.stats().playing, drainSeconds: config.DRAIN_SECONDS }, 'draining: no new games, waiting for games in progress');
    await tournamentRef.current?.stop().catch(() => undefined); // gives up the scheduler lease so another node takes over
    const deadline = Date.now() + config.DRAIN_SECONDS * 1000;
    while (system.rooms.stats().playing > 0 && Date.now() < deadline) await sleep(500);
    const unfinished = system.rooms.stats().playing;
    // Anything still running is saved below and resumes on the next start or on another node, so nothing is lost.
    logger.info({ unfinished }, 'shutting down');
    system.rooms.shutdown(); // keeps snapshots
    await persistence.stop(); // writes the final state of every game
    presence.stop();
    await system.gateway.stop().catch(() => undefined);
    await system.rpc.stop();
    io.close();
    server.close();
    await bus.close().catch(() => undefined);
    adapterSub?.disconnect();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop('SIGTERM'));
  process.on('SIGINT', () => void stop('SIGINT'));
}

// A broken process state is worse than a restart: games are snapshotted, so the orchestrator restarting us loses nothing.
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception');
  process.exit(1);
});
process.on('unhandledRejection', (err) => {
  logger.fatal({ err }, 'unhandled rejection');
  process.exit(1);
});

main().catch((err) => {
  logger.fatal({ err }, 'failed to start');
  process.exit(1);
});

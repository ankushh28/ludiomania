import type { Server as HttpServer } from 'node:http';
import { Server, Socket } from 'socket.io';
import { z } from 'zod';
import type { Ack, ClientToServer, Equipped, ServerToClient } from '@ludo/shared';
import { DEFAULT_EQUIPPED } from '@ludo/shared';
import type { RoomPort, Snapshot } from './gateway';
import { logger } from './lib/logger';
import { RoomError } from './rooms';
import { authenticate } from './routes/users';
import { handshakeToken } from './lib/cookies';
import { HttpError } from './lib/errors';
import { presence } from './lib/presence';
import type { FriendsPort } from './friends';

export interface SocketUser {
  id: string;
  name: string;
  avatar: string;
  equipped?: Equipped;
}

interface SocketData { user: SocketUser; spectating?: string }
export type LudoSocket = Socket<ClientToServer, ServerToClient, object, SocketData>;

export interface Authenticator {
  (token: string | undefined): Promise<SocketUser>;
}

export const dbAuthenticator: Authenticator = async (token) => {
  const u = await authenticate(token);
  const e = u.equipped;
  return {
    id: String(u._id), name: u.name, avatar: u.avatar ?? 'avatar-1',
    equipped: {
      boardTheme: e?.boardTheme ?? DEFAULT_EQUIPPED.boardTheme, diceSkin: e?.diceSkin ?? DEFAULT_EQUIPPED.diceSkin,
      tokenSkin: e?.tokenSkin ?? DEFAULT_EQUIPPED.tokenSkin, frame: e?.frame ?? DEFAULT_EQUIPPED.frame,
    },
  };
};

const mode = z.enum(['classic', 'master']);
const schemas = {
  create: z.object({ maxPlayers: z.number().int().min(2).max(4), mode, isPrivate: z.boolean() }),
  code: z.object({ code: z.string().trim().min(4).max(8) }),
  quick: z.object({ maxPlayers: z.number().int().min(2).max(4), mode }),
  start: z.object({ fillWithBots: z.boolean() }),
  move: z.object({ token: z.number().int().min(0).max(3) }),
  invite: z.object({ userId: z.string().min(1).max(64) }),
  chat: z.object({ text: z.string().min(1).max(200), emoji: z.boolean().optional() }),
};

/** Max 30 actions per 5s per socket. */
function allow(bucket: number[]): boolean {
  const now = Date.now();
  while (bucket.length && now - bucket[0] > 5000) bucket.shift();
  if (bucket.length >= 30) return false;
  bucket.push(now);
  return true;
}

export interface SocketOptions {
  /** Cookie-session mode: handshakes without an explicit token use the session cookie (from the web app's origin only). */
  cookieAuth?: import('./lib/cookies').CookieAuth;
  /** Socket.IO adapter constructor (e.g. the Redis adapter) so events reach sockets on every node. */
  adapter?: ConstructorParameters<typeof Server>[1] extends infer O ? (O extends { adapter?: infer A } ? A : never) : never;
}

export function attachSockets(
  http: HttpServer, rooms: RoomPort, origin: string, authenticator: Authenticator, friends: FriendsPort, options: SocketOptions = {},
) {
  const io = new Server<ClientToServer, ServerToClient, object, SocketData>(http, {
    cors: { origin, credentials: true },
    pingInterval: 10_000,
    pingTimeout: 8_000,
    maxHttpBufferSize: 10_000,
    adapter: options.adapter,
  });

  io.use(async (socket, next) => {
    try {
      const token = handshakeToken(socket.handshake.auth, socket.handshake.headers, options.cookieAuth);
      socket.data.user = await authenticator(token);
      next();
    } catch (e) {
      next(new Error(e instanceof HttpError ? e.message : 'Unauthorized'));
    }
  });

  const tellFriends = (userId: string, online: boolean) =>
    friends.friendIds(userId)
      .then((ids) => ids.forEach((f) => io.to(`user:${f}`).emit('friends:presence', { userId, online })))
      .catch(() => undefined);

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const bucket: number[] = [];
    const lastInvite = new Map<string, number>();

    /** Puts this socket into the room's channel and sends the current state. */
    const enter = (snap: Snapshot) => {
      void socket.join(snap.code);
      socket.emit('room:update', snap.view);
      if (snap.game) socket.emit('game:state', snap.game);
    };

    /** Wraps a handler: rate limit, validation, typed ack, error mapping. */
    const handle =
      <T>(parse: (v: unknown) => T, fn: (p: T) => Promise<Partial<object> | void> | Partial<object> | void) =>
      (raw: unknown, cb?: unknown) => {
        const ack = (typeof raw === 'function' ? raw : cb) as ((r: Ack<object>) => void) | undefined;
        const send = (r: Ack<object>) => typeof ack === 'function' && ack(r);
        if (!allow(bucket)) return send({ ok: false, error: 'Too many requests' });
        void (async () => {
          try {
            const payload = parse(typeof raw === 'function' ? undefined : raw);
            send({ ok: true, ...((await fn(payload)) ?? {}) });
          } catch (e) {
            if (e instanceof z.ZodError) return send({ ok: false, error: 'Invalid request' });
            if (e instanceof RoomError) return send({ ok: false, error: e.message });
            logger.error({ err: e }, 'socket handler failed');
            send({ ok: false, error: 'Internal error' });
          }
        })();
      };
    const none = () => undefined;
    const on = <E extends keyof ClientToServer>(event: E, handler: unknown) => socket.on(event, handler as never);

    on('room:create', handle(schemas.create.parse, async (p) => {
      const code = await rooms.create(user, p);
      void socket.join(code);
      return { code };
    }));
    on('room:join', handle(schemas.code.parse, async (p) => {
      enter(await rooms.join(user, p.code));
    }));
    on('room:spectate', handle(schemas.code.parse, async (p) => {
      const snap = await rooms.spectate(user, p.code);
      socket.data.spectating = snap.code;
      enter(snap);
    }));
    on('room:quick', handle(schemas.quick.parse, async (p) => {
      const code = await rooms.quick(user, p);
      void socket.join(code);
      return { code };
    }));
    on('games:live', handle(none, async () => ({ games: await rooms.liveGames() })));
    on('room:practice', handle(schemas.quick.parse, async (p) => {
      const snap = await rooms.practice(user, p);
      enter(snap);
      return { code: snap.code };
    }));
    on('room:addBot', handle(none, () => rooms.addBot(user.id)));
    on('room:start', handle(schemas.start.parse, (p) => rooms.start(user.id, p.fillWithBots)));
    on('room:leave', handle(none, async () => {
      const code = await rooms.roomOf(user.id);
      await rooms.leave(user.id);
      if (code) void socket.leave(code);
      if (socket.data.spectating) {
        const watched = socket.data.spectating;
        socket.data.spectating = undefined;
        await rooms.unspectate(user.id, watched);
        void socket.leave(watched);
      }
    }));
    on('game:roll', handle(none, () => rooms.roll(user.id)));
    on('game:move', handle(schemas.move.parse, (p) => rooms.move(user.id, p.token)));
    on('chat:send', handle(schemas.chat.parse, async (p) => {
      await rooms.chat(user, p.text, p.emoji ?? false, socket.data.spectating);
    }));
    socket.on('chat:typing', () => {
      if (!allow(bucket)) return;
      void rooms.roomOf(user.id).then((code) => {
        if (code) socket.to(code).emit('chat:typing', { userId: user.id, name: user.name });
      }).catch(() => undefined);
    });

    socket.on('invite:send', async (raw: unknown, cb?: (r: Ack) => void) => {
      const send = (r: Ack) => typeof cb === 'function' && cb(r);
      if (!allow(bucket)) return send({ ok: false, error: 'Too many requests' });
      try {
        const { userId: target } = schemas.invite.parse(raw);
        const view = await rooms.viewOf(user.id);
        if (!view) throw new RoomError('Create or join a room first');
        if (view.status !== 'waiting') throw new RoomError('The game has already started');
        if (view.members.length >= view.maxPlayers) throw new RoomError('Room is full');
        if (target === user.id || !(await friends.areFriends(user.id, target))) throw new RoomError('You can only invite friends');
        if (await friends.isBlocked(user.id, target)) throw new RoomError('Unable to invite this player');
        if (!(await presence.isOnline(target))) throw new RoomError('Friend is offline');
        if (Date.now() - (lastInvite.get(target) ?? 0) < 10_000) throw new RoomError('Invite already sent, try again shortly');
        lastInvite.set(target, Date.now());
        io.to(`user:${target}`).emit('invite:received', { from: { id: user.id, name: user.name, avatar: user.avatar }, code: view.code, at: Date.now() });
        send({ ok: true });
      } catch (e) {
        if (e instanceof z.ZodError) return send({ ok: false, error: 'Invalid request' });
        if (e instanceof RoomError) return send({ ok: false, error: e.message });
        logger.error({ err: e }, 'invite failed');
        send({ ok: false, error: 'Internal error' });
      }
    });
    socket.on('sync:ping', (cb) => typeof cb === 'function' && cb(Date.now()));

    socket.on('disconnect', () => {
      void (async () => {
        const offline = await presence.disconnect(user.id, socket.id);
        if (socket.data.spectating) await rooms.unspectate(user.id, socket.data.spectating);
        // A reload connects the new socket before the old one's cleanup finishes; don't release a seat that was just reclaimed.
        if (offline && !(await presence.isOnline(user.id))) {
          await rooms.disconnect(user.id);
          await tellFriends(user.id, false);
        }
      })().catch((err) => logger.error({ err }, 'disconnect cleanup failed'));
    });

    // Async start-up: announce presence, then restore a seat held for this player (reconnect after a drop or reload).
    void (async () => {
      await socket.join(`user:${user.id}`);
      if (await presence.connect(user.id, socket.id)) void tellFriends(user.id, true);
      const restored = await rooms.reconnect(user.id);
      if (restored) enter(restored);
    })().catch((err) => logger.error({ err }, 'socket start-up failed'));
  });

  return io;
}

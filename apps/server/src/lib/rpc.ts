import { randomUUID } from 'node:crypto';
import { HttpError } from './errors';
import type { Bus } from './bus';

/** Thrown on the caller when the remote handler failed with a non-domain error. */
export class RemoteError extends Error {}

interface Request { id: string; from: string; method: string; args: unknown[] }
interface Reply { id: string; ok: boolean; result?: unknown; error?: { name: string; message: string; status?: number } }

type Handler = (...args: never[]) => unknown;
type ErrorMapper = (e: { name: string; message: string; status?: number }) => Error | null;

/**
 * Request/response between server nodes over the bus. Calls addressed to this node run directly,
 * so the same code path works with one node or many.
 */
export class Rpc {
  private handlers = new Map<string, Handler>();
  private pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  private unsubs: (() => Promise<void>)[] = [];
  private mappers: ErrorMapper[] = [];

  constructor(private bus: Bus, readonly nodeId: string) {}

  /** Lets domain errors (RoomError, ...) keep their type when they cross nodes. */
  mapErrors(fn: ErrorMapper) {
    this.mappers.push(fn);
  }

  register(method: string, fn: Handler) {
    this.handlers.set(method, fn);
  }

  async start() {
    this.unsubs.push(await this.bus.subscribe(`rpc:${this.nodeId}`, (m) => void this.onRequest(JSON.parse(m) as Request)));
    this.unsubs.push(await this.bus.subscribe(`rpc-reply:${this.nodeId}`, (m) => this.onReply(JSON.parse(m) as Reply)));
  }

  async stop() {
    for (const u of this.unsubs) await u();
    this.unsubs = [];
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new RemoteError('RPC stopped')); }
    this.pending.clear();
  }

  private errorOf(e: unknown): NonNullable<Reply['error']> {
    const err = e as { name?: string; message?: string; status?: number };
    return { name: err.name ?? 'Error', message: err.message ?? 'Error', status: err.status };
  }

  private async onRequest(req: Request) {
    const reply: Reply = { id: req.id, ok: true };
    try {
      const fn = this.handlers.get(req.method);
      if (!fn) throw new RemoteError(`Unknown method ${req.method}`);
      reply.result = await (fn as (...a: unknown[]) => unknown)(...req.args);
    } catch (e) {
      reply.ok = false;
      reply.error = this.errorOf(e);
    }
    await this.bus.publish(`rpc-reply:${req.from}`, JSON.stringify(reply));
  }

  private onReply(reply: Reply) {
    const p = this.pending.get(reply.id);
    if (!p) return;
    this.pending.delete(reply.id);
    clearTimeout(p.timer);
    if (reply.ok) p.resolve(reply.result);
    else p.reject(this.revive(reply.error!));
  }

  private revive(e: NonNullable<Reply['error']>): Error {
    for (const m of this.mappers) {
      const mapped = m(e);
      if (mapped) return mapped;
    }
    if (e.name === 'HttpError' && e.status) return new HttpError(e.status, e.message);
    return new RemoteError(e.message);
  }

  async call<T = unknown>(target: string, method: string, args: unknown[] = [], timeoutMs = 5000): Promise<T> {
    if (target === this.nodeId) {
      const fn = this.handlers.get(method);
      if (!fn) throw new RemoteError(`Unknown method ${method}`);
      // Round-trip through JSON like a remote call would, so local and remote behave identically.
      const out = await (fn as (...a: unknown[]) => unknown)(...(JSON.parse(JSON.stringify(args)) as unknown[]));
      return (out === undefined ? undefined : JSON.parse(JSON.stringify(out))) as T;
    }
    const id = randomUUID();
    const req: Request = { id, from: this.nodeId, method, args };
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new RemoteError(`Node ${target} did not respond`));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      this.bus.publish(`rpc:${target}`, JSON.stringify(req)).catch((e) => {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e as Error);
      });
    });
  }
}

import { logger } from './logger';
import { GameSnapshotModel } from '../models/GameSnapshot';
import type { RoomSnapshot } from '../rooms';

export interface SnapshotRecord {
  code: string;
  owner: string;
  /** Version stamp used for compare-and-set claims. */
  stamp: number;
  snapshot: RoomSnapshot;
}

export interface SnapshotStore {
  /** Saves a game's snapshot. Resolves false (and writes nothing) when another node owns this game now. */
  save(rec: { code: string; owner: string; snapshot: RoomSnapshot }): Promise<boolean>;
  remove(code: string): Promise<void>;
  has(code: string): Promise<boolean>;
  ownedBy(owner: string): Promise<SnapshotRecord[]>;
  /** Snapshots owned by some other node. The caller decides which owners are gone. */
  listForeign(me: string): Promise<SnapshotRecord[]>;
  /** Takes over a snapshot only if nobody changed it since we read it. Resolves true for exactly one caller. */
  claim(rec: SnapshotRecord, me: string): Promise<boolean>;
}

export class MemorySnapshotStore implements SnapshotStore {
  private rows = new Map<string, SnapshotRecord>();
  private clock = 0;
  async save({ code, owner, snapshot }: { code: string; owner: string; snapshot: RoomSnapshot }) {
    const cur = this.rows.get(code);
    if (cur && cur.owner !== owner) return false;
    this.rows.set(code, { code, owner, snapshot: structuredClone(snapshot), stamp: ++this.clock });
    return true;
  }
  async remove(code: string) { this.rows.delete(code); }
  async has(code: string) { return this.rows.has(code); }
  async ownedBy(owner: string) { return [...this.rows.values()].filter((r) => r.owner === owner).map((r) => structuredClone(r)); }
  async listForeign(me: string) { return [...this.rows.values()].filter((r) => r.owner !== me).map((r) => structuredClone(r)); }
  async claim(rec: SnapshotRecord, me: string) {
    const cur = this.rows.get(rec.code);
    if (!cur || cur.owner !== rec.owner || cur.stamp !== rec.stamp) return false;
    cur.owner = me;
    return true;
  }
}

export class MongoSnapshotStore implements SnapshotStore {
  private toRecord = (d: { code: string; owner: string; snapshot: unknown; updatedAt?: Date }): SnapshotRecord => ({
    code: d.code, owner: d.owner, snapshot: d.snapshot as RoomSnapshot, stamp: d.updatedAt?.getTime() ?? 0,
  });
  async save({ code, owner, snapshot }: { code: string; owner: string; snapshot: RoomSnapshot }) {
    const upd = await GameSnapshotModel.updateOne({ code, owner }, { $set: { snapshot, updatedAt: new Date() } });
    if (upd.matchedCount === 1) return true;
    try {
      await GameSnapshotModel.create({ code, owner, snapshot, updatedAt: new Date() });
      return true;
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return false; // the row exists and belongs to another node
      throw err;
    }
  }
  async remove(code: string) { await GameSnapshotModel.deleteOne({ code }); }
  async has(code: string) { return !!(await GameSnapshotModel.exists({ code })); }
  async ownedBy(owner: string) { return (await GameSnapshotModel.find({ owner }).limit(5000).lean()).map(this.toRecord); }
  async listForeign(me: string) { return (await GameSnapshotModel.find({ owner: { $ne: me } }).limit(500).lean()).map(this.toRecord); }
  async claim(rec: SnapshotRecord, me: string) {
    const r = await GameSnapshotModel.updateOne({ code: rec.code, owner: rec.owner, updatedAt: new Date(rec.stamp) }, { $set: { owner: me } });
    return r.modifiedCount === 1;
  }
}

interface Restorer {
  restore(snap: RoomSnapshot): string | null;
  /** Drops a local copy of a game another node has taken over (silently: no events, no membership changes). */
  forget?(code: string): void;
}

/**
 * Keeps a durable copy of every game in progress and brings games back after a restart or a node crash.
 * - `queue` is called on every state change; saves are coalesced (latest wins) so a busy game costs a few writes a second.
 * - `restoreMine` runs at boot and restores the games this node id owned before it stopped (use a stable NODE_ID).
 * - `adoptOrphans` runs periodically and adopts games whose owner is gone (`isAlive` false), one winner per game.
 */
export class GamePersistence {
  private pending = new Map<string, RoomSnapshot | null>();
  private timer?: NodeJS.Timeout;
  private adoptTimer?: NodeJS.Timeout;
  private inFlight: Promise<void> = Promise.resolve();

  constructor(
    private store: SnapshotStore,
    private rooms: Restorer,
    private isAlive: (code: string) => Promise<boolean>,
    private nodeId: string,
    private debounceMs = 250,
  ) {}

  queue(code: string, snapshot: RoomSnapshot | null) {
    this.pending.set(code, snapshot);
    if (!this.timer) this.timer = setTimeout(() => { this.timer = undefined; void this.flush(); }, this.debounceMs);
  }

  /** Writes everything queued so far. Safe to call repeatedly; failures are logged, never thrown into gameplay. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const batch = [...this.pending.entries()];
    this.pending.clear();
    this.inFlight = this.inFlight.then(async () => {
      await Promise.all(batch.map(async ([code, snap]) => {
        try {
          if (snap) {
            const ok = await this.store.save({ code, owner: this.nodeId, snapshot: snap });
            if (!ok) {
              logger.warn({ code }, 'another node owns this game now; dropping the local copy');
              this.rooms.forget?.(code);
            }
          } else await this.store.remove(code);
        } catch (err) {
          logger.error({ err, code }, 'failed to persist game snapshot');
        }
      }));
    });
    return this.inFlight;
  }

  async restoreMine(): Promise<number> {
    let n = 0;
    for (const rec of await this.store.ownedBy(this.nodeId)) {
      if (this.rooms.restore(rec.snapshot)) n++;
    }
    if (n) logger.info({ restored: n }, 'restored games after restart');
    return n;
  }

  async adoptOrphans(): Promise<number> {
    let n = 0;
    for (const rec of await this.store.listForeign(this.nodeId)) {
      if (await this.isAlive(rec.code)) continue;
      if (!(await this.store.claim(rec, this.nodeId))) continue; // another node got there first
      if (this.rooms.restore(rec.snapshot)) n++;
    }
    if (n) logger.info({ adopted: n }, 'adopted games from a node that went away');
    return n;
  }

  start(intervalMs = 15_000) {
    this.adoptTimer = setInterval(() => void this.adoptOrphans().catch((err) => logger.error({ err }, 'orphan adoption failed')), intervalMs);
    this.adoptTimer.unref?.();
  }

  async stop() {
    clearInterval(this.adoptTimer);
    await this.flush();
  }
}

import type { Bus } from './bus';

/**
 * Lease-based leader election: whoever holds an expiring key is the leader. The leader renews the
 * lease on every check; if it stops (crash, partition) the lease expires and another node takes over.
 * Used for singleton work such as the tournament scheduler.
 */
export class Leader {
  constructor(private bus: Bus, private nodeId: string, private key = 'leader:tournaments', private ttlMs = 15_000) {}

  /** Acquires or renews the lease. Resolves true when this node is the leader. */
  async check(): Promise<boolean> {
    const current = await this.bus.get(this.key);
    if (current === this.nodeId) {
      await this.bus.set(this.key, this.nodeId, { px: this.ttlMs });
      return true;
    }
    if (current) return false;
    return this.bus.set(this.key, this.nodeId, { px: this.ttlMs, nx: true });
  }

  async leaderId(): Promise<string | undefined> {
    return (await this.bus.get(this.key)) ?? undefined;
  }

  async release(): Promise<void> {
    if ((await this.bus.get(this.key)) === this.nodeId) await this.bus.del(this.key);
  }
}

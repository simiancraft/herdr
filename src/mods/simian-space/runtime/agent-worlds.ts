import type { AsyncContext, Context } from 'gpui-kit';
import { readAgentRoster } from '../io/agent-roster.ts';
import { SvgPlanetAssetStore } from '../io/svg-planet-assets.ts';
import { type AgentIdentity, agentIdentity, agentWorldFor } from '../model/body/agent-worlds.ts';
import type { Body } from '../model/types.ts';

import { AgentTurning } from './agent-turning.ts';

interface Request {
  identity: AgentIdentity;
  share: number | null;
  size: 32 | 96 | 256;
}

/** Queue only visible cards and their helpers. Generate outside the render callback. */
export class AgentWorlds {
  private readonly store = new SvgPlanetAssetStore();
  readonly turning = new AgentTurning(this.store);
  private readonly pending = new Map<string, Request>();
  private readonly paths = new Map<string, string>();
  private roster: readonly AgentIdentity[] | null = null;
  private loading = false;
  private closed = false;

  identity(body: Body) {
    return agentIdentity(body, this.roster ?? []);
  }

  private lastBodies: ReadonlyMap<string, Body> = new Map();
  sync(bodies: ReadonlyMap<string, Body>) {
    if (this.lastBodies === bodies) return;
    const old = this.lastBodies;
    this.lastBodies = bodies;
    this.turning.prune((id) => {
      const body = bodies.get(id);
      const before = old.get(id);
      return (
        !!body &&
        !!before &&
        body.createdMs === before.createdMs &&
        this.stamp(body) === this.stamp(before)
      );
    });
  }
  private stamp(body: Body) {
    const identity = this.identity(body);
    const { contextUsed: u, contextCapacity: c } = body;
    return JSON.stringify([
      identity.provider,
      identity.model,
      u !== null && u >= 0 && c !== null && c > 0 ? Math.round(8 * Math.min(1, u / c)) : null,
    ]);
  }

  lookup(body: Body, visible = false, drawn = 96, selected = false, diameter = drawn) {
    const identity = this.identity(body);
    const used = body.contextUsed;
    const capacity = body.contextCapacity;
    const share =
      used !== null && used >= 0 && capacity !== null && capacity > 0
        ? Math.min(1, used / capacity)
        : null;
    const size = (body.role === 'moon' && !selected) || drawn <= 32 ? 32 : drawn >= 256 ? 256 : 96;
    const key = JSON.stringify([
      identity.provider,
      identity.model,
      share === null ? null : Math.round(8 * share),
      size,
    ]);
    const fallbackKey = JSON.stringify([
      identity.provider,
      identity.model,
      share === null ? null : Math.round(8 * share),
      size === 256 ? 96 : 32,
    ]);
    const path = this.paths.get(key) ?? this.paths.get(fallbackKey);
    if (!this.paths.has(key) && this.roster && !this.closed)
      this.pending.set(key, { identity, share, size });
    const motion = visible
      ? this.turning.demand(
          agentWorldFor(identity, share),
          body.role === 'moon' && !selected ? 32 : drawn,
          body.status === 'working',
          body.id,
          selected,
          diameter,
        )
      : undefined;
    return { identity, path: this.turning.still(body.id, diameter) ?? path, motion };
  }

  prepare(cx: Context | AsyncContext): void {
    if (this.loading || this.closed || (this.roster && this.pending.size === 0)) return;
    this.turning.start(cx);
    this.failed = false;
    this.loading = true;
    cx.spawn(async (task) => {
      try {
        if (!this.roster) {
          this.roster = await readAgentRoster().catch(() => []);
          if (!this.closed) task.notify();
        }
        for (const [key, { identity, share, size }] of this.pending) {
          if (this.closed) return;
          const entry = await this.store.ensurePlanetAsset(
            agentWorldFor(identity, share),
            size,
            false,
          );
          this.pending.delete(key);
          if (this.closed) return;
          if (entry) {
            this.paths.set(key, entry.path);
            task.notify();
          }
          await task.sleep(1);
        }
      } catch {
        // Avoid repeated writes on a read-only host. Retry when the screen opens again.
        this.pending.clear();
        this.failed = true;
      } finally {
        this.loading = false;
      }
    });
  }
  private failed = false;
  flush(cx: Context | AsyncContext): void {
    if (!this.failed && this.pending.size) this.prepare(cx);
  }
  close(): void {
    this.closed = true;
    this.turning.close();
    this.pending.clear();
  }
}

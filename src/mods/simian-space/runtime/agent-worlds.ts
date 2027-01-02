import type { AsyncContext, Context } from 'gpui-kit';
import { readAgentRoster } from '../io/agent-roster.ts';
import { SvgPlanetAssetStore } from '../io/svg-planet-assets.ts';
import { type AgentIdentity, agentIdentity, agentWorldFor } from '../model/body/agent-worlds.ts';
import { pictureSize, smallerPicture } from '../model/body/picture-size.ts';
import type { SvgPlanetSizePx } from '../model/body/svg-planet-adapter.ts';
import type { InSight } from '../model/in-sight.ts';
import { remembered } from '../model/remembered.ts';
import type { Body } from '../model/types.ts';

import { AgentTurning } from './agent-turning.ts';

interface Request {
  identity: AgentIdentity;
  share: number | null;
  size: SvgPlanetSizePx;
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

  identity = identityFrom([]);

  // Geometry, palette, and the asset hash depend on the model and cloud
  // level. Keep one definition per variant in the current snapshot only.
  private readonly definitions = new Map<string, ReturnType<typeof agentWorldFor>>();
  private definition(identity: AgentIdentity, share: number | null) {
    const key = worldKey(identity, share);
    const existing = this.definitions.get(key);
    if (existing) return existing;
    const result = agentWorldFor(identity, share);
    this.definitions.set(key, result);
    return result;
  }

  private lastBodies: ReadonlyMap<string, Body> = new Map();
  sync(bodies: ReadonlyMap<string, Body>) {
    if (this.lastBodies === bodies) return;
    const old = this.lastBodies;
    this.lastBodies = bodies;
    if (this.definitions.size) {
      const live = new Set<string>();
      for (const body of bodies.values()) live.add(this.stamp(body));
      for (const key of this.definitions.keys()) if (!live.has(key)) this.definitions.delete(key);
    }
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
    return worldKey(this.identity(body), contextShare(body));
  }

  /** The same pictures for a place that can be scrolled out of view; they turn only while seen. */
  within(inSight: InSight | undefined): Pick<AgentWorlds, 'lookup'> {
    if (inSight === undefined) return this;
    return {
      lookup: (body, visible, drawn, selected, diameter) =>
        this.lookup(body, visible, drawn, selected, diameter, inSight),
    };
  }

  /** The same pictures for a list beside the turning planets: each stays while its planet turns. */
  quiet(): Pick<AgentWorlds, 'lookup'> {
    return {
      lookup: (body, _visible, drawn = 96) => {
        const picture = this.lookup(body, false, drawn);
        const path = this.turning.quiet(body.id, drawn, body.status === 'working');
        return { ...picture, path: path ?? picture.path };
      },
    };
  }

  lookup(
    body: Body,
    visible = false,
    drawn = 96,
    selected = false,
    diameter = drawn,
    inSight?: InSight,
  ) {
    const identity = this.identity(body);
    const share = contextShare(body);
    const size = body.role === 'moon' && !selected ? 32 : pictureSize(drawn);
    const level = share === null ? null : Math.round(8 * share);
    const keyAt = (px: SvgPlanetSizePx) =>
      JSON.stringify([identity.provider, identity.model, level, px]);
    const key = keyAt(size);
    const path = this.paths.get(key) ?? this.paths.get(keyAt(smallerPicture(size)));
    if (!this.paths.has(key) && this.roster && !this.closed)
      this.pending.set(key, { identity, share, size });
    const motion = visible
      ? this.turning.demand(
          this.definition(identity, share),
          body.role === 'moon' && !selected ? 32 : drawn,
          body.status === 'working',
          body.id,
          selected,
          diameter,
          inSight,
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
          this.identity = identityFrom(this.roster);
          if (!this.closed) task.notify();
        }
        for (const [key, { identity, share, size }] of this.pending) {
          if (this.closed) return;
          const entry = await this.store.ensurePlanetAsset(
            this.definition(identity, share),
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

/** A drawing asks for each agent several times. */
function identityFrom(roster: readonly AgentIdentity[]) {
  return remembered((body: Body) => agentIdentity(body, roster));
}

function contextShare({ contextUsed: used, contextCapacity: capacity }: Body) {
  return used !== null && used >= 0 && capacity !== null && capacity > 0
    ? Math.min(1, used / capacity)
    : null;
}

function worldKey(identity: AgentIdentity, share: number | null) {
  return JSON.stringify([
    identity.provider,
    identity.model,
    identity.family,
    identity.label,
    share === null ? null : Math.round(8 * share),
  ]);
}

import type { Camera } from '../nav/state.ts';
import type { Body } from '../types.ts';
import { modelScale } from './orbit-rate.ts';

export function orderedMoons(moons: readonly Body[]) {
  return [...moons].sort((a, b) => priority(a) - priority(b) || byStart(a, b));
}

// Leave a vacant orbit in place until the next arrival. Keep the same
// high-water mark so even losing the outermost moon preserves the scale.
export class MoonRings {
  private readonly tracks = new Map<string, Map<number, string[]>>();
  private page: string | null = null;
  visit(camera: Camera) {
    const next =
      camera.tab !== 'universe'
        ? null
        : camera.scale === 'system'
          ? `system/${camera.systemId}`
          : camera.scale === 'planet'
            ? `planet/${camera.bodyId}`
            : null;
    if (next && next !== this.page) this.tracks.clear();
    this.page = next;
  }
  prune(live: ReadonlyMap<string, Body>) {
    for (const id of this.tracks.keys()) if (!live.get(id)?.moonIds.length) this.tracks.delete(id);
  }
  layout(parent: Body, moons: readonly Body[], frame: number) {
    const limit = Math.max(1, Math.min(6, Math.floor(frame / 30)));
    const shown = orderedMoons(moons).slice(0, limit).sort(byStart);
    const family = this.tracks.get(parent.id) ?? new Map<number, string[]>();
    const prior = family.get(limit);
    const ids = prior?.map((id) => (shown.some((m) => m.id === id) ? id : '')) ?? [];
    for (const m of shown) {
      if (ids.includes(m.id)) continue;
      const free = ids.indexOf('');
      if (free < 0) ids.push(m.id);
      else ids[free] = m.id;
    }
    family.set(limit, ids);
    if (moons.length) this.tracks.set(parent.id, family);
    const pitch = frame / (2 * ids.length + 5);
    const diameter = Math.floor((pitch * 4.4 * modelScale(parent)) / 1.4);
    const ordered = shown.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    const rings = ordered.map((moon) => {
      const slot = ids.indexOf(moon.id);
      const size = Math.max(4, Math.floor((pitch * modelScale(moon)) / 1.4));
      return { moon, size, radius: (slot + 2.9) * pitch, angle: slot * 2.39996323 - Math.PI / 4 };
    });
    return { diameter, rings };
  }
}
function priority(m: Body) {
  return m.status === 'blocked' || m.status === 'error' ? 0 : m.status === 'working' ? 1 : 2;
}
function byStart(a: Body, b: Body) {
  return (a.createdMs ?? Infinity) - (b.createdMs ?? Infinity) || a.id.localeCompare(b.id);
}

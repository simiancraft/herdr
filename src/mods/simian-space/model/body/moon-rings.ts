import type { Camera } from '../nav/state.ts';
import type { Body } from '../types.ts';
import { modelScale } from './orbit-rate.ts';

/** The planet's part of its picture on its own screen. */
const LARGE_PLANET_SHARE = 0.7;
/** The moons there: large enough to be seen and hit, whatever their model. */
const LARGE_MOON_SHARE = 0.043;
const LARGE_MOON_MIN = 22;
/** Rings closer than this look like one. The moons on them may overlap; they start far apart. */
const RING_PITCH_MIN = 6;
const MOST_RINGS = 6;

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
    const { slots, ordered } = this.slots(parent, moons, Math.floor(frame / 30));
    const pitch = frame / (2 * slots + 5);
    const diameter = Math.floor((pitch * 4.4 * modelScale(parent)) / 1.4);
    const rings = ordered.map(({ moon, slot }) => {
      const size = Math.max(4, Math.floor((pitch * modelScale(moon)) / 1.4));
      return { moon, size, radius: (slot + 2.9) * pitch, angle: startAngle(slot) };
    });
    return { diameter, rings };
  }
  /**
   * The rings of a planet's own screen. The planet takes the same place whatever its model and
   * its moons, so it stays where it is when one arrives; the rings share what is left around it.
   */
  around(parent: Body, moons: readonly Body[], frame: number) {
    const diameter = Math.floor(frame * LARGE_PLANET_SHARE);
    const size = Math.max(LARGE_MOON_MIN, Math.round(frame * LARGE_MOON_SHARE));
    const inner = (diameter + size) / 2;
    const room = (frame - size) / 2 - inner;
    const { slots, ordered } = this.slots(parent, moons, Math.floor(room / RING_PITCH_MIN) + 1);
    const rings = ordered.map(({ moon, slot }) => {
      const share = slots === 1 ? 0.5 : slot / (slots - 1);
      return { moon, size, radius: inner + share * room, angle: startAngle(slot) };
    });
    return { diameter, rings };
  }
  private slots(parent: Body, moons: readonly Body[], room: number) {
    const limit = Math.max(1, Math.min(MOST_RINGS, room));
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
    const ordered = shown
      .map((moon) => ({ moon, slot: ids.indexOf(moon.id) }))
      .sort((a, b) => a.slot - b.slot);
    return { slots: ids.length, ordered };
  }
}
// The golden angle: moons beside each other start far apart.
function startAngle(slot: number) {
  return slot * 2.39996323 - Math.PI / 4;
}
function priority(m: Body) {
  return m.status === 'blocked' || m.status === 'error' ? 0 : m.status === 'working' ? 1 : 2;
}
function byStart(a: Body, b: Body) {
  return (a.createdMs ?? Infinity) - (b.createdMs ?? Infinity) || a.id.localeCompare(b.id);
}

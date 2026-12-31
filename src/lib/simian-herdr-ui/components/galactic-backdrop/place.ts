import type { PlaceSkyRecipe } from './skies.ts';

export interface SkyPlace {
  readonly kind: PlaceSkyRecipe['kind'];
  readonly id: string;
  readonly siblings: readonly string[];
  readonly parent?: SkyPlace;
}

/** In a group of 16 each pair differs on at least two axes. Systems share hue. */
export function placeRecipe(place: SkyPlace, choices = new Map<string, number>()): PlaceSkyRecipe {
  const seed = hash(JSON.stringify([place.kind, place.parent?.id, place.id]));
  const parent = place.parent ? placeRecipe(place.parent, choices) : null;
  const slots = parent ? 3 : 16;
  const group = `${opaqueKey(JSON.stringify([place.kind, place.parent?.id]))}.`;
  const key = group + opaqueKey(place.id);
  const saved = choices.get(key);
  const value = saved ?? allocate(place, choices, group, slots, key);
  const slot = value % slots;
  const palette = parent?.palette ?? slot % 4;
  const quadrant = parent ? (parent.quadrant + 1 + slot) % 4 : Math.floor(slot / 4);
  // Knowing any two of palette, quadrant, and orientation recovers the third.
  const orientation = (palette + quadrant) % 4;
  return {
    kind: place.kind,
    seed,
    palette,
    quadrant,
    orientation,
    density: 280 + (seed % 980),
    marker: value < slots ? null : Math.floor(value / slots),
  };
}

export function skyFileName(recipe: PlaceSkyRecipe): string {
  const key = JSON.stringify(recipe);
  return `sky-2-${hash(key).toString(16)}-${hash(key, 0x9747b28c).toString(16)}.svg`;
}

function opaqueKey(value: string): string {
  return (
    hash(value).toString(16).padStart(8, '0') +
    hash(value, 0x9747b28c).toString(16).padStart(8, '0')
  );
}

/** Never move a known neighbor. Reclaim a departed sibling's slot only under pressure. */
function allocate(
  place: SkyPlace,
  choices: Map<string, number>,
  group: string,
  slots: number,
  key: string,
): number {
  const peers = Array.from(new Set([...place.siblings, place.id])).sort();
  const present = new Set(peers.map((id) => group + opaqueKey(id)));
  const retired = new Map<number, string>();
  const used = new Set<number>();
  const departed = new Map<number, string>();
  const numbers = new Set<number>();
  for (const [id, value] of choices) {
    if (!id.startsWith(group)) continue;
    if (value >= slots) {
      if (present.has(id)) numbers.add(Math.floor(value / slots));
      else departed.set(Math.floor(value / slots), id);
    } else {
      used.add(value);
      if (!present.has(id)) retired.set(value, id);
    }
  }
  let nextNumber = slots + 1;
  for (const peer of peers) {
    const id = group + opaqueKey(peer);
    if (choices.has(id)) continue;
    const preferred = hash(JSON.stringify([place.kind, place.parent?.id, peer])) % slots;
    const reclaim = used.size === slots && retired.size > 0;
    let best = -1;
    let slot = preferred;
    for (let i = 0; i < slots; i++) {
      const choice = (preferred + i) % slots;
      if (reclaim ? !retired.has(choice) : used.has(choice)) continue;
      const sameHue = Array.from(used).some((other) => other % 4 === choice % 4);
      const sameCore = Array.from(used).some(
        (other) => Math.floor(other / 4) === Math.floor(choice / 4),
      );
      const score = place.parent ? 0 : (sameHue ? 0 : 2) + (sameCore ? 0 : 1);
      if (score > best) {
        slot = choice;
        best = score;
      }
      if (place.parent || best === 3) break;
    }
    const old = retired.get(slot);
    if (old !== undefined) {
      choices.delete(old);
      retired.delete(slot);
    }
    // A numbered overflow entry can reuse a visual slot, but never another place's number.
    if (best < 0) {
      while (numbers.has(nextNumber)) nextNumber++;
      const former = departed.get(nextNumber);
      if (former !== undefined) choices.delete(former);
      choices.set(id, slots * nextNumber + slot);
      nextNumber++;
    } else {
      choices.set(id, slot);
      used.add(slot);
    }
  }
  return choices.get(key) ?? 0;
}

function hash(text: string, initial = 2166136261): number {
  let value = initial;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value ^ (value >>> 16)) >>> 0;
}

import type { PlaceSkyRecipe } from './skies.ts';

export interface SkyPlace {
  readonly kind: PlaceSkyRecipe['kind'];
  readonly id: string;
  readonly siblings: readonly string[];
  readonly parent?: SkyPlace;
}

/** In a group of 16 each pair differs on at least two axes. Systems share hue. */
export function placeRecipe(place: SkyPlace): PlaceSkyRecipe {
  const seed = hash(JSON.stringify([place.kind, place.parent?.id, place.id]));
  const parent = place.parent ? placeRecipe(place.parent) : null;
  const slots = parent ? 3 : 16;
  const peers = Array.from(new Set([...place.siblings, place.id])).sort();
  const used = new Set<number>();
  let slot = 0;
  for (const peer of peers) {
    if (used.size === slots) used.clear();
    const candidate = hash(JSON.stringify([place.kind, place.parent?.id, peer]));
    const preferred = candidate % slots;
    let best = -1;
    for (let i = 0; i < slots; i++) {
      const choice = (preferred + i) % slots;
      if (used.has(choice)) continue;
      const sameHue = Array.from(used).some((other) => other % 4 === choice % 4);
      const sameCore = Array.from(used).some(
        (other) => Math.floor(other / 4) === Math.floor(choice / 4),
      );
      const score = parent ? 0 : (sameHue ? 0 : 2) + (sameCore ? 0 : 1);
      if (score > best) {
        best = score;
        slot = choice;
      }
      if (parent || best === 3) break;
    }
    used.add(slot);
    if (peer === place.id) break;
  }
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
    marker: peers.length > slots ? peers.indexOf(place.id) + 1 : null,
  };
}

export function skyFileName(recipe: PlaceSkyRecipe): string {
  const key = JSON.stringify(recipe);
  return `sky-2-${hash(key).toString(16)}-${hash(key, 0x9747b28c).toString(16)}.svg`;
}

function hash(text: string, initial = 2166136261): number {
  let value = initial;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value ^ (value >>> 16)) >>> 0;
}

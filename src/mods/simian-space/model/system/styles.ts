/**
 * How each planet of one system is told apart: a color and a mark that stay while planets come
 * and go, and how strong each line is drawn. Imports ONLY from `model/`
 * (and pure chart types).
 */

import type { SeriesDash, SeriesMark } from './series.ts';

export interface LineStyle {
  readonly color: `#${string}`;
  readonly mark: SeriesMark;
  readonly dash: SeriesDash;
}

export type LineEmphasis = 'strong' | 'normal' | 'faint';

const MARKS: readonly SeriesMark[] = [
  'circle',
  'diamond',
  'triangle-up',
  'square',
  'triangle-down',
  'ring',
  'circle-hollow',
  'diamond-hollow',
  'triangle-up-hollow',
  'square-hollow',
  'triangle-down-hollow',
  'ring-hollow',
];
const DASHES: readonly SeriesDash[] = ['solid', 'long-dash', 'dashed', 'dotted'];
/** Colors closer than this in RGB look like one color on the dark sky. */
const SAME_COLOR = 80;
const PROMINENT = 8;

/**
 * Gives every planet present a style. A planet keeps the one it has; a new one takes its own
 * color where no other present planet looks like it, otherwise the next free palette color.
 */
export function assignLineStyles(
  kept: ReadonlyMap<string, LineStyle>,
  planets: readonly { readonly id: string; readonly own: `#${string}` | null }[],
  palette: readonly `#${string}`[],
): ReadonlyMap<string, LineStyle> {
  const next = new Map(kept);
  const present = planets.flatMap(({ id }) => {
    const style = kept.get(id);
    return style === undefined ? [] : [style];
  });
  for (const planet of planets) {
    if (next.has(planet.id)) continue;
    const free = (candidate: `#${string}`): boolean =>
      present.every((other) => distance(other.color, candidate) >= SAME_COLOR);
    const color =
      planet.own !== null && free(planet.own)
        ? planet.own
        : (palette.find(free) ?? palette[present.length % palette.length] ?? '#ffffff');
    let slot = 0;
    while (present.some((other) => other.mark === MARKS[slot % MARKS.length])) {
      slot += 1;
      if (slot >= MARKS.length) {
        slot = present.length;
        break;
      }
    }
    const style: LineStyle = {
      color,
      mark: MARKS[slot % MARKS.length] ?? 'circle',
      dash: DASHES[slot % DASHES.length] ?? 'solid',
    };
    next.set(planet.id, style);
    present.push(style);
  }
  return next;
}

/** The selected line is strong; past eight planets only the most active are not faint. */
export function lineEmphasis(
  planets: readonly { readonly id: string; readonly activity: number }[],
  selectedId: string | null,
): ReadonlyMap<string, LineEmphasis> {
  const ranked = [...planets].sort((a, b) => b.activity - a.activity);
  return new Map(
    ranked.map(({ id }, rank) => [
      id,
      id === selectedId ? 'strong' : rank < PROMINENT ? 'normal' : 'faint',
    ]),
  );
}

function distance(a: `#${string}`, b: `#${string}`): number {
  const channels = (hex: string): number[] =>
    [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const other = channels(b);
  return Math.hypot(...channels(a).map((value, index) => value - (other[index] ?? 0)));
}

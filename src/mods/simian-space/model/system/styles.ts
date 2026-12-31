/**
 * How each planet of one system is told apart: a color and a mark that stay while planets come
 * and go, and which lines stand out. Imports ONLY from `model/`
 * (and pure chart types).
 */

import type { SeriesDash, SeriesMark, SeriesPoint } from './series.ts';

export interface LineStyle {
  readonly color: `#${string}`;
  readonly mark: SeriesMark;
  readonly dash: SeriesDash;
}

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
/** This many lines can still be told apart when all of them stand out. */
const ALL_STAND_OUT = 8;
const STAND_OUT = 4;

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

/**
 * The lines that stand out in one chart. Up to eight lines all do; of more, only the first few of
 * the ranking: the highest newest value, then the most over the day. Those chosen `before` keep
 * their place while they have a line, so the chart does not change under the eyes; a freed place
 * goes to the first of the others.
 */
export function prominentLines(
  before: readonly string[],
  lines: readonly { readonly id: string; readonly points: readonly SeriesPoint[] }[],
): readonly string[] {
  if (lines.length <= ALL_STAND_OUT) return lines.map(({ id }) => id);
  const kept = before.filter((id) => lines.some((line) => line.id === id)).slice(0, STAND_OUT);
  if (kept.length === STAND_OUT) return kept;
  const others = lines
    .filter(({ id }) => !kept.includes(id))
    .map(({ id, points }) => ({
      id,
      newest: points.at(-1)?.y ?? 0,
      total: points.reduce((sum, { y }) => sum + (y ?? 0), 0),
    }))
    .filter(({ total }) => total > 0)
    .sort((a, b) => b.newest - a.newest || b.total - a.total);
  return [...kept, ...others.map(({ id }) => id)].slice(0, STAND_OUT);
}

function distance(a: `#${string}`, b: `#${string}`): number {
  const channels = (hex: string): number[] =>
    [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const other = channels(b);
  return Math.hypot(...channels(a).map((value, index) => value - (other[index] ?? 0)));
}

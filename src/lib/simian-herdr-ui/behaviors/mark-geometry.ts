/**
 * Pure outlines of the marks that tell lines apart without color. Drawn as
 * vectors, a mark has the same size and centre on every platform, whatever
 * symbols its fonts hold.
 *
 * Pure TypeScript with zero host or UI-layer imports.
 */

type ChartMarkShape = 'circle' | 'square' | 'diamond' | 'triangle-up' | 'triangle-down' | 'ring';

/** A mark and its hollow form. A `ring` is a thick circle; its hollow form is thin, with a dot. */
export type ChartMark = ChartMarkShape | `${ChartMarkShape}-hollow`;

export type MarkPoint = readonly [number, number];

export interface MarkOutline {
  readonly points: readonly MarkPoint[];
  /** Filled with the mark's color; otherwise only its border is drawn. */
  readonly solid: boolean;
  /** Border width relative to the radius; `0` on a solid outline. */
  readonly border: number;
}

/** Fewer points show as corners, even at the size of a mark. */
const CIRCLE_POINTS = 24;
const THIN = 0.3;
const THICK = 0.5;
/** Half extents that make the shapes look equally large beside a circle of radius 1. */
const SQUARE = 0.88;
const DIAMOND = 1.2;
const TRIANGLE = 1.12;

/** Returns the closed outlines of `mark` around `(cx, cy)`, sized to look like a circle of `radius`. */
export function markOutlines(
  mark: ChartMark,
  cx: number,
  cy: number,
  radius: number,
): readonly MarkOutline[] {
  const hollow = mark.endsWith('-hollow');
  if (mark === 'ring' || mark === 'ring-hollow') {
    const outer = circle(cx, cy, radius * (1 - (hollow ? THIN : THICK) / 2));
    return hollow
      ? [
          { points: outer, solid: false, border: THIN },
          { points: circle(cx, cy, radius * THIN), solid: true, border: 0 },
        ]
      : [{ points: outer, solid: false, border: THICK }];
  }
  // A border is drawn half outside its outline: a hollow mark shrinks by that half.
  const size = hollow ? radius * (1 - THIN / 2) : radius;
  const points = shapePoints(mark, cx, cy, size);
  return [{ points, solid: !hollow, border: hollow ? THIN : 0 }];
}

function shapePoints(mark: ChartMark, cx: number, cy: number, r: number): MarkPoint[] {
  const at = (dx: number, dy: number): MarkPoint => [cx + dx * r, cy + dy * r];
  switch (mark) {
    case 'square':
    case 'square-hollow':
      return [at(-SQUARE, -SQUARE), at(SQUARE, -SQUARE), at(SQUARE, SQUARE), at(-SQUARE, SQUARE)];
    case 'diamond':
    case 'diamond-hollow':
      return [at(0, -DIAMOND), at(DIAMOND, 0), at(0, DIAMOND), at(-DIAMOND, 0)];
    case 'triangle-up':
    case 'triangle-up-hollow':
      return [at(0, -TRIANGLE), at(TRIANGLE, SQUARE), at(-TRIANGLE, SQUARE)];
    case 'triangle-down':
    case 'triangle-down-hollow':
      return [at(0, TRIANGLE), at(-TRIANGLE, -SQUARE), at(TRIANGLE, -SQUARE)];
    case 'circle':
    case 'circle-hollow':
    case 'ring':
    case 'ring-hollow':
      return circle(cx, cy, r);
  }
}

function circle(cx: number, cy: number, r: number): MarkPoint[] {
  return Array.from({ length: CIRCLE_POINTS }, (_unused, i) => {
    const angle = (i / CIRCLE_POINTS) * 2 * Math.PI;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  });
}

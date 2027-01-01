/**
 * The signs of the kit, as lines in code, so that the library needs no file from a mod. They
 * stand on a square of 24, as icon files do; where a mod draws the same sign, a test compares
 * the two.
 */

import { type Color, div, type NativeElement, type Path } from 'gpui-kit';
import { hasPathSupport, PathTrace } from './path-trace.ts';

type SignPoint = readonly [number, number];
type SignLines = readonly (readonly SignPoint[])[];

/** A full turn in short straight lines; at the size of a sign they read as a circle. */
const CIRCLE_STEPS = 24;

export const SIGN_LINES = {
  chevronLeft: [
    [
      [15, 6],
      [9, 12],
      [15, 18],
    ],
  ],
  chevronRight: [
    [
      [9, 6],
      [15, 12],
      [9, 18],
    ],
  ],
  chevronUp: [
    [
      [6, 15],
      [12, 9],
      [18, 15],
    ],
  ],
  chevronDown: [
    [
      [6, 9],
      [12, 15],
      [18, 9],
    ],
  ],
  check: [
    [
      [3, 12],
      [9, 18],
      [21, 5],
    ],
  ],
  close: [
    [
      [5, 5],
      [19, 19],
    ],
    [
      [19, 5],
      [5, 19],
    ],
  ],
  minus: [
    [
      [5, 12],
      [19, 12],
    ],
  ],
  plus: [
    [
      [12, 5],
      [12, 19],
    ],
    [
      [5, 12],
      [19, 12],
    ],
  ],
  search: [
    circle(10, 10, 7),
    [
      [15, 15],
      [21, 21],
    ],
  ],
} as const satisfies Record<string, SignLines>;

export type KitSign = keyof typeof SIGN_LINES;

const GRID = 24;
/** Of the grid, as in the icon files; a thinner line than the least one fades at small sizes. */
const LINE = 1.65;
const LEAST_LINE_PX = 1.1;

/** One path per sign and size, so that a redraw hands the host the same one again. */
const paths = new Map<string, Path>();

/** A sign takes its color from here alone: a path does not follow the text color around it. */
export function renderSign(sign: KitSign, size: number, color: Color): NativeElement {
  const element = hasPathSupport()
    ? globalThis.window.paint_path(pathOf(sign, size), color)
    : div();
  return element.size(size).flex_none();
}

function pathOf(sign: KitSign, size: number): Path {
  const key = `${sign}/${size}`;
  const known = paths.get(key);
  if (known !== undefined) return known;
  const scale = size / GRID;
  const trace = PathTrace.stroke(Math.max(LEAST_LINE_PX, LINE * scale));
  for (const line of SIGN_LINES[sign])
    trace.polyline(
      line.map(([x, y]) => [x * scale, y * scale] as const),
      false,
    );
  const path = trace.build();
  paths.set(key, path);
  return path;
}

function circle(x: number, y: number, radius: number): readonly SignPoint[] {
  return Array.from({ length: CIRCLE_STEPS + 1 }, (_, step) => {
    const turn = (2 * Math.PI * step) / CIRCLE_STEPS;
    return [x + radius * Math.cos(turn), y + radius * Math.sin(turn)] as const;
  });
}

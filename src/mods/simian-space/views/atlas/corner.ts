import type { SpatialProps } from '../../bodies/spatial.ts';
import { wayInto } from '../../model/nav/way-in.ts';
import { CONTROL, RULE, SPACE } from '../../ui/tokens.ts';
import { DOOR_SIDE } from './door.ts';
import type { Mark } from './index.ts';
import type { Point, Site } from './positions.ts';

/** The widest the panel gets, and the space it keeps to the right edge of the map. */
const PANEL_W = 280;
const EDGE = SPACE.s10;
/** Between the panel and what it must not cover. */
const GAP = SPACE.s8;
/** From the edge of the map to the chosen thing with its name. */
const MARGIN = 4;
const BUTTON_H = CONTROL.buttonSmH;
/** A line of `TEXT_SIZE.body`, as the host sets it. */
const LINE_H = 19.5;
export const CHILD_H = 28;
export const CHILDREN_H = 4 * CHILD_H;

type Room = Pick<SpatialProps, 'canvasWidth' | 'canvasHeight' | 'overlayWidth' | 'hintHeight'>;

/** The lower right corner of the map that the panel of a chosen place takes, up to both edges. */
export interface Corner {
  readonly left: number;
  readonly top: number;
}

interface NameSize {
  readonly w: number;
  readonly h: number;
}

/** Where the panel stands: beside the inspector, where that lies over a wide enough map. */
export function panelSpan({ canvasWidth, overlayWidth = 0 }: Room): { right: number; w: number } {
  const isBeside = canvasWidth - overlayWidth >= PANEL_W + 2 * EDGE;
  return {
    right: EDGE + (isBeside ? overlayWidth : 0),
    w: Math.min(PANEL_W, Math.max(1, canvasWidth - 2 * EDGE)),
  };
}

export function cornerOf(p: Room & Pick<SpatialProps, 'index'>, site: Site): Corner {
  const { right, w } = panelSpan(p);
  const h = Math.min(panelMaxHeight(p), panelHeight(p, site));
  return { left: p.canvasWidth - right - w, top: lowerEnd(p) - SPACE.s12 - h };
}

export function panelMaxHeight(p: Room): number {
  return Math.max(1, lowerEnd(p) - 64);
}

/** The free part of the map in which something of this width and height is drawn larger. */
export function freeRoom(
  p: Room,
  { left, top }: Corner,
  zoomIn: (width: number, height: number) => number,
): { readonly w: number; readonly h: number } {
  const beside = { w: Math.max(1, left), h: lowerEnd(p) };
  const above = { w: p.canvasWidth, h: Math.max(1, top) };
  return zoomIn(above.w, above.h) > zoomIn(beside.w, beside.h) ? above : beside;
}

/**
 * The shortest step of the map after which the panel covers neither the thing nor its name, to the
 * left or up; null where it covers neither. What is too large for the free part goes to its middle.
 */
export function stepClear(
  p: Room,
  { x, y, reach }: Mark,
  name: NameSize,
  corner: Corner,
): Point | null {
  const right = x + Math.max(reach, name.w / 2) + GAP;
  const left = x - Math.max(reach, name.w / 2);
  const named = belowWith(reach, name);
  let best: Point | null = null;
  for (const [above, below] of [
    [reach, named],
    [named, reach],
  ] as const) {
    const top = y - above;
    const bottom = y + below + GAP;
    if (right <= corner.left || (bottom <= corner.top && top >= MARGIN)) return null;
    const aside = corner.left - right;
    const up = corner.top - bottom;
    if (left + aside >= MARGIN) best = shorter(best, { x: aside, y: 0 });
    if (top + up >= MARGIN) best = shorter(best, { x: 0, y: up });
  }
  if (best) return best;
  const room = freeRoom(p, corner, Math.min);
  const step =
    room.w === p.canvasWidth
      ? { x: 0, y: Math.min(0, room.h / 2 - y) }
      : { x: Math.min(0, room.w / 2 - x), y: 0 };
  return step.x === 0 && step.y === 0 ? null : step;
}

/** The shortest step that brings the thing with its name into the map. */
export function stepIntoView(p: Room, { x, y, reach }: Mark, name: NameSize): Point {
  const half = Math.max(reach, name.w / 2) + MARGIN;
  const into = (at: number, before: number, after: number, room: number) =>
    Math.max(before, Math.min(room - after, at)) - at;
  return {
    x: into(x, half, half, p.canvasWidth),
    y: into(y, reach + MARGIN, belowWith(reach, name) + MARGIN, lowerEnd(p)),
  };
}

/** The line of hints covers what lies below. */
function lowerEnd({ canvasHeight, hintHeight = 0 }: Room): number {
  return canvasHeight - hintHeight;
}

/** From the middle of the thing to the far edge of its name. */
function belowWith(reach: number, name: NameSize): number {
  return Math.max(reach + SPACE.s6, DOOR_SIDE / 2 + 3) + name.h;
}

function shorter(a: Point | null, b: Point): Point {
  return a && Math.hypot(a.x, a.y) <= Math.hypot(b.x, b.y) ? a : b;
}

/** The sum of its parts, so that the map knows the place before the panel is drawn. */
function panelHeight({ index }: Pick<SpatialProps, 'index'>, site: Site) {
  const { source, target } = site;
  const lines = 'role' in source ? 4 : 'displayName' in source ? 3 : 2;
  // The name with its button, and the last row.
  let buttons = 2;
  if (wayInto(target, index)) buttons += 1;
  if (site.parentKey !== null) buttons += 1;
  const list = Math.min(CHILDREN_H, site.children.length * CHILD_H);
  const gaps = buttons + lines + (list > 0 ? 1 : 0) - 1;
  // The numbers of an agent take a second line.
  const text = ('role' in source ? lines + 1 : lines) * LINE_H;
  return 2 * (SPACE.s10 + RULE.hairline) + buttons * BUTTON_H + text + list + gaps * SPACE.s6;
}

import type { Context, NativeElement } from 'gpui-kit';
import type { SpatialProps } from '../../bodies/spatial.ts';
import type { WayIn } from '../../model/nav/way-in.ts';
import type { SelectionTarget } from '../../model/types.ts';
import { button } from '../../ui/button.ts';
import { CONTROL, SPACE } from '../../ui/tokens.ts';
import type { Mark } from './index.ts';
import { leftEdge } from './projection.ts';

export const DOOR_SIDE = CONTROL.buttonH;

/** What the map asks of the screen for things that have a view of their own. */
export interface PlaceHandlers {
  onPressPlace: (
    target: SelectionTarget,
    clickCount: number,
    choose: () => void,
    cx: Context,
  ) => void;
  onEnterPlace: (way: WayIn, cx: Context) => void;
}

/** A taken place on the map: `x` is its middle, `y` its top. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** What the button keeps clear of. */
export interface Surroundings {
  /** Places that stand still while the map does: panels, suns, and the names of machines. */
  readonly fixed: readonly Box[];
  /** Planets and moons, where they are now. */
  readonly moving: readonly Box[];
  /** The whole paths of the planets around their suns. */
  readonly orbits: readonly Orbit[];
}

interface Orbit {
  readonly x: number;
  readonly y: number;
  readonly inner: number;
  readonly outer: number;
}

interface Spot {
  readonly box: Box;
  readonly crossings: number;
}

const GAP = SPACE.s2;
// The second ring serves where a panel, an edge, or a name takes all of the first.
const RINGS = 2;
// Beside the sun first: its name stands below or above it.
const DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [0, 1],
  [0, -1],
] as const;

/**
 * The button beside the chosen sun. It takes a spot that no planet ever passes, or else the one
 * farthest from all planets now, and keeps it while the sun is chosen. Whatever still comes by is
 * drawn over the button and can be pressed.
 */
export class DoorAtPlace {
  private key = '';
  private spot = 0;
  private crossings = 0;

  leave(): void {
    this.key = '';
  }

  place(p: SpatialProps, mark: Mark, { fixed, moving, orbits }: Surroundings): Box {
    const spots = spotsAround(mark).map((box) => ({ box, crossings: crossed(box, orbits) }));
    const stands = ({ box }: Spot) => inView(p, box) && !fixed.some((o) => meets(box, o, 2));
    const kept = this.key === mark.site.key ? spots[this.spot] : undefined;
    const near = spots.slice(0, DIRECTIONS.length).filter(stands);
    // A spot of the second ring serves only until the map has gone on and one of the first is free.
    const isNearest = this.spot < DIRECTIONS.length || near.length === 0;
    if (kept && isNearest && kept.crossings <= this.crossings && stands(kept)) return kept.box;
    this.key = mark.site.key;
    const open = spots.filter(stands);
    const from = near.length ? near : open;
    const clear = ({ box }: Spot) => !moving.some((other) => meets(box, other, GAP));
    const quiet = from.filter(({ crossings }) => crossings === 0);
    const chosen =
      quiet.find(clear) ??
      quiet[0] ??
      farthest(from, moving) ??
      spots.find(({ box }) => inView(p, box));
    if (!chosen) return intoView(p, mark);
    this.spot = spots.indexOf(chosen);
    this.crossings = chosen.crossings;
    return chosen.box;
  }

  draw(p: SpatialProps, way: WayIn, box: Box): NativeElement {
    return button(p.t, {
      id: 'atlas-door',
      size: 'sm',
      tone: 'dense',
      icon: way.icon,
      tooltip: way.tooltip,
      onClick: (cx) => {
        if (p.camera.click()) p.enterPlace(way, cx);
      },
      onMouseDown: p.camera.hold?.(),
    })
      .absolute()
      .left(box.x - DOOR_SIDE / 2)
      .top(box.y)
      .w(DOOR_SIDE)
      .h(DOOR_SIDE)
      .px(SPACE.s0)
      .border_color(p.t.cyan)
      .text_color(p.t.cyan)
      .accessibility_label(way.tooltip);
  }
}

/** The paths on which planets pass their suns; those of moons reach almost everywhere. */
export function planetPaths(marks: ReadonlyMap<string, Mark>): Orbit[] {
  const paths: Orbit[] = [];
  for (const { site, x, y, radius } of marks.values()) {
    const sun = site.parentKey === null ? undefined : marks.get(site.parentKey);
    if (sun?.site.target.kind !== 'system') continue;
    const lane = Math.hypot(x - sun.x, y - sun.y);
    const inner = Math.max(0, lane - radius);
    paths.push({ x: sun.x, y: sun.y, inner, outer: lane + radius });
  }
  return paths;
}

function crossed(box: Box, orbits: readonly Orbit[]): number {
  let count = 0;
  for (const { x, y, inner, outer } of orbits) {
    const dx = Math.abs(box.x - x);
    const dy = Math.abs(box.y + box.h / 2 - y);
    const closest = Math.hypot(Math.max(0, dx - box.w / 2), Math.max(0, dy - box.h / 2));
    const corner = Math.hypot(dx + box.w / 2, dy + box.h / 2);
    if (closest < outer && corner > inner) count += 1;
  }
  return count;
}

function farthest(spots: readonly Spot[], moving: readonly Box[]): Spot | undefined {
  let found: Spot | undefined;
  let most = -1;
  for (const spot of spots) {
    const { x, y } = spot.box;
    const room = Math.min(
      Infinity,
      ...moving.map((o) => Math.hypot(o.x - x, o.y + o.h / 2 - y - DOOR_SIDE / 2) - o.w / 2),
    );
    if (room > most) {
      most = room;
      found = spot;
    }
  }
  return found;
}

function spotsAround({ x, y, reach: near }: Mark): Box[] {
  const spots: Box[] = [];
  for (let ring = 0; ring < RINGS; ring++) {
    const reach = near + GAP + DOOR_SIDE / 2 + ring * (DOOR_SIDE + GAP);
    for (const [dx, dy] of DIRECTIONS) spots.push(boxAt(x + dx * reach, y + dy * reach));
  }
  return spots;
}

function boxAt(x: number, middle: number): Box {
  return { x, y: middle - DOOR_SIDE / 2, w: DOOR_SIDE, h: DOOR_SIDE };
}

function inView(p: SpatialProps, { x, y }: Box): boolean {
  return (
    x - DOOR_SIDE / 2 >= leftEdge(p) + GAP &&
    x + DOOR_SIDE / 2 <= p.canvasWidth - GAP &&
    y >= GAP &&
    y + DOOR_SIDE <= p.canvasHeight - GAP
  );
}

/**
 * A huge sun can leave no spot beside it; then the button lies on its visible part, and beside the
 * rail, whose cards may cover the rest, as far as the sun reaches there.
 */
function intoView(p: SpatialProps, { x, y, reach }: Mark): Box {
  const edge = GAP + DOOR_SIDE / 2;
  const within = (at: number, room: number) => Math.max(edge, Math.min(room - edge, at));
  const left = Math.max(leftEdge(p) + edge, Math.min(edge, x + reach));
  return boxAt(Math.max(left, Math.min(p.canvasWidth - edge, x)), within(y, p.canvasHeight));
}

function meets(a: Box, b: Box, room: number): boolean {
  return (
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 + room && a.y < b.y + b.h + room && a.y + a.h > b.y - room
  );
}

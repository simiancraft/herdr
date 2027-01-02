import type { Color, NativeElement, Path } from 'gpui-kit';
import { PathTrace } from '../../../../lib/simian-herdr-ui/adapter/path-trace.ts';
import type { MapMark } from '../../model/select/map-marks.ts';
import { callColor, type UiTokens } from '../../ui/tokens.ts';
import type { Dot } from './index.ts';

/** Half of what a mark is wide, without its edge. */
const REACH = 4.5;
const EDGE = 1.5;
const CROSS_W = 2.5;
/** The room that a mark takes with its edge. */
export const MARK_SIDE = 2 * (REACH + 1.4 * EDGE);
const KINDS = ['answer', 'failed', 'needs'] as const;
const SPOKEN: Record<MapMark, string> = {
  needs: 'Needs you',
  failed: 'Failed',
  answer: 'Stands out',
};

/** Marks of one kind in one path, with a dark edge that lifts them off the dots around. */
export interface MarkPath {
  readonly kind: MapMark;
  readonly edge: Path;
  readonly fill: Path;
}

/** A shape for each kind, as color alone tells nobody which one it is. */
export function markPaths(
  dots: Iterable<Dot>,
  marks: ReadonlyMap<string, MapMark>,
): readonly MarkPath[] {
  const paths: MarkPath[] = [];
  if (marks.size === 0) return paths;
  const places = [...dots];
  for (const kind of KINDS) {
    const own = places.filter(({ site }) => marks.get(site.key) === kind);
    for (const layer of layersOf(own))
      paths.push({ kind, edge: shape(kind, layer, EDGE), fill: shape(kind, layer, 0) });
  }
  return paths;
}

export function paintMarks(t: UiTokens, paths: readonly MarkPath[]): NativeElement[] {
  return paths.flatMap(({ kind, edge, fill }) => [
    paint(edge, t.panelDenseBg),
    paint(fill, markColor(t, kind)),
  ]);
}

export function spokenMark(kind: MapMark | undefined): string {
  return kind === undefined ? '' : ` · ${SPOKEN[kind]}`;
}

/** Where two shapes of one path overlap, Herdr leaves a hole; such marks come into several. */
function layersOf(dots: readonly Dot[]): Dot[][] {
  const layers: Dot[][] = [];
  for (const dot of dots) {
    const isFree = (other: Dot) => Math.hypot(other.x - dot.x, other.y - dot.y) >= MARK_SIDE;
    const layer = layers.find((others) => others.every(isFree));
    if (layer) layer.push(dot);
    else layers.push([dot]);
  }
  return layers;
}

function paint(path: Path, color: Color): NativeElement {
  return globalThis.window.paint_path(path, color).absolute().inset_0();
}

function shape(kind: MapMark, dots: readonly Dot[], edge: number): Path {
  const trace = kind === 'failed' ? PathTrace.stroke(CROSS_W + 2 * edge) : PathTrace.fill();
  const reach = REACH + edge;
  for (const { x, y } of dots) {
    if (kind === 'needs') {
      // The corners of a triangle need more of an edge than its sides.
      const side = REACH + 1.4 * edge;
      trace
        .move_to(x, y - side)
        .line_to(x + side, y + reach - 1)
        .line_to(x - side, y + reach - 1)
        .close();
    } else if (kind === 'failed') {
      const arm = REACH - CROSS_W / 2 + edge / 2;
      trace
        .move_to(x - arm, y - arm)
        .line_to(x + arm, y + arm)
        .move_to(x + arm, y - arm)
        .line_to(x - arm, y + arm);
    } else {
      const r = reach - 1;
      // Herdr rounds the ends of an arc; two halves would then lose their common center.
      trace
        .move_to(x - r, y)
        .arc_to(r, r, 0, false, true, x, y - r)
        .arc_to(r, r, 0, false, true, x + r, y)
        .arc_to(r, r, 0, false, true, x, y + r)
        .arc_to(r, r, 0, false, true, x - r, y)
        .close();
    }
  }
  return trace.build();
}

/** The large map writes the number of an answer in this color, and signs a call in the other two. */
function markColor(t: UiTokens, kind: MapMark): Color {
  return kind === 'answer' ? t.cyan : callColor(t, kind);
}

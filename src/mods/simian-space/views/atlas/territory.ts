import { type NativeElement, type Path, PathBuilder } from 'gpui-kit';
import type { SpatialProps } from '../../bodies/spatial.ts';
import type { Mark } from './index.ts';
import type { Point, Site } from './positions.ts';
import { alpha } from './spiral.ts';

/** A convex envelope around the machine and the full reach of each orbit.
 * The boundary is independent of the animated bodies' current phases. */
export function border(machine: Site, padding = 0) {
  const points: Point[] = [];
  for (const center of [machine, ...machine.children]) {
    const radius = center.extent + 18 + padding;
    for (let i = 0; i < 24; i++) {
      const angle = (i * Math.PI) / 12;
      points.push({
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius,
      });
    }
  }
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  return [...hullSide(points), ...hullSide(points.reverse())];
}

// A territory only changes when the hull or camera changes. Keep host paths,
// never the elements that reference them, across animated planet frames.
export class TerritoryPaths {
  private readonly entries = new WeakMap<
    Point[],
    { x: number; y: number; zoom: number; paths: Path[] }
  >();
  get(points: Point[], p: SpatialProps) {
    const { x, y, zoom } = p.camera;
    const cached = this.entries.get(points);
    if (cached && cached.x === x && cached.y === y && cached.zoom === zoom) return cached.paths;
    const paths = [PathBuilder.fill(), PathBuilder.stroke(1)].map((builder) => {
      for (const [i, point] of points.entries()) {
        const left = x + point.x * zoom,
          top = y + point.y * zoom;
        if (!i) builder.move_to(left, top);
        else builder.line_to(left, top);
      }
      builder.close();
      return builder.build();
    });
    this.entries.set(points, { x, y, zoom, paths });
    return paths;
  }
}

export function domains(
  marks: ReadonlyMap<string, Mark>,
  p: SpatialProps,
  borders: ReadonlyMap<string, Point[]>,
  cache: TerritoryPaths,
) {
  const result: NativeElement[] = [];
  for (const m of marks.values()) {
    if (m.site.target.kind !== 'machine') continue;
    const points = borders.get(m.site.key);
    if (!points) continue;
    const { x, y, zoom } = p.camera;
    if (
      points.every((v) => x + v.x * zoom < 0) ||
      points.every((v) => x + v.x * zoom > p.canvasWidth) ||
      points.every((v) => y + v.y * zoom < 0) ||
      points.every((v) => y + v.y * zoom > p.canvasHeight)
    )
      continue;
    for (const [i, path] of cache.get(points, p).entries()) {
      result.push(
        globalThis.window
          .paint_path(path, alpha(m.color, i === 0 ? '14' : '69'))
          .absolute()
          .inset_0(),
      );
    }
  }
  return result;
}

function hullSide(points: Point[]) {
  const side: Point[] = [];
  for (const c of points) {
    while (side.length > 1) {
      const a = side.at(-2),
        b = side.at(-1);
      if (!(a && b) || (b.x - a.x) * (c.y - a.y) > (b.y - a.y) * (c.x - a.x)) break;
      side.pop();
    }
    side.push(c);
  }
  side.pop();
  return side;
}

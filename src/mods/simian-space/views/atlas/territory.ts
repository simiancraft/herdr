import { type NativeElement, type Path, PathBuilder } from 'gpui-kit';
import type { SpatialProps } from '../../bodies/spatial.ts';
import type { Mark } from './index.ts';
import type { Point } from './positions.ts';
import { alpha } from './spiral.ts';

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

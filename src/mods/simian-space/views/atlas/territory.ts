import { type NativeElement, PathBuilder } from 'gpui-kit';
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

export function domains(
  marks: ReadonlyMap<string, Mark>,
  p: SpatialProps,
  borders: ReadonlyMap<string, Point[]>,
) {
  const result: NativeElement[] = [];
  for (const m of marks.values()) {
    if (m.site.target.kind !== 'machine') continue;
    const points = borders.get(m.site.key);
    if (!points) continue;
    const outline = points.map((point) => ({
      x: p.camera.x + point.x * p.camera.zoom,
      y: p.camera.y + point.y * p.camera.zoom,
    }));
    if (
      outline.every((v) => v.x < 0) ||
      outline.every((v) => v.y < 0) ||
      outline.every((v) => v.x > p.canvasWidth) ||
      outline.every((v) => v.y > p.canvasHeight)
    )
      continue;
    for (const [builder, opacity] of [
      [PathBuilder.fill(), '14'],
      [PathBuilder.stroke(1), '69'],
    ] as const) {
      for (let i = 0; i < outline.length; i++) {
        const vertex = outline[i];
        if (!vertex) continue;
        if (i === 0) builder.move_to(vertex.x, vertex.y);
        else builder.line_to(vertex.x, vertex.y);
      }
      builder.close();
      result.push(
        globalThis.window.paint_path(builder.build(), alpha(m.color, opacity)).absolute().inset_0(),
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

/** Finds what stands on top of something else in the plot of a trend chart. */

import type { TrendPlot } from '../../../src/lib/simian-herdr-ui/components/trend-chart/trend-plot.ts';

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

const ROW = 16;
/** Half of a drawn mark, less its soft edge. */
const MARK = 4;
const CLOTH = { width: 14, height: 9 };
const CLIP_BACK = 14;
/** Two boxes that only share an edge do not collide. */
const TOUCH = 1e-6;

/** Says in words what covers what; empty when names, flags, end marks, and lines keep clear. */
export function findCollisions({ plot, lines, names, flags }: TrendPlot): string[] {
  const found: string[] = [];
  const marks = lines.flatMap(({ id, path }) => {
    if (path.end === null) return [];
    const x = path.end[0] - (path.clipped ? CLIP_BACK : 0);
    const y = path.clipped ? heightAt(path.segments, x) : path.end[1];
    return y === null ? [] : [{ id, box: around(x, y, MARK) }];
  });
  const cloths = flags.map(({ x, tip, direction, event }) => ({
    id: event.label,
    box: {
      left: Math.min(x, x + CLOTH.width * direction),
      right: Math.max(x, x + CLOTH.width * direction),
      top: tip,
      bottom: tip + CLOTH.height,
    },
  }));
  for (const cloth of cloths) {
    if (cloth.box.left < plot.x) found.push(`flag ${cloth.id} on the axis`);
    for (const mark of marks) {
      if (touch(cloth.box, mark.box)) found.push(`flag ${cloth.id} on the mark of ${mark.id}`);
    }
  }
  names.forEach((name, index) => {
    const box = {
      left: name.left,
      right: name.left + name.width,
      top: name.centre - ROW / 2,
      bottom: name.centre + ROW / 2,
    };
    for (const other of names.slice(index + 1)) {
      const beside = other.left >= box.right || other.left + other.width <= box.left;
      if (!beside && Math.abs(other.centre - name.centre) < ROW - TOUCH) {
        found.push(`name ${name.id} on the name ${other.id}`);
      }
    }
    if (name.side === 'column') return;
    for (const other of [...marks, ...cloths]) {
      if (touch(box, other.box)) found.push(`name ${name.id} on ${other.id}`);
    }
    for (const { id, path } of lines) {
      if (path.segments.some((segment) => runsThrough(segment, box))) {
        found.push(`the line ${id} through the name ${name.id}`);
      }
    }
  });
  return found;
}

function touch(a: Box, b: Box): boolean {
  return (
    a.left < b.right - TOUCH &&
    b.left < a.right - TOUCH &&
    a.top < b.bottom - TOUCH &&
    b.top < a.bottom - TOUCH
  );
}

function around(x: number, y: number, reach: number): Box {
  return { left: x - reach, right: x + reach, top: y - reach, bottom: y + reach };
}

/** Walks along the line in steps of at most half a pixel. */
function runsThrough(points: readonly (readonly [number, number])[], box: Box): boolean {
  return points.some(([x0, y0], index) => {
    const [x1, y1] = points[index + 1] ?? [x0, y0];
    const steps = Math.max(1, Math.ceil(2 * Math.hypot(x1 - x0, y1 - y0)));
    return Array.from({ length: steps + 1 }, (_unused, step) => step / steps).some((share) =>
      touch(box, around(x0 + (x1 - x0) * share, y0 + (y1 - y0) * share, 2 * TOUCH)),
    );
  });
}

function heightAt(
  segments: readonly (readonly (readonly [number, number])[])[],
  px: number,
): number | null {
  for (const segment of segments) {
    for (const [index, [x0, y0]] of segment.entries()) {
      const next = segment[index + 1];
      if (next === undefined || px < x0 || px > next[0]) continue;
      return next[0] === x0 ? y0 : y0 + ((next[1] - y0) * (px - x0)) / (next[0] - x0);
    }
  }
  return null;
}

/**
 * Pure placement of a chart's words: names at the ends of lines that never
 * overlap each other, a reading panel that never leaves its bounds, and the
 * rows of that panel when not all fit.
 *
 * Pure TypeScript with zero host or UI-layer imports.
 */

/** A line's name, wanting to stand at the end of its line. */
export interface LineNameRequest {
  readonly id: string;
  readonly endX: number;
  readonly endY: number;
  readonly nameWidth: number;
  /** Zero when no value stands beside the name. */
  readonly valueWidth: number;
  /** Distance between the end of the line and the words beside it. */
  readonly markRoom: number;
  /** The line goes on beyond the edge, so nothing can stand after its end. */
  readonly clipped: boolean;
  /** The topmost pixel row the line itself reaches between two columns. */
  readonly topBetween: (left: number, right: number) => number;
}

/**
 * - `after`: name and value right after the end mark.
 * - `around`: the name before the mark and the value after it.
 * - `before`: both before the mark, above the line.
 * - `column`: in the column right of the plot.
 */
type LineNameSide = 'after' | 'around' | 'before' | 'column';

export interface LineNamePlacement {
  readonly id: string;
  readonly side: LineNameSide;
  readonly left: number;
  readonly width: number;
  readonly centre: number;
}

export interface LineNameArea {
  /** `column` sends a name that does not fit after its line to a column at the right. */
  readonly overflow: 'column' | 'inside';
  /** Names after or around an end mark stay left of this. */
  readonly right: number;
  readonly columnLeft: number;
  readonly columnWidth: number;
  readonly top: number;
  readonly bottom: number;
  readonly rowHeight: number;
}

export interface ReadingPanelRequest {
  readonly guideX: number;
  readonly width: number;
  readonly height: number;
  readonly boundsWidth: number;
  readonly boundsHeight: number;
  readonly offset: number;
  readonly top: number;
}

export interface ReadingPanelPlacement {
  readonly left: number;
  readonly top: number;
  readonly side: 'left' | 'right';
}

/** The share of a name nearest to its mark that may touch a line coming from below. */
const NEAR_MARK_SHARE = 0.35;

/**
 * Moves label centres apart vertically by the least total squared distance so
 * that neighbours stand at least `spacing` apart, keeping the order of their
 * targets and staying inside `[min, max]` when the range is tall enough.
 * Returns the placed centres in the order of `targets`.
 */
export function placeLabelsVertically(
  targets: readonly number[],
  spacing: number,
  min: number,
  max: number,
): number[] {
  const count = targets.length;
  const placed = new Array<number>(count).fill(0);
  if (count === 0) return placed;
  const order = targets.map((_target, index) => index);
  order.sort((a, b) => (targets[a] ?? 0) - (targets[b] ?? 0) || a - b);
  const span = (count - 1) * spacing;

  if (max - min < span) {
    const start = (min + max) / 2 - span / 2;
    order.forEach((index, rank) => {
      placed[index] = start + rank * spacing;
    });
    return placed;
  }

  // Shift each target by its rank so the spacing rule becomes "never decrease",
  // then pool adjacent violators: the least-squares fit is the mean of each pool.
  const sums: number[] = [];
  const sizes: number[] = [];
  order.forEach((index, rank) => {
    sums.push((targets[index] ?? 0) - rank * spacing);
    sizes.push(1);
    while (sums.length >= 2) {
      const last = sums.length - 1;
      const meanLast = (sums[last] ?? 0) / (sizes[last] ?? 1);
      const meanPrev = (sums[last - 1] ?? 0) / (sizes[last - 1] ?? 1);
      if (meanPrev <= meanLast) break;
      sums[last - 1] = (sums[last - 1] ?? 0) + (sums[last] ?? 0);
      sizes[last - 1] = (sizes[last - 1] ?? 0) + (sizes[last] ?? 0);
      sums.pop();
      sizes.pop();
    }
  });

  const lo = min;
  const hi = max - span;
  let next = 0;
  for (let pool = 0; pool < sums.length; pool += 1) {
    const size = sizes[pool] ?? 0;
    const level = clamp((sums[pool] ?? 0) / Math.max(1, size), lo, hi);
    for (let k = 0; k < size; k += 1) {
      const index = order[next];
      if (index !== undefined) placed[index] = level + next * spacing;
      next += 1;
    }
  }
  return placed;
}

/**
 * Places every name so that no two overlap. A name stands beside the end of its
 * line where it covers neither another name nor another end mark; requests come
 * in order of importance, so an earlier one keeps the better place. The others
 * move to the column, in the order of their line ends, or above their lines.
 */
export function placeLineNames(
  requests: readonly LineNameRequest[],
  area: LineNameArea,
): LineNamePlacement[] {
  const moved = new Set<string>();
  for (;;) {
    const beside: LineNamePlacement[] = [];
    const rest: LineNameRequest[] = [];
    for (const request of requests) {
      const free = moved.has(request.id)
        ? undefined
        : besideCandidates(request, area).find(
            (box) =>
              !(
                beside.some((other) => boxesOverlap(box, other, area.rowHeight)) ||
                requests.some(
                  (other) => other !== request && coversMark(box, other, area.rowHeight),
                )
              ),
          );
      if (free === undefined) rest.push(request);
      else beside.push(free);
    }

    const away = area.overflow === 'column' ? toColumn(rest, area) : aboveLines(rest, area);
    const hit = beside.find((box) =>
      away.some((other) => boxesOverlap(box, other, area.rowHeight)),
    );
    if (hit === undefined) return [...beside, ...away];
    moved.add(hit.id);
  }
}

/** Returns the parts of `[from, to]` that no name standing on the pixel row `y` covers. */
export function spansBesideNames(
  from: number,
  to: number,
  y: number,
  names: readonly LineNamePlacement[],
  rowHeight: number,
): (readonly [from: number, to: number])[] {
  const holes = names
    .filter(({ centre }) => Math.abs(centre - y) < rowHeight / 2)
    .sort((a, b) => a.left - b.left);
  const spans: (readonly [number, number])[] = [];
  let start = from;
  for (const { left, width } of holes) {
    if (left > start) spans.push([start, Math.min(left, to)]);
    start = Math.max(start, left + width);
  }
  if (start < to) spans.push([start, to]);
  return spans.filter(([a, b]) => b > a);
}

/** Places the reading panel beside the guide, flipping sides near an edge and never leaving the bounds. */
export function placeReadingPanel(request: ReadingPanelRequest): ReadingPanelPlacement {
  const { guideX, width, height, boundsWidth, boundsHeight, offset } = request;
  const roomRight = boundsWidth - (guideX + offset);
  const roomLeft = guideX - offset;
  const side: 'left' | 'right' = roomRight >= width || roomRight >= roomLeft ? 'right' : 'left';
  const rawLeft = side === 'right' ? guideX + offset : guideX - offset - width;
  return {
    side,
    left: clamp(rawLeft, 0, Math.max(0, boundsWidth - width)),
    top: clamp(request.top, 0, Math.max(0, boundsHeight - height)),
  };
}

/**
 * Picks the ranks to list when only `capacity` of `count` rows fit: the first
 * ones, with the last of them given to `keep` if it would be left out.
 */
export function chooseReadingRows(
  count: number,
  capacity: number,
  keep: number | null,
): readonly number[] {
  const shown = Math.max(0, Math.min(count, Math.floor(capacity)));
  const ranks = Array.from({ length: shown }, (_unused, rank) => rank);
  if (keep !== null && keep >= shown && keep < count && shown > 0) ranks[shown - 1] = keep;
  return ranks;
}

function besideCandidates(request: LineNameRequest, area: LineNameArea): LineNamePlacement[] {
  const { id, endX, endY, nameWidth, valueWidth, markRoom } = request;
  if (request.clipped) return [];
  const candidates: LineNamePlacement[] = [];
  const width = nameWidth + valueWidth;
  const after = endX + markRoom;
  if (after + width <= area.right) {
    candidates.push({ id, side: 'after', left: after, width, centre: endY });
  }
  if (area.overflow === 'inside' && valueWidth > 0 && after + valueWidth <= area.right) {
    const nameRight = endX - markRoom;
    const left = nameRight - nameWidth;
    const lineTop = request.topBetween(left, nameRight - nameWidth * NEAR_MARK_SHARE);
    if (left >= 0 && lineTop >= endY + area.rowHeight / 2) {
      candidates.push({
        id,
        side: 'around',
        left,
        width: width + 2 * markRoom,
        centre: endY,
      });
    }
  }
  return candidates;
}

function toColumn(rest: readonly LineNameRequest[], area: LineNameArea): LineNamePlacement[] {
  const centres = placeLabelsVertically(
    rest.map((request) => request.endY),
    area.rowHeight,
    area.top + area.rowHeight / 2,
    area.bottom - area.rowHeight / 2,
  );
  return rest.map((request, index) => ({
    id: request.id,
    side: 'column',
    left: area.columnLeft,
    width: area.columnWidth,
    centre: centres[index] ?? request.endY,
  }));
}

function aboveLines(rest: readonly LineNameRequest[], area: LineNameArea): LineNamePlacement[] {
  const spans = rest.map((request) => {
    const right = Math.min(area.right, request.endX + request.markRoom);
    const width = request.nameWidth + request.valueWidth;
    const left = Math.max(0, right - width);
    const lineTop = Math.min(request.endY - request.markRoom / 2, request.topBetween(left, right));
    return { left, width, wanted: lineTop - area.rowHeight / 2 };
  });
  const centres = placeLabelsVertically(
    spans.map((span) => span.wanted),
    area.rowHeight,
    area.top + area.rowHeight / 2,
    area.bottom - area.rowHeight / 2,
  );
  return rest.map((request, index) => ({
    id: request.id,
    side: 'before',
    left: spans[index]?.left ?? 0,
    width: spans[index]?.width ?? request.nameWidth,
    centre: centres[index] ?? request.endY,
  }));
}

function boxesOverlap(a: LineNamePlacement, b: LineNamePlacement, rowHeight: number): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    Math.abs(a.centre - b.centre) < rowHeight
  );
}

function coversMark(box: LineNamePlacement, other: LineNameRequest, rowHeight: number): boolean {
  return (
    other.endX > box.left &&
    other.endX < box.left + box.width &&
    Math.abs(other.endY - box.centre) < rowHeight / 2
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

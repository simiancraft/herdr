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

export interface PlacementBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

type PlacementPoint = readonly [x: number, y: number];

/** What a name inside the plot must not cover. */
export interface NameObstacles {
  readonly boxes: readonly PlacementBox[];
  readonly lines: readonly (readonly PlacementPoint[])[];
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

const NO_OBSTACLES: NameObstacles = { boxes: [], lines: [] };
/** A name beside its mark may stand this share of a row higher or lower. */
const BESIDE_SHIFT = 0.75;
/** Distance between a leader and the words at either end. */
const LEADER_GAP = 3;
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
 * Places every name so that no two overlap. A name stands beside, above, or
 * below the end of its line, in the first place where it covers no other name,
 * end mark, obstacle, or leader, and none of that changes with the order of the
 * obstacles. Requests come in order of importance: an earlier one keeps the better place. The others move to the column, in the
 * order of their line ends, or above their lines.
 */
export function placeLineNames(
  requests: readonly LineNameRequest[],
  area: LineNameArea,
  obstacles: NameObstacles = NO_OBSTACLES,
): LineNamePlacement[] {
  const places = requests.map((request) =>
    besideCandidates(request, area).filter(
      (place) =>
        !(
          requests.some((other) => other !== request && coversMark(place, other, area.rowHeight)) ||
          coversObstacle(boxOf(place, area.rowHeight), obstacles)
        ),
    ),
  );
  const refused = new Set<LineNamePlacement>();
  for (;;) {
    const beside: LineNamePlacement[] = [];
    const rest: LineNameRequest[] = [];
    requests.forEach((request, index) => {
      const free = places[index]?.find(
        (place) =>
          !(
            refused.has(place) || beside.some((other) => boxesOverlap(place, other, area.rowHeight))
          ),
      );
      if (free === undefined) rest.push(request);
      else beside.push(free);
    });

    const away = area.overflow === 'column' ? toColumn(rest, area) : aboveLines(rest, area);
    const leaders =
      area.overflow === 'column'
        ? away.flatMap((place, index) => {
            const request = rest[index];
            return request === undefined ? [] : [nameLeader(request, place)];
          })
        : [];
    const hit = beside.find(
      (place) =>
        away.some((other) => boxesOverlap(place, other, area.rowHeight)) ||
        coversObstacle(boxOf(place, area.rowHeight), { boxes: [], lines: leaders }),
    );
    if (hit === undefined) return [...beside, ...away];
    refused.add(hit);
  }
}

/** Returns the guide from the end of a line to its name in the column. */
export function nameLeader(
  { endX, endY, markRoom }: Pick<LineNameRequest, 'endX' | 'endY' | 'markRoom'>,
  { left, centre }: Pick<LineNamePlacement, 'left' | 'centre'>,
): readonly [PlacementPoint, PlacementPoint] {
  const to = left - LEADER_GAP;
  return [
    [Math.min(endX + markRoom - LEADER_GAP, to), endY],
    [to, centre],
  ];
}

/** Says whether two boxes share any area. */
export function boxesTouch(a: PlacementBox, b: PlacementBox): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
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
  // Near the right edge the column is as close as any other place, and calmer.
  const right = endX + markRoom + nameWidth + valueWidth;
  if (area.overflow === 'column' && right > area.right) return [];
  const candidates: LineNamePlacement[] = [];
  const width = nameWidth + valueWidth;
  const after = endX + markRoom;
  const fits = (side: LineNameSide, left: number, centre: number): void => {
    const half = area.rowHeight / 2;
    if (left < 0 || left + width > area.right) return;
    // Right at its end a name may stand anywhere; moved away, it stays inside.
    if (centre !== endY && (centre - half < area.top || centre + half > area.bottom)) return;
    candidates.push({ id, side, left, width, centre });
  };
  const shift = area.rowHeight * BESIDE_SHIFT;
  const apart = area.rowHeight / 2 + markRoom;
  fits('after', after, endY);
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
  fits('after', after, endY - shift);
  fits('after', after, endY + shift);
  fits('after', endX - width / 2, endY - apart);
  fits('after', endX - width / 2, endY + apart);
  const before = endX - markRoom - width;
  fits('before', before, endY - shift);
  fits('before', before, endY + shift);
  fits('before', before, endY);
  return candidates;
}

function boxOf({ left, width, centre }: LineNamePlacement, rowHeight: number): PlacementBox {
  return {
    left,
    right: left + width,
    top: centre - rowHeight / 2,
    bottom: centre + rowHeight / 2,
  };
}

function coversObstacle(box: PlacementBox, { boxes, lines }: NameObstacles): boolean {
  return (
    boxes.some((other) => boxesTouch(box, other)) ||
    lines.some((points) =>
      points.some((point, index) => {
        const next = points[index + 1];
        return next !== undefined && lineCrossesBox(point, next, box);
      }),
    )
  );
}

/** Clips the piece from `a` to `b` to the box and says whether any of it is left. */
function lineCrossesBox(
  [ax, ay]: PlacementPoint,
  [bx, by]: PlacementPoint,
  { left, right, top, bottom }: PlacementBox,
): boolean {
  // Almost every piece of a long line ends here.
  if ((ax <= left && bx <= left) || (ax >= right && bx >= right)) return false;
  if ((ay <= top && by <= top) || (ay >= bottom && by >= bottom)) return false;
  const [fromX, toX] = shareInside(ax, bx, left, right);
  const [fromY, toY] = shareInside(ay, by, top, bottom);
  return Math.max(fromX, fromY) < Math.min(toX, toY);
}

/** The part of the way from `a` to `b` that lies between `low` and `high`, as shares of it. */
function shareInside(a: number, b: number, low: number, high: number): readonly [number, number] {
  if (a === b) return [0, 1];
  const one = (low - a) / (b - a);
  const other = (high - a) / (b - a);
  return [Math.max(0, Math.min(one, other)), Math.min(1, Math.max(one, other))];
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

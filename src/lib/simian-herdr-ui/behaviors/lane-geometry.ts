/**
 * Pure geometry of one lane for `lane-chart`: a stretch of time drawn on a track, covered by
 * stretches (from, to, and a tone) and marked with moments (one point in time each).
 *
 * A pixel column never claims more than its time holds: it shows the tone that took most of
 * it, so unseen time stays visible at every zoom. Only `alert` always shows, and `solid` shows
 * from a quarter of the seen time on. Every pass is linear in the stretches or moments.
 *
 * Pure TypeScript with zero host or UI-layer imports.
 */

export type LaneStretchTone = 'solid' | 'thin' | 'alert' | 'hatched' | 'absent';
export type LaneMomentShape = 'dot' | 'ring' | 'diamond';
export type LaneMomentTone = 'accent' | 'info' | 'neutral' | 'danger';

export interface LaneSpan {
  readonly fromMs: number;
  readonly toMs: number;
}

export interface LaneStretch extends LaneSpan {
  /** Unique within the lane. */
  readonly id: string | number;
  readonly tone: LaneStretchTone;
  /** What the pointer and the keys read out for this stretch. */
  readonly label: string;
}

export interface LaneMoment {
  readonly id: string;
  readonly shape: LaneMomentShape;
  readonly tone?: LaneMomentTone | undefined;
  readonly atMs: number;
  /** What the pointer and the keys read out for this moment. */
  readonly label: string;
}

/** A run of pixel columns `[x0, x1)` with one tone. */
export interface LaneBand {
  readonly tone: LaneStretchTone;
  readonly x0: number;
  readonly x1: number;
}

/** One drawn mark: a moment, or several that would overlap. */
export interface LaneMark extends LaneSpan {
  readonly x: number;
  readonly shape: LaneMomentShape;
  readonly tone: LaneMomentTone;
  readonly moments: readonly LaneMoment[];
}

/** Everything needed to read a lane at a pixel. */
export interface LaneTrack {
  readonly span: LaneSpan;
  readonly width: number;
  readonly stretches: readonly LaneStretch[];
  readonly bands: readonly LaneBand[];
  readonly marks: readonly LaneMark[];
}

/** Where a lane is read: a pixel column, on its stretches or on its moments. */
export interface LaneCursor {
  readonly x: number;
  readonly row: 'stretches' | 'moments';
}

export type LaneReading =
  | { readonly kind: 'stretch'; readonly cursor: LaneCursor; readonly stretch: LaneStretch }
  | { readonly kind: 'moments'; readonly cursor: LaneCursor; readonly mark: LaneMark };

type ToneShares = Record<LaneStretchTone, number>;

const MARK_DISTANCE = 11;
const COUNT_ROOM = 13;
const COUNT_DIGIT = 6;
const SOLID_SHARE = 0.25;
const TONES: readonly LaneStretchTone[] = ['solid', 'thin', 'alert', 'hatched', 'absent'];
const SHAPE_RANK: Readonly<Record<LaneMomentShape, number>> = { diamond: 2, dot: 1, ring: 0 };

/** Pixel position of a time on a track `width` pixels wide; may lie outside it. */
export function laneX(atMs: number, span: LaneSpan, width: number): number {
  const length = span.toMs - span.fromMs;
  return length > 0 ? ((atMs - span.fromMs) / length) * width : 0;
}

/**
 * The bands of a track: one tone per pixel column, equal neighbours joined. `stretches` are
 * sorted, oldest first, and do not overlap; only the columns in which one ends are weighed.
 */
export function computeLaneBands(
  stretches: readonly LaneStretch[],
  span: LaneSpan,
  width: number,
): readonly LaneBand[] {
  const columns = Math.floor(width);
  if (!(columns > 0 && span.toMs > span.fromMs)) return [];
  const perMs = columns / (span.toMs - span.fromMs);
  const bands: LaneBand[] = [];
  const shares: ToneShares = { solid: 0, thin: 0, alert: 0, hatched: 0, absent: 0 };
  let column = 0;
  let isShared = false;
  let doneTo = 0;
  const closeColumn = (): void => {
    if (!isShared) return;
    pushBand(bands, columnTone(shares), column, column + 1);
    for (const tone of TONES) shares[tone] = 0;
    isShared = false;
  };
  for (const { tone, fromMs, toMs } of stretches) {
    let from = (fromMs - span.fromMs) * perMs;
    if (from < doneTo) from = doneTo;
    let to = (toMs - span.fromMs) * perMs;
    if (to > columns) to = columns;
    if (!(to > from)) continue;
    doneTo = to;
    const first = Math.floor(from);
    if (first > column) closeColumn();
    column = first;
    isShared = true;
    if (to <= first + 1) {
      shares[tone] += to - from;
      continue;
    }
    shares[tone] += first + 1 - from;
    closeColumn();
    const last = Math.ceil(to) - 1;
    pushBand(bands, tone, first + 1, last);
    column = last;
    shares[tone] = to - last;
    isShared = true;
  }
  closeColumn();
  return bands;
}

/**
 * The marks of a track: moments that would overlap become one mark with a count, placed at the
 * first of them, with room for the count beside it. `moments` are sorted, oldest first; moments
 * outside the span are left out.
 */
export function groupLaneMoments(
  moments: readonly LaneMoment[],
  span: LaneSpan,
  width: number,
): readonly LaneMark[] {
  if (!(width > 0 && span.toMs > span.fromMs)) return [];
  const marks: LaneMark[] = [];
  let open: LaneMoment[] = [];
  let openX = 0;
  for (const moment of moments) {
    if (moment.atMs < span.fromMs || moment.atMs > span.toMs) continue;
    const x = laneX(moment.atMs, span, width);
    if (open.length > 0 && x - openX < markRoom(open.length)) {
      open.push(moment);
      continue;
    }
    if (open.length > 0) marks.push(closeMark(open, openX));
    open = [moment];
    openX = x;
  }
  if (open.length > 0) marks.push(closeMark(open, openX));
  return marks;
}

/** Reads a track where the pointer is: a mark within `reach` pixels on the moments row, else the stretch. */
export function readLaneAt(
  track: LaneTrack,
  cursor: LaneCursor,
  reach = MARK_DISTANCE,
): LaneReading | null {
  if (cursor.row === 'moments') {
    const mark = nearestMark(track.marks, cursor.x, reach);
    if (mark !== null) return momentsReading(mark);
  }
  return readStretch(track, cursor.x);
}

/**
 * The next thing to read from `cursor`: the stretch drawn in the next column that differs, or
 * the next mark, whichever comes first. Null at either end.
 */
export function stepLaneReading(
  track: LaneTrack,
  cursor: LaneCursor,
  direction: 1 | -1,
): LaneReading | null {
  const here = readStretch(track, cursor.x);
  return direction === 1 ? stepForward(track, cursor, here) : stepBack(track, cursor, here);
}

/** The first or the last thing to read on a track. */
export function laneReadingAtEdge(track: LaneTrack, edge: 'first' | 'last'): LaneReading | null {
  if (edge === 'first') return readStretch(track, 0);
  const last = track.marks[track.marks.length - 1];
  const stretch = readStretch(track, lastColumn(track));
  if (last !== undefined && (stretch === null || last.x >= stretch.cursor.x)) {
    return momentsReading(last);
  }
  return stretch;
}

/** How far the next mark has to stand from one of `count` moments. */
export function markRoom(count: number): number {
  return count === 1 ? MARK_DISTANCE : COUNT_ROOM + COUNT_DIGIT * String(count).length;
}

function closeMark(moments: readonly LaneMoment[], x: number): LaneMark {
  let lead = moments[0];
  for (const moment of moments) {
    if (lead !== undefined && SHAPE_RANK[moment.shape] > SHAPE_RANK[lead.shape]) lead = moment;
  }
  const shape = lead?.shape ?? 'dot';
  return {
    x,
    shape,
    tone: lead?.tone ?? (shape === 'diamond' ? 'info' : 'accent'),
    fromMs: moments[0]?.atMs ?? 0,
    toMs: moments[moments.length - 1]?.atMs ?? 0,
    moments,
  };
}

function columnTone(shares: ToneShares): LaneStretchTone {
  const { solid, thin, alert, hatched, absent } = shares;
  if (alert > 0) return 'alert';
  const seen = solid + thin;
  if (seen >= hatched + absent) return solid >= seen * SOLID_SHARE ? 'solid' : 'thin';
  return hatched >= absent ? 'hatched' : 'absent';
}

function pushBand(bands: LaneBand[], tone: LaneStretchTone, x0: number, x1: number): void {
  if (!(x1 > x0)) return;
  const last = bands[bands.length - 1];
  if (last !== undefined && last.tone === tone && last.x1 === x0) {
    bands[bands.length - 1] = { tone, x0: last.x0, x1 };
  } else {
    bands.push({ tone, x0, x1 });
  }
}

function nearestMark(marks: readonly LaneMark[], x: number, reach: number): LaneMark | null {
  let best: LaneMark | null = null;
  for (const mark of marks) {
    const distance = Math.abs(mark.x - x);
    if (distance <= reach && (best === null || distance < Math.abs(best.x - x))) best = mark;
  }
  return best;
}

function momentsReading(mark: LaneMark): LaneReading {
  return { kind: 'moments', cursor: { x: Math.floor(mark.x), row: 'moments' }, mark };
}

function lastColumn(track: LaneTrack): number {
  return Math.max(0, Math.floor(track.width) - 1);
}

function columnOf(track: LaneTrack, atMs: number): number {
  const x = laneX(atMs, track.span, Math.floor(track.width));
  return Math.min(lastColumn(track), Math.max(0, Math.floor(x)));
}

// The stretch a column shows: the one with most time in it, of the tone that is drawn there.
function columnStretch(track: LaneTrack, column: number): LaneStretch | null {
  const { span, stretches, width } = track;
  const tone = track.bands.find((band) => column >= band.x0 && column < band.x1)?.tone;
  const msPerColumn = (span.toMs - span.fromMs) / Math.max(1, Math.floor(width));
  const fromMs = span.fromMs + column * msPerColumn;
  const toMs = fromMs + msPerColumn;
  let best: LaneStretch | null = null;
  let bestMs = 0;
  for (let i = firstEndingAfter(stretches, fromMs); i < stretches.length; i += 1) {
    const stretch = stretches[i];
    if (stretch === undefined || stretch.fromMs >= toMs) break;
    if (tone !== undefined && stretch.tone !== tone) continue;
    const ms = Math.min(stretch.toMs, toMs) - Math.max(stretch.fromMs, fromMs);
    if (ms > bestMs) {
      best = stretch;
      bestMs = ms;
    }
  }
  return best;
}

function firstEndingAfter(stretches: readonly LaneStretch[], atMs: number): number {
  let lo = 0;
  let hi = stretches.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((stretches[mid]?.toMs ?? Infinity) <= atMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function readStretch(track: LaneTrack, x: number): LaneReading | null {
  const column = Math.min(lastColumn(track), Math.max(0, Math.floor(x)));
  const stretch = columnStretch(track, column);
  if (stretch === null) return null;
  let first = Math.min(column, columnOf(track, stretch.fromMs));
  while (first < column && columnStretch(track, first)?.id !== stretch.id) first += 1;
  return { kind: 'stretch', cursor: { x: first, row: 'stretches' }, stretch };
}

function stepForward(
  track: LaneTrack,
  cursor: LaneCursor,
  here: LaneReading | null,
): LaneReading | null {
  const mark = track.marks.find((item) =>
    cursor.row === 'moments' ? Math.floor(item.x) > cursor.x : Math.floor(item.x) >= cursor.x,
  );
  const next = nextStretch(track, cursor.x, here);
  if (mark === undefined) return next;
  if (next === null || Math.floor(mark.x) < next.cursor.x) return momentsReading(mark);
  return next;
}

function nextStretch(track: LaneTrack, x: number, here: LaneReading | null): LaneReading | null {
  const current = here?.kind === 'stretch' ? here.stretch : null;
  const id = current?.id ?? null;
  const from = Math.max(x + 1, current === null ? 0 : columnOf(track, current.toMs));
  for (let column = from; column <= lastColumn(track); column += 1) {
    const stretch = columnStretch(track, column);
    if (stretch !== null && stretch.id !== id) {
      return { kind: 'stretch', cursor: { x: column, row: 'stretches' }, stretch };
    }
  }
  return null;
}

function stepBack(
  track: LaneTrack,
  cursor: LaneCursor,
  here: LaneReading | null,
): LaneReading | null {
  const startX = here?.cursor.x ?? cursor.x;
  // From a mark, first the mark or the stretch start just before it.
  const limit = cursor.row === 'moments' ? cursor.x : startX;
  const mark = lastMarkBefore(track.marks, limit);
  const stretch =
    cursor.row === 'moments' ? here : startX > 0 ? readStretch(track, startX - 1) : null;
  if (mark === undefined) return stretch;
  if (stretch === null || Math.floor(mark.x) >= stretch.cursor.x) return momentsReading(mark);
  return stretch;
}

function lastMarkBefore(marks: readonly LaneMark[], limit: number): LaneMark | undefined {
  let found: LaneMark | undefined;
  for (const mark of marks) if (Math.floor(mark.x) < limit) found = mark;
  return found;
}

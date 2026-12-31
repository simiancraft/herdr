import { isRecord } from './guards.ts';
import type { FactoryColumn } from './types.ts';

/** Input order sets vertical order within each column. Height includes the phase heading. */
export interface DiagramBlock {
  id: string;
  column: FactoryColumn;
  height: number;
}

export interface DiagramBox extends DiagramBlock {
  left: number;
  top: number;
  width: number;
}

type DiagramPoint = readonly [number, number];

export interface DiagramRoute {
  from: string;
  to: string;
  points: DiagramPoint[];
}

export interface DiagramLayout {
  boxes: ReadonlyMap<string, DiagramBox>;
  routes: DiagramRoute[];
  width: number;
  height: number;
}

const COLUMNS: readonly FactoryColumn[] = ['carving', 'delivery', 'decisions'];
const MARGIN = 18;
const GAP = 34;
export const FACTORY_DIAGRAM_PAD_X = 40;
export const NARROW_DIAGRAM_BREAKPOINT_W = 760;
const STATION_LABEL_MIN_BUDGET_W = 220;
const STATION_GLYPH_SLOT_W = 20;
const MAX_STATION_GLYPHS = 7;

const VIEWPORT_BUCKET_PX = 32;
const EXACT_VIEWPORT_WIDTH_MAX = 1080;
const EXACT_VIEWPORT_HEIGHT_MAX = 560;
const RAIL_NAV_MIN_SLOT_W = 60;

// Terminal window metrics, measured in an isolated Herdr window with the default font
// (JetBrains Mono at 14px gives cells of 8 x 18px, at 16.8px cells of 10 x 22px).
const CELL_WIDTH_PER_FONT_PX = 0.6;
const LINE_HEIGHT_PER_FONT_PX = 1.32;
/** The block above the terminal that holds Herdr's `peek` bar. */
export const TERMINAL_BAR_H = 32;
/** The block below the terminal that keeps the keyboard until the terminal is clicked. */
export const TERMINAL_HOLD_H = 1;
/** The window's own frame, on each side. */
const TERMINAL_WINDOW_BORDER = 1;
const TERMINAL_MIN_COLS = 80;
const TERMINAL_MIN_ROWS = 24;
const TERMINAL_WINDOW_SHARE = 0.9;
/** A grid of this size is what a terminal starts with before any view has sized it. */
const UNSHOWN_COLS = 200;
const UNSHOWN_ROWS = 120;
const COMFORTABLE_COLS = 110;
const COMFORTABLE_ROWS = 34;
const COMFORTABLE_WINDOW_SHARE = 0.6;
const TERMINAL_CASCADE_STEP = 28;
const TERMINAL_CASCADE_ORIGIN = 24;
/** How many addresses keep their own place in the cascade before the list starts over. */
const TERMINAL_SLOT_LIMIT = 64;

export const INSPECTOR_W = 372;
export const INSPECTOR_BORDER_L = 1;
export const INSPECTOR_BODY_PAD = 16;

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** What Herdr's `settings()` says about the terminal's cells. */
export interface TerminalMetrics {
  /** Already includes the zoom. */
  readonly fontSize: number;
  readonly zoom: number;
  readonly cellWidth: number;
  readonly lineHeight: number;
  /** Unzoomed, on each side. */
  readonly paddingX: number;
  readonly paddingY: number;
}

/** Reads `settings()`, taking Herdr's defaults for whatever is missing or malformed. */
export function parseTerminalMetrics(raw: unknown): TerminalMetrics {
  const source = isRecord(raw) ? raw : {};
  const zoom = positive(source.zoom) ?? 1;
  const padding: readonly unknown[] = Array.isArray(source.terminal_padding)
    ? source.terminal_padding
    : [];
  return {
    fontSize: positive(source.font_size) ?? 14 * zoom,
    zoom,
    cellWidth: positive(source.terminal_cell_width) ?? 1,
    lineHeight: positive(source.terminal_line_height) ?? 1,
    paddingX: positive(padding[0]) ?? 6,
    paddingY: positive(padding[1]) ?? 18,
  };
}

/**
 * The `OverlaySpec` size that keeps a terminal's present columns and rows, bar and padding
 * included: at least 80x24, at most 90% of the Herdr window. A terminal that still has the
 * 200x120 it started with, or reports no size, has been shown nowhere as far as can be told;
 * it gets 110x34 in at most 60% of the window. Herdr multiplies these numbers by the zoom;
 * `viewport` is in window pixels. Without a viewport it is that share of the window.
 */
export function terminalWindowSize(opts: {
  cols: number | null;
  rows: number | null;
  metrics: TerminalMetrics;
  viewport: Size | null;
  /** Height of what the window holds besides the bar and the terminal. */
  extraHeight?: number;
}): Size {
  const { metrics, viewport } = opts;
  const unshown =
    opts.cols === null ||
    opts.rows === null ||
    (opts.cols === UNSHOWN_COLS && opts.rows === UNSHOWN_ROWS);
  const share = unshown ? COMFORTABLE_WINDOW_SHARE : TERMINAL_WINDOW_SHARE;
  if (!isValidViewportSize(viewport)) {
    return { width: share, height: share };
  }
  const { zoom, fontSize } = metrics;
  const cellW = Math.max(1, Math.floor(fontSize * CELL_WIDTH_PER_FONT_PX * metrics.cellWidth));
  const cellH = Math.max(1, Math.floor(fontSize * LINE_HEIGHT_PER_FONT_PX * metrics.lineHeight));
  const chromeW = 2 * (metrics.paddingX + TERMINAL_WINDOW_BORDER) * zoom;
  const chromeH =
    (TERMINAL_BAR_H + (opts.extraHeight ?? 0) + 2 * (metrics.paddingY + TERMINAL_WINDOW_BORDER)) *
    zoom;
  const fit = (cells: number | null, min: number, cell: number, chrome: number, room: number) => {
    const wanted = Math.ceil((Math.max(min, cells ?? min) * cell + chrome) / zoom - 1e-6);
    // Never 1 or less: Herdr would read that as a share of the window.
    return Math.max(2, Math.min(wanted, Math.floor((room * share) / zoom)));
  };
  return {
    width: fit(
      unshown ? COMFORTABLE_COLS : opts.cols,
      TERMINAL_MIN_COLS,
      cellW,
      chromeW,
      viewport.width,
    ),
    height: fit(
      unshown ? COMFORTABLE_ROWS : opts.rows,
      TERMINAL_MIN_ROWS,
      cellH,
      chromeH,
      viewport.height,
    ),
  };
}

/**
 * The top left of the `slot`th terminal window: each 28px right of and below the one before,
 * starting over on either axis before the window would leave the Herdr window.
 */
export function terminalWindowSpot(
  slot: number,
  size: Size,
  zoom: number,
  viewport: Size,
): { x: number; y: number } {
  const along = (extent: number, room: number) => {
    const slack = Math.max(0, Math.floor(room - extent * zoom));
    const origin = Math.min(TERMINAL_CASCADE_ORIGIN, Math.max(0, slack - TERMINAL_CASCADE_STEP));
    const places = Math.floor((slack - origin) / TERMINAL_CASCADE_STEP) + 1;
    return origin + (slot % places) * TERMINAL_CASCADE_STEP;
  };
  return { x: along(size.width, viewport.width), y: along(size.height, viewport.height) };
}

/** Which place in the cascade `address` has. A new address takes the next one. */
export function terminalWindowSlot(
  stored: unknown,
  address: string,
): { slot: number; next: { count: number; slots: Record<string, number> } } {
  const source = isRecord(stored) ? stored : {};
  const count = typeof source.count === 'number' && source.count >= 0 ? source.count : 0;
  const slots = new Map<string, number>();
  for (const [key, value] of Object.entries(isRecord(source.slots) ? source.slots : {})) {
    if (typeof value === 'number' && value >= 0) slots.set(key, value);
  }
  const known = slots.get(address);
  if (known !== undefined) {
    return { slot: known, next: { count, slots: Object.fromEntries(slots) } };
  }
  if (slots.size >= TERMINAL_SLOT_LIMIT) slots.clear();
  slots.set(address, count);
  return { slot: count, next: { count: count + 1, slots: Object.fromEntries(slots) } };
}

/**
 * Chooses 2x2 or 4-across layout for the 4 left-rail nav tabs from `railWidth`.
 * Guarantees every tab slot gets at least 60px of width so labels like 'Universe'
 * and 'Factories' are never truncated at either compact (196px) or wide (232px) rails.
 */
export function railNavLayout(railWidth: number): { columns: 2 | 4; slotWidth: number } {
  const inner = Math.max(0, Math.floor(railWidth) - 48);
  const fourSlot = Math.floor((inner - 12) / 4);
  if (fourSlot >= RAIL_NAV_MIN_SLOT_W) {
    return { columns: 4, slotWidth: fourSlot };
  }
  return { columns: 2, slotWidth: Math.floor((inner - 4) / 2) };
}

/**
 * Pure, path-independent viewport size quantizer.
 * Depends ONLY on `(rawW, rawH)` (never on prior width or resize direction), never
 * overestimates the real viewport, and keeps exact integer pixels on narrow/short windows.
 */
export function quantizeViewport(rawW: number, rawH: number): { width: number; height: number } {
  const safeW = Math.max(VIEWPORT_BUCKET_PX, Math.floor(rawW));
  const safeH = Math.max(VIEWPORT_BUCKET_PX, Math.floor(rawH));
  return {
    width:
      safeW < EXACT_VIEWPORT_WIDTH_MAX
        ? safeW
        : Math.floor(safeW / VIEWPORT_BUCKET_PX) * VIEWPORT_BUCKET_PX,
    height:
      safeH < EXACT_VIEWPORT_HEIGHT_MAX
        ? safeH
        : Math.floor(safeH / VIEWPORT_BUCKET_PX) * VIEWPORT_BUCKET_PX,
  };
}

const SYSTEM_CARD_CHROME_W = 54;
const SYSTEM_MIN_FRAME_SIZE = 120;
const SYSTEM_MAX_FRAME_SIZE = 320;
const SYSTEM_MIN_CARD_W = SYSTEM_MIN_FRAME_SIZE + SYSTEM_CARD_CHROME_W;
export const SYSTEM_ROW_SAFETY_MARGIN_W = 24;
const SYSTEM_INLINE_SHUTTLE_MIN_W = 900;
export const SYSTEM_SHUTTLE_SLOT_W = 84;

interface SystemPeerLayout {
  frameSize: number;
  cardWidth: number;
  padX: number;
  gap: number;
  compactCard: boolean;
  inlineShuttles: boolean;
  columnsPerRow: number;
  wrappedCount: number;
}

/**
 * Pure layout budget for the System scale peer grid.
 * Reserves `SYSTEM_ROW_SAFETY_MARGIN_W` (root border + scrollbar gutter + rounding) so
 * predicted `columnsPerRow` and actual GPUI flex rows agree at every width, and moves
 * shuttle connectors out of the horizontal row below 900px canvas width so demo also
 * fits 3 planets at 870x535 and 2 at 650x535.
 */
export function computeSystemPeerLayout(opts: {
  canvasWidth: number;
  canvasHeight: number;
  peerCount: number;
  shuttleCount?: number;
}): SystemPeerLayout {
  const peerCount = Math.max(0, Math.floor(opts.peerCount));
  const shuttleCount = Math.max(0, Math.floor(opts.shuttleCount ?? 0));
  const narrow = opts.canvasWidth < 740;
  const padX = narrow ? 16 : 20;
  const gap = narrow ? 10 : 14;
  const inlineShuttles = shuttleCount > 0 && opts.canvasWidth >= SYSTEM_INLINE_SHUTTLE_MIN_W;
  const effectiveShuttles = inlineShuttles ? shuttleCount : 0;
  const innerWidth = Math.max(
    SYSTEM_MIN_CARD_W,
    Math.floor(opts.canvasWidth) - padX * 2 - SYSTEM_ROW_SAFETY_MARGIN_W,
  );

  if (peerCount === 0) {
    return {
      frameSize: 180,
      cardWidth: 180 + SYSTEM_CARD_CHROME_W,
      padX,
      gap,
      compactCard: false,
      inlineShuttles: false,
      columnsPerRow: 1,
      wrappedCount: 0,
    };
  }

  const maxRowTarget = Math.min(4, peerCount);
  let columnsPerRow = 1;
  for (let cols = maxRowTarget; cols >= 1; cols -= 1) {
    const rowShuttles = Math.min(effectiveShuttles, Math.max(0, cols - 1));
    const neededMin =
      cols * SYSTEM_MIN_CARD_W + Math.max(0, cols - 1) * gap + rowShuttles * SYSTEM_SHUTTLE_SLOT_W;
    if (neededMin <= innerWidth) {
      columnsPerRow = cols;
      break;
    }
  }

  const rowShuttles = Math.min(effectiveShuttles, Math.max(0, columnsPerRow - 1));
  const widthForCards =
    innerWidth - Math.max(0, columnsPerRow - 1) * gap - rowShuttles * SYSTEM_SHUTTLE_SLOT_W;
  const maxCardWByWidth = Math.floor(widthForCards / columnsPerRow);
  const maxFrameByWidth = maxCardWByWidth - SYSTEM_CARD_CHROME_W;
  const maxFrameByHeight = Math.floor(opts.canvasHeight - 280);

  const frameSize = Math.max(
    SYSTEM_MIN_FRAME_SIZE,
    Math.min(
      SYSTEM_MAX_FRAME_SIZE,
      maxFrameByWidth,
      Math.max(SYSTEM_MIN_FRAME_SIZE, maxFrameByHeight),
    ),
  );
  const cardWidth = frameSize + SYSTEM_CARD_CHROME_W;
  const wrappedCount = Math.max(0, peerCount - columnsPerRow);

  return {
    frameSize,
    cardWidth,
    padX,
    gap,
    compactCard: frameSize < 150,
    inlineShuttles,
    columnsPerRow,
    wrappedCount,
  };
}

export function computeDiagramWidth(canvasWidth: number): number {
  return Math.max(300, Math.floor(canvasWidth) - FACTORY_DIAGRAM_PAD_X);
}

export function isNarrowDiagram(diagramWidth: number): boolean {
  return diagramWidth < NARROW_DIAGRAM_BREAKPOINT_W;
}

/**
 * Dynamic inline glyph cap for a station row inside a phase box of width `boxWidth`.
 * Reserves enough horizontal budget for the station code, readable label, and card count
 * before adding inline glyphs (0 at narrow 3-column widths like 1056px, up to 7 on wide canvases).
 */
export function stationGlyphLimit(boxWidth: number): number {
  if (boxWidth < STATION_LABEL_MIN_BUDGET_W) {
    return 0;
  }
  const extra = Math.floor((boxWidth - STATION_LABEL_MIN_BUDGET_W) / STATION_GLYPH_SLOT_W);
  return Math.min(MAX_STATION_GLYPHS, Math.max(0, extra));
}

/**
 * Pure deterministic layout and orthogonal connector routing for phase blocks.
 * Keep stations still while exploring exits; a narrow branch (< 760px or requested)
 * uses the whole canvas width for one column.
 */
export function layoutFactoryDiagram(
  blocks: readonly DiagramBlock[],
  width: number,
  edges: readonly Pick<DiagramRoute, 'from' | 'to'>[],
  requestedBranch?: FactoryColumn,
): DiagramLayout {
  const branch = requestedBranch ?? (isNarrowDiagram(width) ? 'delivery' : undefined);
  const visible = branch !== undefined ? [branch] : COLUMNS;
  const groups = visible.map((column) => blocks.filter((b) => b.column === column));
  const gutter = Math.round(Math.min(84, Math.max(40, width * 0.055)));
  const boxWidth = Math.floor(
    (width - 2 * MARGIN - gutter * (visible.length - 1)) / visible.length,
  );
  const height = Math.max(0, ...groups.map(span)) + 2 * MARGIN;
  const boxes = new Map<string, DiagramBox>();

  for (const [i, items] of groups.entries()) {
    const air = height - 2 * MARGIN - span(items);
    const extra = Math.floor(air / Math.max(1, items.length + 1));
    let top = MARGIN + Math.min(extra, i === 1 ? 0 : GAP);
    for (const block of items) {
      boxes.set(block.id, {
        ...block,
        top,
        left: MARGIN + i * (boxWidth + gutter),
        width: boxWidth,
      });
      top += block.height + GAP + extra;
    }
  }

  const routes: DiagramRoute[] = [];
  for (const { from, to } of edges) {
    if (from === to) continue;
    const a = boxes.get(from);
    const b = boxes.get(to);
    if (a !== undefined && b !== undefined) {
      routes.push({ from, to, points: waypoints(a, b, boxes, gutter) });
    }
  }

  return { boxes, routes, width, height };
}

export const MOON_BASE_THETA = -0.66;
export const MOON_DIAMETER_CARD = 26;
export const MOON_DIAMETER_ZOOM = 46;
export const MOON_MARK_OVERHANG_PX = 4;
export const MOON_CLEARANCE_PX = 4;
export const HELPER_PILL_HEIGHT_PX = 21;
export const HELPER_PILL_RESERVED_WIDTH_PX = 184;
export const MOON_LAYOUT_CACHE_MAX = 128;
const MAX_ORBITAL_MOONS = 10;
const MOON_BADGE_RADIUS_PX = 7;
const MOON_BADGE_INSET_PX = 3;
const FULL_CIRCLE = Math.PI * 2;
const ARC_SAMPLES = 720;
const ROTATION_STEP_RAD = Math.PI / 360;

interface PillRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface OrbitalMoonPosition {
  readonly left: number;
  readonly top: number;
  readonly theta: number;
}

interface PlanetMoonLayout {
  readonly diameter: number;
  readonly pillRect: PillRect | null;
  readonly positions: readonly OrbitalMoonPosition[];
  readonly mode: 'default' | 'rotated' | 'arc';
}

const moonLayoutCache = new Map<string, PlanetMoonLayout>();

/** Returns the current number of cached orbital moon layouts (for bounded-cache tests). */
export function planetMoonLayoutCacheSize(): number {
  return moonLayoutCache.size;
}

/**
 * Reserves the longest bottom-right helper pill rectangle for `frameSize` so status changes
 * (e.g. toggling `blocked` or `Last known`) never shift orbital click targets.
 */
export function computeHelperPillRect(frameSize: number): PillRect {
  const safeFrame = Math.max(0, Math.round(frameSize));
  const width = Math.min(safeFrame, HELPER_PILL_RESERVED_WIDTH_PX);
  const height = Math.min(safeFrame, HELPER_PILL_HEIGHT_PX);
  return {
    left: safeFrame - width,
    top: safeFrame - height,
    right: safeFrame,
    bottom: safeFrame,
  };
}

/**
 * True when a moon's hit circle AND its top-right waiting mark overhang (`right(-4), top(-4)`)
 * stay at least `MOON_CLEARANCE_PX` (4px) clear of the reserved bottom-right helper pill.
 */
export function isMoonClearOfPill(
  pos: Pick<OrbitalMoonPosition, 'left' | 'top'>,
  diameter: number,
  pill: PillRect,
): boolean {
  const horizClear =
    pos.left + diameter + MOON_MARK_OVERHANG_PX + MOON_CLEARANCE_PX <= pill.left ||
    pos.left >= pill.right + MOON_CLEARANCE_PX;
  const vertClear =
    pos.top + diameter + MOON_CLEARANCE_PX <= pill.top ||
    pos.top - MOON_MARK_OVERHANG_PX >= pill.bottom + MOON_CLEARANCE_PX;
  return horizClear || vertClear;
}

/**
 * True when two moons' hit circles AND their top-right waiting badge marks stay at least
 * `MOON_CLEARANCE_PX` (4px) apart.
 */
export function areMoonsClearOfEachOther(
  a: Pick<OrbitalMoonPosition, 'left' | 'top'>,
  b: Pick<OrbitalMoonPosition, 'left' | 'top'>,
  diameter: number,
): boolean {
  const half = diameter / 2;
  const ax = a.left + half;
  const ay = a.top + half;
  const bx = b.left + half;
  const by = b.top + half;
  if (Math.hypot(ax - bx, ay - by) < diameter + MOON_CLEARANCE_PX) {
    return false;
  }
  const aBadgeX = a.left + diameter - MOON_BADGE_INSET_PX;
  const aBadgeY = a.top + MOON_BADGE_INSET_PX;
  const bBadgeX = b.left + diameter - MOON_BADGE_INSET_PX;
  const bBadgeY = b.top + MOON_BADGE_INSET_PX;
  const badgeToMoonMin = MOON_BADGE_RADIUS_PX + half + MOON_CLEARANCE_PX;
  if (Math.hypot(aBadgeX - bx, aBadgeY - by) < badgeToMoonMin) {
    return false;
  }
  if (Math.hypot(bBadgeX - ax, bBadgeY - ay) < badgeToMoonMin) {
    return false;
  }
  if (
    Math.hypot(aBadgeX - bBadgeX, aBadgeY - bBadgeY) <
    MOON_BADGE_RADIUS_PX * 2 + MOON_CLEARANCE_PX
  ) {
    return false;
  }
  return true;
}

/**
 * Pure orbital placement for direct moons around a planet frame (shared by system cards and zoom):
 * 1. Keeps the default `-0.66 + i * 2pi / n` full-circle layout whenever nothing overlaps the
 *    reserved helper pill or another moon (wide zoom stays unchanged).
 * 2. Otherwise searches for the smallest full-circle rotation (`|delta| <= pi / n`, preserving
 *    moon order, breaking exact step ties counter-clockwise via `-absDelta` first) that clears
 *    the reserved pill with >= 4px margin on hit circles and waiting marks.
 * 3. If no full-circle rotation works, distributes moons evenly along the longest clear open arc,
 *    capping count only when geometry requires to preserve >= 4px clearance.
 *
 * Results are deeply frozen and memoized in a bounded cache keyed by rounded frame size,
 * scale, clamped moon count, and pill presence.
 */
export function layoutPlanetMoons(opts: {
  frameSize: number;
  scale: 'card' | 'zoom';
  moonCount: number;
  hasHelperPill?: boolean;
}): PlanetMoonLayout {
  const diameter = opts.scale === 'zoom' ? MOON_DIAMETER_ZOOM : MOON_DIAMETER_CARD;
  const count = Math.min(MAX_ORBITAL_MOONS, Math.max(0, Math.floor(opts.moonCount)));
  const frameSize = count === 0 ? 0 : Math.max(diameter, Math.round(opts.frameSize));
  const hasPill = opts.hasHelperPill !== false;
  const cacheKey = `${frameSize}:${opts.scale}:${count}:${hasPill ? 1 : 0}`;
  const cached = moonLayoutCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const computed = computePlanetMoons(frameSize, diameter, count, hasPill);
  const frozen = freezeMoonLayout(computed);
  if (moonLayoutCache.size >= MOON_LAYOUT_CACHE_MAX) {
    const oldestKey = moonLayoutCache.keys().next().value;
    if (oldestKey !== undefined) {
      moonLayoutCache.delete(oldestKey);
    }
  }
  moonLayoutCache.set(cacheKey, frozen);
  return frozen;
}

/**
 * Selects up to `maxCount` orbital moons while strictly respecting the geometric cap:
 * preserves selected first, then blocked/waiting/error priority, then remaining moons,
 * and returns the chosen moons in their original relative order.
 */
export function selectOrbitalMoons<T>(
  moons: readonly T[],
  maxCount: number,
  isPriority: (moon: T) => boolean,
  isSelected?: (moon: T) => boolean,
): T[] {
  const limit = Math.max(0, Math.floor(maxCount));
  if (limit === 0 || moons.length === 0) return [];
  if (moons.length <= limit) return [...moons];

  const picked = new Set<number>();
  const addMatching = (pred: (moon: T) => boolean): void => {
    for (let i = 0; i < moons.length && picked.size < limit; i += 1) {
      if (picked.has(i)) continue;
      const item = moons[i];
      if (item !== undefined && pred(item)) {
        picked.add(i);
      }
    }
  };

  if (isSelected) addMatching(isSelected);
  addMatching(isPriority);
  addMatching(() => true);

  const orderedIndices = [...picked].sort((a, b) => a - b);
  const result: T[] = [];
  for (const idx of orderedIndices) {
    const item = moons[idx];
    if (item !== undefined) result.push(item);
  }
  return result;
}

function isValidViewportSize(
  size: { width: number; height: number } | null | undefined,
): size is { width: number; height: number } {
  return (
    size !== null &&
    size !== undefined &&
    Number.isFinite(size.width) &&
    Number.isFinite(size.height) &&
    size.width > 0 &&
    size.height > 0
  );
}

function span(items: readonly DiagramBlock[]): number {
  return items.reduce((h, block) => h + block.height, 0) + Math.max(0, items.length - 1) * GAP;
}

function waypoints(
  a: DiagramBox,
  b: DiagramBox,
  boxes: ReadonlyMap<string, DiagramBox>,
  gutter: number,
): DiagramPoint[] {
  const ax = a.left;
  const bx = b.left;
  const ay = a.top + 11;
  const by = b.top + 22;
  const w = a.width;

  if (ax === bx) {
    const bottom = a.top + a.height;
    const adjacent =
      bottom < b.top &&
      ![...boxes.values()].some((o) => o.left === ax && o.top > bottom && o.top < b.top);
    if (adjacent) {
      return [
        [ax + w / 2, bottom],
        [ax + w / 2, b.top - 3],
      ];
    }
    // Same-column upward return (e.g. Review -> Work rework): finish with an uphill arrowhead
    // pointing straight up into the bottom edge of `b` without crossing any block.
    const bBottom = b.top + b.height;
    if (a.top > bBottom) {
      const uphillX = ax + Math.round(w * 0.72);
      const adjacentUp = ![...boxes.values()].some(
        (o) => o.left === ax && o.top >= bBottom && o.top + o.height <= a.top,
      );
      if (adjacentUp) {
        return [
          [uphillX, a.top],
          [uphillX, bBottom + 3],
        ];
      }
      const sign = a.column === 'decisions' ? -1 : 1;
      const x = ax + (sign > 0 ? w : 0);
      const lane = x + sign * 12;
      const gapY = bBottom + Math.min(12, Math.floor(GAP / 2));
      return [
        [x, ay],
        [lane, ay],
        [lane, gapY],
        [uphillX, gapY],
        [uphillX, bBottom + 3],
      ];
    }
    const sign = a.column === 'decisions' ? -1 : 1;
    const x = ax + (sign > 0 ? w : 0);
    const lane = x + sign * 12;
    return [
      [x, ay],
      [lane, ay],
      [lane, by],
      [x + 3 * sign, by],
    ];
  }

  const dir = Math.sign(bx - ax);
  const x = ax + (dir > 0 ? w : 0);
  const end = bx + (dir > 0 ? 0 : w);
  if (Math.abs(bx - ax) > w + gutter) {
    const startLane = x + (dir * gutter) / 2;
    const endLane = end - (dir * gutter) / 2;
    return [
      [x, ay],
      [startLane, ay],
      [startLane, 8],
      [endLane, 8],
      [endLane, by],
      [end - 3 * dir, by],
    ];
  }

  const lane = x + dir * gutter * 0.4;
  if (ay === by) {
    return [
      [x, ay],
      [end - 3 * dir, by],
    ];
  }

  return [
    [x, ay],
    [lane, ay],
    [lane, by],
    [end - 3 * dir, by],
  ];
}

function freezeMoonLayout(layout: PlanetMoonLayout): PlanetMoonLayout {
  const frozenPill = layout.pillRect !== null ? Object.freeze({ ...layout.pillRect }) : null;
  const frozenPositions = Object.freeze(layout.positions.map((p) => Object.freeze({ ...p })));
  return Object.freeze({
    diameter: layout.diameter,
    pillRect: frozenPill,
    positions: frozenPositions,
    mode: layout.mode,
  });
}

function moonPositionAt(frameSize: number, diameter: number, theta: number): OrbitalMoonPosition {
  const radius = Math.max(0, (frameSize - diameter) / 2);
  return {
    left: Math.round(radius * (1 + Math.cos(theta))),
    top: Math.round(radius * (1 + Math.sin(theta))),
    theta,
  };
}

function allPairsClear(positions: readonly OrbitalMoonPosition[], diameter: number): boolean {
  for (let i = 0; i < positions.length; i += 1) {
    const a = positions[i];
    if (!a) continue;
    for (let j = i + 1; j < positions.length; j += 1) {
      const b = positions[j];
      if (b && !areMoonsClearOfEachOther(a, b, diameter)) {
        return false;
      }
    }
  }
  return true;
}

function positionsFit(
  positions: readonly OrbitalMoonPosition[],
  diameter: number,
  pill: PillRect | null,
): boolean {
  if (pill !== null) {
    for (const pos of positions) {
      if (!isMoonClearOfPill(pos, diameter, pill)) {
        return false;
      }
    }
  }
  return allPairsClear(positions, diameter);
}

function computePlanetMoons(
  frameSize: number,
  diameter: number,
  count: number,
  hasPill: boolean,
): PlanetMoonLayout {
  if (count === 0) {
    return { diameter, pillRect: null, positions: [], mode: 'default' };
  }

  const pillRect = hasPill ? computeHelperPillRect(frameSize) : null;

  // 1. Default (-0.66) then smallest rotation |delta| <= pi / count preserving clockwise order
  const maxDelta = Math.PI / count;
  const maxSteps = Math.ceil(maxDelta / ROTATION_STEP_RAD);
  for (let step = 0; step <= maxSteps; step += 1) {
    const absDelta = Math.min(maxDelta, step * ROTATION_STEP_RAD);
    const deltas = step === 0 ? [0] : [-absDelta, absDelta];
    for (const delta of deltas) {
      const positions: OrbitalMoonPosition[] = [];
      for (let i = 0; i < count; i += 1) {
        positions.push(
          moonPositionAt(frameSize, diameter, MOON_BASE_THETA + delta + (i * FULL_CIRCLE) / count),
        );
      }
      if (positionsFit(positions, diameter, pillRect)) {
        return {
          diameter,
          pillRect,
          positions,
          mode: step === 0 ? 'default' : 'rotated',
        };
      }
    }
  }

  // 2. Longest contiguous clear open arc around the orbit; cap count only when geometry requires
  const clearFlags: boolean[] = [];
  for (let i = 0; i < ARC_SAMPLES; i += 1) {
    const theta = (i * FULL_CIRCLE) / ARC_SAMPLES;
    const pos = moonPositionAt(frameSize, diameter, theta);
    clearFlags.push(pillRect === null || isMoonClearOfPill(pos, diameter, pillRect));
  }

  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < ARC_SAMPLES; i += 1) {
    if (clearFlags[i] && !clearFlags[(i - 1 + ARC_SAMPLES) % ARC_SAMPLES]) {
      let len = 0;
      while (len < ARC_SAMPLES && clearFlags[(i + len) % ARC_SAMPLES]) {
        len += 1;
      }
      if (len > bestLen) {
        bestLen = len;
        bestStart = i;
      }
    }
  }

  if (bestLen === 0 && clearFlags[0]) {
    bestStart = 0;
    bestLen = ARC_SAMPLES;
  }

  if (bestLen > 0) {
    const startRad = (bestStart * FULL_CIRCLE) / ARC_SAMPLES;
    const spanRad = ((bestLen - 1) * FULL_CIRCLE) / ARC_SAMPLES;
    for (let k = count; k >= 1; k -= 1) {
      const positions: OrbitalMoonPosition[] = [];
      for (let i = 0; i < k; i += 1) {
        const theta = k === 1 ? startRad + spanRad / 2 : startRad + (i * spanRad) / (k - 1);
        positions.push(moonPositionAt(frameSize, diameter, theta));
      }
      if (positionsFit(positions, diameter, pillRect)) {
        return { diameter, pillRect, positions, mode: 'arc' };
      }
    }
  }

  return { diameter, pillRect, positions: [], mode: 'arc' };
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

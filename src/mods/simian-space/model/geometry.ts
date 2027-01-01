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
/** What `HUMAN DECISIONS`, `Exits` with its icon, and `5 to decide` take on one line, measured in a window. */
const COUNT_WORDS_MIN_BOX_W = 284;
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
const SYSTEM_MIN_FRAME_SIZE = 150;
const SYSTEM_MAX_FRAME_SIZE = 360;
/** A frame this high fits even where the canvas is low; the screen then scrolls. */
const SYSTEM_EASY_FRAME_SIZE = 230;
/** Height of a card besides its planet. */
const SYSTEM_CARD_REST_H = 420;
/** As many planets as the width is shared between; more scroll sideways. */
const SYSTEM_SHARED_COLUMNS = 3;
export const SYSTEM_SHUTTLE_SLOT_W = 84;
/** What shows of the next card at either edge where more planets follow. */
const SYSTEM_PEEK_W = 28;

interface SystemRowLayout {
  frameSize: number;
  cardWidth: number;
  padX: number;
  gap: number;
  compactCard: boolean;
}

/**
 * Sizes the cards of the System scale's one row: as large as the height gives them, shrunk so
 * that up to three planets and the connectors between them share the width. Where more planets
 * follow, a part of the next card stays in view at the edge.
 */
export function computeSystemRowLayout(opts: {
  canvasWidth: number;
  canvasHeight: number;
  peerCount: number;
  shuttleCount?: number;
}): SystemRowLayout {
  const narrow = opts.canvasWidth < 740;
  const padX = narrow ? 16 : 20;
  const gap = narrow ? 10 : 14;
  const columns = Math.max(1, Math.min(SYSTEM_SHARED_COLUMNS, Math.floor(opts.peerCount)));
  const shuttles = Math.max(0, Math.min(Math.floor(opts.shuttleCount ?? 0), columns - 1));
  const room = Math.floor(opts.canvasWidth) - padX * 2;
  const byHeight = Math.max(SYSTEM_EASY_FRAME_SIZE, opts.canvasHeight - SYSTEM_CARD_REST_H);
  const connectors = (cards: number) => Math.min(shuttles, cards - 1) * SYSTEM_SHUTTLE_SLOT_W;
  const frameFor = (cards: number, width: number) => {
    const shared = Math.floor((width - (cards - 1) * gap - connectors(cards)) / cards);
    return Math.floor(Math.min(SYSTEM_MAX_FRAME_SIZE, shared - SYSTEM_CARD_CHROME_W, byHeight));
  };
  let frameSize = Math.max(SYSTEM_MIN_FRAME_SIZE, frameFor(columns, room));
  const stride = frameSize + SYSTEM_CARD_CHROME_W + gap;
  const whole = Math.max(1, Math.floor((room + gap - connectors(columns)) / stride));
  if (whole < opts.peerCount) {
    const frameBeside = (cards: number) => frameFor(cards, room - 2 * (gap + SYSTEM_PEEK_W));
    const fits = whole === 1 || frameBeside(whole) >= SYSTEM_MIN_FRAME_SIZE;
    const wanted = fits ? Math.min(frameSize, frameBeside(whole)) : frameBeside(whole - 1);
    frameSize = Math.max(SYSTEM_MIN_FRAME_SIZE, wanted);
  }
  return {
    frameSize,
    cardWidth: frameSize + SYSTEM_CARD_CHROME_W,
    padX,
    gap,
    compactCard: frameSize < 180,
  };
}

export function computeDiagramWidth(canvasWidth: number): number {
  return Math.max(0, Math.floor(canvasWidth) - FACTORY_DIAGRAM_PAD_X);
}

export function isNarrowDiagram(diagramWidth: number): boolean {
  return diagramWidth < NARROW_DIAGRAM_BREAKPOINT_W;
}

/** Whether a phase box is so narrow that its counts drop their words, to leave the names whole. */
export function hasShortCounts(boxWidth: number): boolean {
  return boxWidth < COUNT_WORDS_MIN_BOX_W;
}

/** Whether a station row has room for how many cards stand behind its drawings; the total stays. */
export function hasGlyphRest(boxWidth: number): boolean {
  return boxWidth >= STATION_LABEL_MIN_BUDGET_W;
}

/**
 * Dynamic inline glyph cap for a station row inside a phase box of width `boxWidth`.
 * Reserves enough horizontal budget for the station code, readable label, and card count
 * before adding inline glyphs, up to 7 on wide canvases. One always stays: words go first.
 */
export function stationGlyphLimit(boxWidth: number): number {
  const extra = Math.floor((boxWidth - STATION_LABEL_MIN_BUDGET_W) / STATION_GLYPH_SLOT_W);
  return Math.min(MAX_STATION_GLYPHS, Math.max(1, extra));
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

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

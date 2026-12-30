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

export const ASSIST_MAX_WIDTH = 780;
export const ASSIST_MAX_HEIGHT = 520;
export const ASSIST_MARGIN_X = 48;
export const ASSIST_MARGIN_Y = 48;
export const ASSIST_MIN_WIDTH = 480;
export const ASSIST_MIN_HEIGHT = 300;
export const ASSIST_WINDOW_SHARE = 0.9;

/**
 * Sizes the Assist overlay window per dimension for Herdr's `OverlaySpec`:
 * - When `viewport - margin` is at least the usable minimum (`480` wide, `300` high),
 *   returns pixels capped at `780x520` (`min(max, viewport - margin)`).
 * - Otherwise (narrow pane, short window, or unknown viewport), returns `0.9` (a 90% share
 *   of the host window) so the overlay never shrinks below usable size or runs off screen.
 */
export function computeAssistOverlaySize(
  viewport: { width: number; height: number } | null | undefined,
): { width: number; height: number } {
  if (
    viewport === null ||
    viewport === undefined ||
    !Number.isFinite(viewport.width) ||
    !Number.isFinite(viewport.height) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return { width: ASSIST_WINDOW_SHARE, height: ASSIST_WINDOW_SHARE };
  }
  const availW = Math.floor(viewport.width) - ASSIST_MARGIN_X;
  const availH = Math.floor(viewport.height) - ASSIST_MARGIN_Y;
  const width =
    availW >= ASSIST_MIN_WIDTH ? Math.min(ASSIST_MAX_WIDTH, availW) : ASSIST_WINDOW_SHARE;
  const height =
    availH >= ASSIST_MIN_HEIGHT ? Math.min(ASSIST_MAX_HEIGHT, availH) : ASSIST_WINDOW_SHARE;
  return { width, height };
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

function span(items: readonly DiagramBlock[]): number {
  return items.reduce((h, block) => h + block.height, 0) + Math.max(0, items.length - 1) * GAP;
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

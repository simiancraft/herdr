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

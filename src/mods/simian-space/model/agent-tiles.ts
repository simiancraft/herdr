/** Sizes of an agent tile and the pure arithmetic of its scrolling grid, in pixels. */

export const TILE_GAP = 8;
export const TILE_MIN_WIDTH = 258;
const NARROW_WIDTH = 306;
const METRIC_LINE = 18;

/** The place each part of a tile keeps, whatever it holds. */
export const TILE_SLOT = {
  name: 24,
  software: 24,
  header: 59,
  orbit: 112,
  usageLine: 18,
  usage: 52,
  footer: 28,
  border: 2,
} as const;

interface TileContent {
  readonly width: number;
  readonly usageOff: boolean;
  /** Height of the flow line and chart, or 0 when they are not shown. */
  readonly flow: number;
}

/** Narrow tiles move the age and helper counts below the planet. */
export function tileInfoHeight(usageOff: boolean): number {
  return (usageOff ? 2 * METRIC_LINE + 5 : METRIC_LINE) + 4;
}

export function tileHeight({ width, usageOff, flow }: TileContent): number {
  return (
    TILE_SLOT.border +
    TILE_SLOT.header +
    TILE_SLOT.orbit +
    (usageOff ? 0 : TILE_SLOT.usage) +
    (width < NARROW_WIDTH ? tileInfoHeight(usageOff) : flow) +
    TILE_SLOT.footer
  );
}

/** As many columns as fit, and the tiles that Page Up and Page Down step over. */
export function tileGrid(width: number, height: number): { columns: number; page: number } {
  const available = width - (width < NARROW_WIDTH ? 16 : 48);
  const columns = Math.max(1, Math.floor((available + TILE_GAP) / (TILE_MIN_WIDTH + TILE_GAP)));
  const rows = Math.max(1, Math.floor((height - 210) / 316));
  return { columns, page: columns * rows };
}

/** Rows of one height and the part of them on screen. */
export interface TileRows {
  readonly count: number;
  readonly stride: number;
  readonly gap: number;
  readonly view: number;
}

/** Half-open range of the rows on screen, with one more above and below. */
export function drawnRows(rows: TileRows, offset: number): { start: number; end: number } {
  const first = Math.floor(offset / rows.stride);
  const last = Math.ceil((offset + rows.view) / rows.stride);
  return { start: Math.max(0, first - 1), end: Math.min(rows.count, last + 1) };
}

/** The offset a scroll area can really hold. */
export function clampOffset(rows: TileRows, offset: number): number {
  return Math.max(0, Math.min(offset, rows.count * rows.stride - rows.gap - rows.view));
}

/** Where the host puts the area to show one row: only as far as needed. */
export function revealedOffset(rows: TileRows, offset: number, row: number): number {
  const top = row * rows.stride;
  const height = rows.stride - rows.gap;
  if (top < offset || height > rows.view) return top;
  return Math.max(offset, top + height - rows.view);
}

/** The row to reveal so that `top` becomes the first full row. */
export function rowToReveal(rows: TileRows, offset: number, top: number): number {
  if (top * rows.stride <= offset) return Math.max(0, top);
  return Math.min(rows.count - 1, top + fullRows(rows) - 1);
}

export function fullRows(rows: TileRows): number {
  return Math.max(1, Math.floor((rows.view + rows.gap) / rows.stride));
}

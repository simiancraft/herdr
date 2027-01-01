import type { SnapshotIndex } from '../select/snapshot-index.ts';

interface Point {
  x: number;
  y: number;
}
interface Box extends Point {
  width: number;
  height: number;
}
interface Lens extends Point {
  zoom: number;
  fitZoom: number;
}
/**
 * Whether the small map is there to be seen and to be reached with the keys: it needs room, places
 * to show, and, on an agent's own screen, that agent. `openId` is left out on other screens.
 */
export function showsSmallMap(
  index: SnapshotIndex,
  availableWidth: number,
  openId?: string | null,
): boolean {
  if (availableWidth < 160 || index.machineById.size === 0) return false;
  return openId === undefined || (openId !== null && index.bodyById.has(openId));
}

export function projection(bounds: Box, width: number, height: number) {
  const scale = Math.min((width - 16) / bounds.width, (height - 16) / bounds.height);
  const x = width / 2 - (bounds.x + bounds.width / 2) * scale;
  const y = height / 2 - (bounds.y + bounds.height / 2) * scale;
  return {
    scale,
    width,
    height,
    point: (p: Point) => ({ x: x + p.x * scale, y: y + p.y * scale }),
  };
}

// Atlas is metric. In a hierarchy or a detail screen the box expresses the
// current level around its geographic anchor instead of imaginary world pixels.
export function footprint(
  map: ReturnType<typeof projection>,
  lens: Lens,
  w: number,
  h: number,
  anchor?: Point,
  level?: number,
) {
  const ratio = level ?? Math.min(1, lens.fitZoom / lens.zoom);
  const center =
    anchor ?? map.point({ x: (w / 2 - lens.x) / lens.zoom, y: (h / 2 - lens.y) / lens.zoom });
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const width = clamp(anchor ? map.width * ratio : (w * map.scale) / lens.zoom, 10, map.width);
  const height = clamp(anchor ? map.height * ratio : (h * map.scale) / lens.zoom, 8, map.height);
  return {
    width,
    height,
    x: clamp(center.x - width / 2, 0, map.width - width),
    y: clamp(center.y - height / 2, 0, map.height - height),
  };
}
export function destination(lens: Lens, w: number, h: number, point: Point, minimumZoom: number) {
  const zoom =
    lens.zoom <= lens.fitZoom + 0.001
      ? Math.min(6, Math.max(minimumZoom, lens.fitZoom * 2.4))
      : lens.zoom;
  return { x: w / 2 - point.x * zoom, y: h / 2 - point.y * zoom, zoom };
}

export function miniSize(w: number, mode: 'atlas' | 'tree' | 'cards') {
  const compact = w < 720;
  return {
    width: compact ? 132 : 184,
    height: compact ? 76 : 104,
    bottom: mode === 'atlas' && compact ? 86 : mode === 'cards' ? 12 : 52,
  };
}

/** What the small map takes of its corner: its frame, the bar below its picture, and its margins. */
export function miniCorner(w: number, mode: 'atlas' | 'tree' | 'cards') {
  const { width, height, bottom } = miniSize(w, mode);
  return { width: width + 16, height: height + 46 + bottom + 8 };
}

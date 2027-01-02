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
export function projection(bounds: Box, width: number, height: number) {
  const scale = Math.min((width - 16) / bounds.width, (height - 16) / bounds.height);
  const x = width / 2 - (bounds.x + bounds.width / 2) * scale;
  const y = height / 2 - (bounds.y + bounds.height / 2) * scale;
  return {
    scale,
    width,
    height,
    point: (p: Point) => ({ x: x + p.x * scale, y: y + p.y * scale }),
    /** The place on the map under a point of the picture. */
    world: (p: Point) => ({ x: (p.x - x) / scale, y: (p.y - y) / scale }),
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

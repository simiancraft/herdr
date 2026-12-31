/**
 * GPUI vector path adapter (`PathBuilder` + `window.paint_path`) for
 * canvas and chart primitives (`sparkline`, `line-chart`, `area-chart`,
 * `bar-chart`, `pie-chart`, `radar-chart`, `radial-chart`, `trend-chart`,
 * `tick-strip`, `lane-chart`, and `flow-graph`).
 *
 * Keeps `PathBuilder` tracing and host capability checks in one place while
 * avoiding bare numeric style literals outside `skins/`.
 */

import { Background, type Color, div, type NativeElement, type Path, PathBuilder } from 'gpui-kit';

type VectorPoint = readonly [number, number];

export interface VectorShapeSpec {
  readonly id: string;
  readonly points: readonly VectorPoint[];
  /** Further polylines in the same path, such as the parts of an interrupted line. */
  readonly moreLines?: readonly (readonly VectorPoint[])[] | undefined;
  readonly closed?: boolean | undefined;
  /** A color, or a native pattern or gradient. */
  readonly fill?: Color | Background | undefined;
  readonly fillOpacity?: number | undefined;
  /** Opacity at the lower end; the fill fades to it from `fillOpacity` at the top. Needs a `#rrggbb` fill. */
  readonly fillOpacityBelow?: number | undefined;
  readonly strokeColor?: Color | undefined;
  readonly strokeOpacity?: number | undefined;
  readonly strokeWidth?: number | undefined;
  readonly dashArray?: readonly number[] | undefined;
}

export interface VectorSurfaceOptions {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly VectorShapeSpec[];
  /** Reuse immutable GPUI paths only when the same frozen geometry is redrawn. */
  readonly reusePaths?: boolean;
  /** Put before each shape's id, so one frozen shape can be drawn on several surfaces. */
  readonly shapeIdPrefix?: string | undefined;
  readonly overlayNodes?: readonly NativeElement[] | undefined;
}

interface AmbientVectorPaintWindow {
  paint_path?: (path: Path, background: Background | Color) => NativeElement;
}

/** Reports whether the active GPUI runtime or stand-in exposes `PathBuilder` + `window.paint_path`. */
export function hasVectorCanvasSupport(): boolean {
  const win = (globalThis as { window?: AmbientVectorPaintWindow }).window;
  return (
    typeof win?.paint_path === 'function' &&
    typeof PathBuilder?.fill === 'function' &&
    typeof PathBuilder?.stroke === 'function'
  );
}

/** Gradient angle in degrees that starts at the top edge. */
const FROM_TOP = 180;
const fills = new WeakMap<VectorShapeSpec, Path>();
const strokes = new WeakMap<VectorShapeSpec, Path>();

/**
 * Paints an open polyline or closed polygon (`fill`, `stroke`, or both), and any further
 * `moreLines` in the same path, into an absolute full-box overlay layer.
 */
export function paintVectorShape(
  spec: VectorShapeSpec,
  reusePaths = false,
  idPrefix = '',
): NativeElement | null {
  if (!hasVectorCanvasSupport() || spec.points.length < 2) {
    return null;
  }

  const closed = spec.closed ?? false;
  const layer = div().id(`${idPrefix}${spec.id}`).absolute().inset_0();
  let painted = false;

  if (spec.fill !== undefined && closed && spec.points.length >= 3) {
    let path = reusePaths ? fills.get(spec) : undefined;
    if (!path) {
      const fillBuilder = PathBuilder.fill();
      traceVectorPoints(fillBuilder, spec.points, true);
      for (const line of spec.moreLines ?? []) traceVectorPoints(fillBuilder, line, true);
      path = fillBuilder.build();
      if (reusePaths) fills.set(spec, path);
    }
    const fillBg =
      spec.fillOpacityBelow !== undefined && typeof spec.fill === 'string'
        ? resolveFadingBackground(spec.fill, spec.fillOpacity ?? 1, spec.fillOpacityBelow)
        : resolveFillBackground(spec.fill, spec.fillOpacity);
    const fillNode = invokeHostPaintPath(path, fillBg);
    if (fillNode !== null) {
      layer.child(fillNode);
      painted = true;
    }
  }

  if (spec.strokeColor !== undefined && (spec.strokeWidth ?? 0) > 0) {
    let path = reusePaths ? strokes.get(spec) : undefined;
    if (!path) {
      const strokeBuilder = PathBuilder.stroke(spec.strokeWidth ?? 1);
      if (spec.dashArray !== undefined && spec.dashArray.length > 0) {
        strokeBuilder.dash_array(spec.dashArray);
      }
      traceVectorPoints(strokeBuilder, spec.points, closed);
      for (const line of spec.moreLines ?? []) traceVectorPoints(strokeBuilder, line, closed);
      path = strokeBuilder.build();
      if (reusePaths) strokes.set(spec, path);
    }
    const strokeBg = resolveFillBackground(spec.strokeColor, spec.strokeOpacity);
    const strokeNode = invokeHostPaintPath(path, strokeBg);
    if (strokeNode !== null) {
      layer.child(strokeNode);
      painted = true;
    }
  }

  return painted ? layer : null;
}

/**
 * Renders a bounded relative vector surface of `(width, height)` stacking
 * painted vector paths underneath optional interactive/label `overlayNodes`.
 */
export function renderVectorSurface(options: VectorSurfaceOptions): NativeElement {
  const surface = div()
    .id(options.id)
    .relative()
    .overflow_hidden()
    .w(options.width)
    .h(options.height);

  for (const shape of options.shapes) {
    const painted = paintVectorShape(shape, options.reusePaths, options.shapeIdPrefix);
    if (painted !== null) {
      surface.child(painted);
    }
  }

  if (options.overlayNodes !== undefined && options.overlayNodes.length > 0) {
    surface.children(options.overlayNodes);
  }

  return surface;
}

function traceVectorPoints(
  builder: PathBuilder,
  points: readonly VectorPoint[],
  closed: boolean,
): void {
  const first = points[0];
  if (first === undefined) return;
  builder.move_to(first[0], first[1]);
  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i];
    if (pt !== undefined) {
      builder.line_to(pt[0], pt[1]);
    }
  }
  if (closed) {
    builder.close();
  }
}

function resolveFillBackground(
  fill: Color | Background,
  opacity: number | undefined,
): Background | Color {
  if (opacity === undefined || opacity >= 1) return fill;
  if (typeof fill !== 'string') return fill.opacity(Math.max(0, opacity));
  return typeof Background?.solid === 'function'
    ? Background.solid(fill).opacity(Math.max(0, opacity))
    : fill;
}

function resolveFadingBackground(color: Color, above: number, below: number): Background | Color {
  if (color.length !== 7 || typeof Background?.linear_gradient !== 'function') {
    return resolveFillBackground(color, above);
  }
  return Background.linear_gradient(FROM_TOP, withOpacity(color, above), withOpacity(color, below));
}

function withOpacity(color: Color, opacity: number): Color {
  const alpha = Math.round(Math.min(1, Math.max(0, opacity)) * 255);
  return `${color}${alpha.toString(16).padStart(2, '0')}` as Color;
}

function invokeHostPaintPath(path: Path, paint: Background | Color): NativeElement | null {
  const win = (globalThis as { window?: AmbientVectorPaintWindow }).window;
  if (typeof win?.paint_path !== 'function') return null;
  return win.paint_path(path, paint);
}

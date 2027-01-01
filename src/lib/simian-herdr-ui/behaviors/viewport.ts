/**
 * Pure 2D viewport pan, zoom-toward-pointer, fit-to-bounds, and bounded crop
 * rectangle geometry for `viewport`, `flow-graph`, and `image-cropper`.
 *
 * Pure TypeScript with zero host or UI-layer imports.
 */

export interface ViewportPoint {
  readonly x: number;
  readonly y: number;
}

export interface ViewportSize {
  readonly width: number;
  readonly height: number;
}

export interface ViewportBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ViewportTransform {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

export interface ViewportLimits {
  readonly minZoom?: number | undefined;
  readonly maxZoom?: number | undefined;
}

export interface FitBoundsOptions extends ViewportLimits {
  readonly padding?: number | undefined;
}

interface WheelZoomEventInput {
  readonly deltaY: number;
  readonly localX?: number | undefined;
  readonly localY?: number | undefined;
}

export interface CropRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CropClampOptions {
  readonly minWidth?: number | undefined;
  readonly minHeight?: number | undefined;
  readonly aspectRatio?: number | null | undefined;
}

const DEFAULT_MIN_ZOOM = 0.25;
const DEFAULT_MAX_ZOOM = 4;
const DEFAULT_FIT_PADDING = 24;
const DEFAULT_MIN_CROP_SIZE = 24;

export const DEFAULT_VIEWPORT_TRANSFORM: ViewportTransform = {
  panX: 0,
  panY: 0,
  zoom: 1,
};

/** Clamps a candidate zoom scale into finite `[minZoom, maxZoom]` bounds. */
export function clampViewportZoom(zoom: number, limits?: ViewportLimits): number {
  const minZoom = resolvePositive(limits?.minZoom, DEFAULT_MIN_ZOOM);
  const maxZoom = Math.max(minZoom, resolvePositive(limits?.maxZoom, DEFAULT_MAX_ZOOM));
  if (!Number.isFinite(zoom) || zoom <= 0) {
    return clampNumber(1, minZoom, maxZoom);
  }
  return clampNumber(zoom, minZoom, maxZoom);
}

/** Projects a world coordinate into viewport screen pixels (`world * zoom + pan`). */
export function worldToScreen(point: ViewportPoint, transform: ViewportTransform): ViewportPoint {
  const zoom = resolvePositive(transform.zoom, 1);
  return {
    x: point.x * zoom + transform.panX,
    y: point.y * zoom + transform.panY,
  };
}

/** Unprojects a viewport screen pixel coordinate back into world space. */
export function screenToWorld(point: ViewportPoint, transform: ViewportTransform): ViewportPoint {
  const zoom = resolvePositive(transform.zoom, 1);
  return {
    x: (point.x - transform.panX) / zoom,
    y: (point.y - transform.panY) / zoom,
  };
}

/** Translates the viewport by screen-pixel deltas `(deltaX, deltaY)`. */
export function panViewport(
  transform: ViewportTransform,
  deltaX: number,
  deltaY: number,
): ViewportTransform {
  return {
    panX: transform.panX + (Number.isFinite(deltaX) ? deltaX : 0),
    panY: transform.panY + (Number.isFinite(deltaY) ? deltaY : 0),
    zoom: resolvePositive(transform.zoom, 1),
  };
}

/**
 * Zooms to `nextZoom` while keeping the world point currently underneath
 * `anchorScreen` pinned at the exact same screen pixel coordinate.
 */
export function zoomViewportAtPoint(
  transform: ViewportTransform,
  nextZoom: number,
  anchorScreen: ViewportPoint,
  limits?: ViewportLimits,
): ViewportTransform {
  const clampedZoom = clampViewportZoom(nextZoom, limits);
  const worldAnchor = screenToWorld(anchorScreen, transform);
  return {
    panX: anchorScreen.x - worldAnchor.x * clampedZoom,
    panY: anchorScreen.y - worldAnchor.y * clampedZoom,
    zoom: clampedZoom,
  };
}

/** Multiplies current zoom by `factor` around `anchorScreen`. */
export function stepViewportZoom(
  transform: ViewportTransform,
  factor: number,
  anchorScreen: ViewportPoint,
  limits?: ViewportLimits,
): ViewportTransform {
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
  return zoomViewportAtPoint(transform, transform.zoom * safeFactor, anchorScreen, limits);
}

/**
 * Shared scroll-wheel zoom step for spatial stages (`viewport` and `flow-graph`):
 * - Wheel up (`deltaY > 0` in GPUI) zooms in (`zoomInFactor`); wheel down (`deltaY < 0`) zooms out (`1 / zoomInFactor`).
 * - Anchors strictly on stage-local coordinates (`localX`, `localY`), falling back to stage center when local coordinates are absent so window offsets never throw content off screen.
 */
export function applyWheelZoom(
  transform: ViewportTransform,
  event: WheelZoomEventInput,
  stageSize: ViewportSize,
  zoomInFactor: number,
  limits?: ViewportLimits,
): ViewportTransform | null {
  if (!Number.isFinite(event.deltaY) || event.deltaY === 0) {
    return null;
  }
  const baseFactor = Number.isFinite(zoomInFactor) && zoomInFactor > 1 ? zoomInFactor : 1.25;
  const factor = event.deltaY > 0 ? baseFactor : 1 / baseFactor;
  const anchor: ViewportPoint = {
    x:
      event.localX !== undefined && Number.isFinite(event.localX)
        ? event.localX
        : stageSize.width / 2,
    y:
      event.localY !== undefined && Number.isFinite(event.localY)
        ? event.localY
        : stageSize.height / 2,
  };
  return stepViewportZoom(transform, factor, anchor, limits);
}

/**
 * Computes a centered pan and clamped zoom so `contentBounds` fits inside
 * `viewportSize` with symmetric pixel padding.
 */
export function fitBoundsToViewport(
  contentBounds: ViewportBounds,
  viewportSize: ViewportSize,
  options?: FitBoundsOptions,
): ViewportTransform {
  const padding = Math.max(0, options?.padding ?? DEFAULT_FIT_PADDING);
  const availableW = Math.max(1, viewportSize.width - padding * 2);
  const availableH = Math.max(1, viewportSize.height - padding * 2);
  const contentW = Math.max(1, contentBounds.width);
  const contentH = Math.max(1, contentBounds.height);

  const rawZoom = Math.min(availableW / contentW, availableH / contentH);
  const zoom = clampViewportZoom(rawZoom, options);
  const centerX = contentBounds.x + contentBounds.width / 2;
  const centerY = contentBounds.y + contentBounds.height / 2;

  return {
    panX: viewportSize.width / 2 - centerX * zoom,
    panY: viewportSize.height / 2 - centerY * zoom,
    zoom,
  };
}

/**
 * Clamps a crop rectangle inside `imageSize`, enforcing minimum dimensions
 * and an optional `width / height` aspect ratio.
 */
export function clampCropRect(
  rect: CropRect,
  imageSize: ViewportSize,
  options?: CropClampOptions,
): CropRect {
  const maxW = Math.max(1, imageSize.width);
  const maxH = Math.max(1, imageSize.height);
  const minW = Math.min(maxW, resolvePositive(options?.minWidth, DEFAULT_MIN_CROP_SIZE));
  const minH = Math.min(maxH, resolvePositive(options?.minHeight, DEFAULT_MIN_CROP_SIZE));
  const ratio =
    options?.aspectRatio !== null &&
    options?.aspectRatio !== undefined &&
    Number.isFinite(options.aspectRatio) &&
    options.aspectRatio > 0
      ? options.aspectRatio
      : null;

  let width = clampNumber(Number.isFinite(rect.width) ? rect.width : minW, minW, maxW);
  let height = clampNumber(Number.isFinite(rect.height) ? rect.height : minH, minH, maxH);

  if (ratio !== null) {
    height = width / ratio;
    if (height > maxH) {
      height = maxH;
      width = height * ratio;
    }
    if (height < minH) {
      height = minH;
      width = Math.min(maxW, height * ratio);
    }
    if (width < minW) {
      width = minW;
      height = Math.min(maxH, width / ratio);
    }
  }

  const x = clampNumber(Number.isFinite(rect.x) ? rect.x : 0, 0, Math.max(0, maxW - width));
  const y = clampNumber(Number.isFinite(rect.y) ? rect.y : 0, 0, Math.max(0, maxH - height));

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** Translates a crop rectangle by `(deltaX, deltaY)` without resizing or leaving `imageSize`. */
export function nudgeCropRect(
  rect: CropRect,
  deltaX: number,
  deltaY: number,
  imageSize: ViewportSize,
  options?: CropClampOptions,
): CropRect {
  const clamped = clampCropRect(rect, imageSize, options);
  const nextX = clampNumber(clamped.x + deltaX, 0, Math.max(0, imageSize.width - clamped.width));
  const nextY = clampNumber(clamped.y + deltaY, 0, Math.max(0, imageSize.height - clamped.height));
  return {
    ...clamped,
    x: Math.round(nextX),
    y: Math.round(nextY),
  };
}

/** `value` when it is a finite number above zero, otherwise `fallback`. */
export function resolvePositive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

import type { Context, Task } from 'gpui-kit';
import {
  applyWheelZoom,
  clampViewportZoom,
  fitBoundsToViewport,
  panViewport,
  stepViewportZoom,
  type ViewportBounds,
  type ViewportTransform,
} from '../../../lib/simian-herdr-ui/behaviors/viewport.ts';

/** Where a map stood, and in which window, so that a later change of the window still counts. */
export interface MapPlace {
  readonly pose: ViewportTransform;
  readonly size: { readonly width: number; readonly height: number };
  readonly left: number;
  readonly covered: number;
}

interface MapCorner {
  readonly width: number;
  readonly height: number;
}

const NARROW_W = 860;
const FIT_PADDING = 54;
const NARROW_FIT_PADDING = 12;

export class MapCamera {
  private readonly limits: { minZoom: number; maxZoom: number };
  constructor(minZoom = 0.03) {
    this.limits = { minZoom, maxZoom: 6 };
  }
  private pose: ViewportTransform = { panX: 0, panY: 0, zoom: 1 };
  private box: ViewportBounds = { x: 0, y: 0, width: 1, height: 1 };
  private size = { width: 0, height: 0 };
  private tween: Task | null = null;
  private start: { x: number; y: number; at: ViewportTransform } | null = null;
  private automatic = true;
  initialized = false;
  dragged = false;
  reduced = false;
  get autoFraming() {
    return this.automatic;
  }
  get x() {
    return this.pose.panX;
  }
  get y() {
    return this.pose.panY;
  }
  get zoom() {
    return this.pose.zoom;
  }
  private hadSelection = false;
  private left = 0;
  private covered = 0;
  private keepVisible = false;
  resize(width: number, height: number, selected = false, left = 0, covered = 0) {
    const changed =
      width !== this.size.width ||
      height !== this.size.height ||
      this.left !== left ||
      this.covered !== covered;
    const shift = this.left - left;
    this.left = left;
    this.covered = covered;
    this.keepVisible = this.initialized && changed && selected;
    const preserve = this.keepVisible || (this.initialized && changed && this.hadSelection);
    this.hadSelection = selected;
    if (preserve) {
      this.set(this.x + shift, this.y, this.zoom);
      this.size = { width, height };
      return;
    }
    if (this.initialized && (width !== this.size.width || height !== this.size.height)) {
      this.stop();
      this.pose = panViewport(
        this.pose,
        (width - this.size.width) / 2,
        (height - this.size.height) / 2,
      );
    }
    const resize = width !== this.size.width || height !== this.size.height;
    this.size = { width, height };
    if (resize && this.automatic) this.initialized = false;
  }
  // Only constrain the first frame after a resize. Panning stays free afterward.
  contain(x: number, y: number, w: number, h: number) {
    if (!this.keepVisible) return;
    this.keepVisible = false;
    const nudge = (center: number, span: number, room: number) => {
      const inset = Math.min(room / 2, span / 2 + 16);
      return Math.max(inset, Math.min(center, room - inset)) - center;
    };
    const dx = nudge(x, w, Math.max(1, this.size.width - this.covered));
    const dy = nudge(y, h, this.size.height);
    this.pose = panViewport(this.pose, dx, dy);
    return { dx, dy };
  }
  fit(x: number, y: number, width: number, height: number, followBounds = false) {
    // Live may report the machine before its systems. Preserve deliberate panning and zoom.
    const old = this.box;
    const changed = old.x !== x || old.y !== y || old.width !== width || old.height !== height;
    this.box = { x, y, width, height };
    if (!this.initialized || (followBounds && this.automatic && changed && !this.start))
      this.reset();
  }
  /** What the small map takes of the lower right corner, with its margins. */
  fitInset: MapCorner | null = null;
  private fitted() {
    const { limits, box, size, fitInset: corner } = this;
    const fitInto = (w: number, h: number, padding: number) =>
      fitBoundsToViewport(
        box,
        { width: Math.max(1, w), height: Math.max(1, h) },
        { ...limits, padding, maxZoom: 1.25 },
      );
    if (corner === null) return fitInto(size.width, size.height, FIT_PADDING);
    const edge = size.width < NARROW_W ? NARROW_FIT_PADDING : FIT_PADDING;
    const room = size.width - this.covered;
    // The drawing stands beside the small map or above it, wherever it gets larger.
    const beside = fitInto(room - corner.width, size.height, edge);
    const above = fitInto(room, size.height - corner.height, edge);
    return above.zoom > beside.zoom ? above : beside;
  }
  get fitZoom() {
    return this.fitted().zoom;
  }
  reset(cx?: Context) {
    const t = this.fitted();
    this.set(t.panX, t.panY, t.zoom, cx);
    this.automatic = true;
  }
  get place(): MapPlace {
    return { pose: this.pose, size: this.size, left: this.left, covered: this.covered };
  }
  /** Stands there again, also when the map has grown in the meantime. */
  returnTo(place: MapPlace) {
    this.stop();
    this.pose = place.pose;
    this.size = place.size;
    this.left = place.left;
    this.covered = place.covered;
    this.initialized = true;
    this.automatic = false;
    this.keepVisible = false;
    this.dragged = false;
  }
  stop() {
    this.tween?.cancel();
    this.tween = null;
    this.start = null;
  }
  set(x: number, y: number, z: number, cx?: Context) {
    this.stop();
    this.initialized = true;
    this.automatic = false;
    const zoom = clampViewportZoom(z, this.limits);
    if (!cx || this.reduced || !cx.timer) {
      this.pose = { panX: x, panY: y, zoom };
      cx?.notify();
      return;
    }
    const began = Date.now(),
      a = this.pose;
    this.tween = cx.timer.every(16, (tick) => {
      const phase = Math.min(1, (Date.now() - began) / 290);
      const k = 1 - (1 - phase) ** 3;
      this.pose = {
        panX: a.panX + k * (x - a.panX),
        panY: a.panY + k * (y - a.panY),
        zoom: a.zoom + k * (zoom - a.zoom),
      };
      if (phase === 1) this.stop();
      tick.notify();
    });
  }
  wheel(deltaY: number, local?: { x: number; y: number }) {
    this.stop();
    this.automatic = false;
    this.pose =
      applyWheelZoom(
        this.pose,
        { deltaY, localX: local?.x, localY: local?.y },
        this.size,
        1.14,
        this.limits,
      ) ?? this.pose;
  }
  step(factor: number, anchor = { x: this.size.width / 2, y: this.size.height / 2 }) {
    this.stop();
    this.automatic = false;
    this.pose = stepViewportZoom(this.pose, factor, anchor, this.limits);
  }
  down(x: number, y: number) {
    this.stop();
    this.start = { x, y, at: this.pose };
    this.dragged = false;
  }
  move(x: number, y: number) {
    if (!this.start) return false;
    const dx = x - this.start.x,
      dy = y - this.start.y;
    if (Math.hypot(dx, dy) < 4 && !this.dragged) return false;
    this.dragged = true;
    this.automatic = false;
    this.pose = panViewport(this.start.at, dx, dy);
    return true;
  }
  up() {
    this.start = null;
  }
}

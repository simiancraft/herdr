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

const limits = { minZoom: 0.03, maxZoom: 6 };

export class MapCamera {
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
  resize(width: number, height: number) {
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
  fit(x: number, y: number, width: number, height: number) {
    this.box = { x, y, width, height };
    if (!this.initialized) this.reset();
  }
  private fitted() {
    return fitBoundsToViewport(this.box, this.size, { ...limits, padding: 54, maxZoom: 1.25 });
  }
  get fitZoom() {
    return this.fitted().zoom;
  }
  reset(cx?: Context) {
    const t = this.fitted();
    this.set(t.panX, t.panY, t.zoom, cx);
    this.automatic = true;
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
    const zoom = clampViewportZoom(z, limits);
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
        limits,
      ) ?? this.pose;
  }
  step(factor: number, anchor = { x: this.size.width / 2, y: this.size.height / 2 }) {
    this.stop();
    this.automatic = false;
    this.pose = stepViewportZoom(this.pose, factor, anchor, limits);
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

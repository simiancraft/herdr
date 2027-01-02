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
  /** It was still on its way to the whole, which is what it returns to. */
  readonly isWhole: boolean;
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
  /** Counts what moves the map besides the steps of a glide. */
  private moves = 0;
  /** The whole follows once the place it starts at is drawn. */
  private isWholeNext = false;
  private start: { x: number; y: number; at: ViewportTransform; onPlace: boolean } | null = null;
  private onPlace = false;
  /** A press stopped the map on its way to the whole, where Back still leads. */
  private isWholeHeld = false;
  /** That press may still turn out to be no click; then the map goes on. */
  private isInterrupted = false;
  /** Where the release let it go on, which may come before the click. */
  private wentOnAt: ViewportTransform | null = null;
  /** The hand moves the map, which ends whatever was still to come. */
  onHand: (() => void) | undefined;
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
    if (changed) this.moves += 1;
    const shift = this.left - left;
    this.left = left;
    this.covered = covered;
    if (this.isGlidingToWhole) {
      // The glide goes on to the whole of the new size.
      this.hadSelection = selected;
      this.size = { width, height };
      return;
    }
    this.keepVisible = this.initialized && changed && selected;
    const preserve = this.keepVisible || (this.initialized && changed && this.hadSelection);
    this.hadSelection = selected;
    if (preserve) {
      this.show(this.x + shift, this.y, this.zoom);
      this.size = { width, height };
      return;
    }
    if (this.initialized && (width !== this.size.width || height !== this.size.height)) {
      this.halt();
      this.endDrag();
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
    this.moveTo(panViewport(this.pose, dx, dy));
    return { dx, dy };
  }
  fit(x: number, y: number, width: number, height: number, followBounds = false) {
    // Live may report the machine before its systems. Preserve deliberate panning and zoom.
    const old = this.box;
    const changed = old.x !== x || old.y !== y || old.width !== width || old.height !== height;
    this.box = { x, y, width, height };
    if (!this.initialized || (followBounds && this.automatic && changed && !this.start))
      this.glideToWhole();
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
    this.stop();
    if (cx) this.onHand?.();
    // Before its first drawing the map only knows the size of the last visit.
    if (this.initialized) this.glideToWhole(cx);
    else cx?.notify();
  }
  /** The next drawing shows the whole at once. */
  refit() {
    this.stop();
    this.initialized = false;
  }
  /** The next drawing may still move the map to a place; the whole follows with `goOn`. */
  wholeNext() {
    this.isWholeNext = true;
  }
  goOn(cx: Context) {
    if (!this.isWholeNext) return;
    this.isWholeNext = false;
    this.glideToWhole(cx);
  }
  get isGoingWhole() {
    return this.isWholeNext || this.isGlidingToWhole;
  }
  private get isGlidingToWhole() {
    return this.tween !== null && this.automatic;
  }
  get place(): MapPlace {
    const { pose, size, left, covered } = this;
    return { pose, size, left, covered, isWhole: this.isGoingWhole || this.isWholeHeld };
  }
  /** Stands there again, also when the map has grown in the meantime. */
  returnTo(place: MapPlace) {
    if (place.isWhole) {
      this.refit();
      return;
    }
    this.stop();
    this.moveTo(place.pose);
    this.size = place.size;
    this.left = place.left;
    this.covered = place.covered;
    this.initialized = true;
    this.automatic = false;
    this.keepVisible = false;
    this.dragged = false;
  }
  stop() {
    this.isWholeNext = false;
    this.halt();
    this.start = null;
    this.onPlace = false;
    this.isWholeHeld = false;
    this.isInterrupted = false;
    this.wentOnAt = null;
  }
  private halt() {
    this.tween?.cancel();
    this.tween = null;
  }
  private moveTo(pose: ViewportTransform) {
    this.pose = pose;
    this.moves += 1;
  }
  /** With a context it is the hand that moves the map, and that wins. */
  set(x: number, y: number, z: number, cx?: Context) {
    this.isWholeHeld = false;
    this.isInterrupted = false;
    this.show(x, y, z, cx);
  }
  private show(x: number, y: number, z: number, cx?: Context) {
    this.endDrag();
    if (cx) {
      this.isWholeNext = false;
      this.start = null;
      this.onHand?.();
    }
    const goal = { panX: x, panY: y, zoom: clampViewportZoom(z, this.limits) };
    this.glide(() => goal, cx);
  }
  private glideToWhole(cx?: Context) {
    this.glide(() => this.fitted(), cx);
    this.automatic = true;
  }
  private glide(goal: () => ViewportTransform, cx?: Context) {
    this.halt();
    const isPlaced = this.initialized;
    this.initialized = true;
    this.automatic = false;
    if (!cx || this.reduced || !cx.timer || !isPlaced) {
      this.moveTo(goal());
      cx?.notify();
      return;
    }
    const began = Date.now();
    const a = this.pose;
    this.tween = cx.timer.every(16, (tick) => {
      const phase = Math.min(1, (Date.now() - began) / 290);
      const k = 1 - (1 - phase) ** 3;
      const b = goal();
      this.pose = {
        panX: a.panX + k * (b.panX - a.panX),
        panY: a.panY + k * (b.panY - a.panY),
        zoom: a.zoom + k * (b.zoom - a.zoom),
      };
      if (phase === 1) this.halt();
      tick.notify();
    });
  }
  /** The hand takes the map, also before the next drawing. */
  private grab() {
    this.stop();
    this.initialized = true;
    this.onHand?.();
  }
  wheel(deltaY: number, local?: { x: number; y: number }) {
    this.grab();
    this.automatic = false;
    const zoomed = applyWheelZoom(
      this.pose,
      { deltaY, localX: local?.x, localY: local?.y },
      this.size,
      1.14,
      this.limits,
    );
    if (zoomed) this.moveTo(zoomed);
  }
  step(factor: number, anchor = { x: this.size.width / 2, y: this.size.height / 2 }) {
    this.grab();
    this.automatic = false;
    this.moveTo(stepViewportZoom(this.pose, factor, anchor, this.limits));
  }
  /**
   * For what moves with the map, taken while it is drawn: a press keeps it under the pointer until
   * the release. The glide can be ahead of the picture that was pressed, so the map goes back to
   * that, unless something else has moved it since. `down` follows, and `click` at the click.
   */
  hold(): () => void {
    const { pose, moves } = this;
    return () => {
      const { isGoingWhole } = this;
      const { isWhole } = this.place;
      if (this.moves === moves) {
        this.grab();
        this.pose = pose;
      } else {
        // A new size may still have to fit the map, so this only ends the glide.
        this.stop();
        this.onHand?.();
      }
      this.onPlace = true;
      this.isWholeHeld = isWhole;
      this.isInterrupted = isGoingWhole;
    };
  }
  /** From the press on something held until its release. */
  get isHolding() {
    return this.start?.onPlace === true;
  }
  /** Whether the release on something held is a click. The map then stays where it was pressed. */
  click(): boolean {
    if (this.dragged) return false;
    this.isInterrupted = false;
    if (this.pose === this.wentOnAt) this.halt();
    this.wentOnAt = null;
    return true;
  }
  /** A press on the sky leaves the map on its way; only a drag takes it. */
  down(x: number, y: number) {
    this.start = { x, y, at: this.pose, onPlace: this.onPlace };
    this.onPlace = false;
    this.dragged = false;
  }
  move(x: number, y: number) {
    const { start } = this;
    if (!start) return false;
    const dx = x - start.x,
      dy = y - start.y;
    if (!this.dragged) {
      if (Math.hypot(dx, dy) < 4) return false;
      this.grab();
      start.at = this.pose;
      this.start = start;
      this.dragged = true;
      this.automatic = false;
    }
    this.moveTo(panViewport(start.at, dx, dy));
    return true;
  }
  /** Where the map has been set elsewhere, a drag would pull it back; a press may still be a click. */
  private endDrag() {
    if (this.dragged) this.start = null;
  }
  /** True when this was a click on the sky. */
  up(cx?: Context) {
    const isClick = this.start?.onPlace === false && !this.dragged;
    this.start = null;
    if (this.isInterrupted) {
      this.isInterrupted = false;
      this.glideToWhole(cx);
      this.wentOnAt = this.pose;
    }
    return isClick;
  }
}

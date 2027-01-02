/**
 * Host GPUI anchored overlay bridge (`renderAnchoredPopup`, `restoreTriggerFocus`).
 *
 * Wraps `gpui-base` `Popup.new(id, trigger).anchor(anchor)` so open/close state
 * belongs strictly to our headless primitive (avoiding `Popover` Escape conflicts
 * and `HoverCard`'s missing `on_open_change`), dismisses an open surface on a press outside
 * both it and its trigger, and restores focus to the invoking trigger part.
 */

import { Popup } from 'gpui-base';
import type { Context, MouseButtonEvent, NativeElement } from 'gpui-kit';
import type { PopupAnchor } from '../behaviors/popup.ts';
import type { KitHost } from './host.ts';
import { enterOverlay, type OverlayMotion } from './overlay-motion.ts';
import { collectZoneEscapeHandlers, collectZoneTabStops } from './tab-order.ts';

export interface AnchoredPopupRenderOptions {
  readonly id: string;
  readonly motion?: OverlayMotion | undefined;
  readonly trigger: NativeElement;
  readonly open: boolean;
  readonly surface: NativeElement | null;
  readonly anchor?: PopupAnchor | undefined;
  readonly anchorVisible?: boolean | undefined;
  readonly dismissOnOutsidePress?: boolean | undefined;
  readonly onOutsidePress?: (() => boolean) | undefined;
}

/**
 * Mounts an anchored floating `Popup` around `trigger`, attaching `surface` via
 * `.content(surface)` only while `open` is `true` and its anchor is inside any
 * enclosing scroll viewport, and wiring outside-press dismissal.
 */
export function renderAnchoredPopup(options: AnchoredPopupRenderOptions): NativeElement {
  const popup = () =>
    Popup.new(options.id, options.trigger).anchor(options.anchor ?? 'bottom_left');
  const host = options.motion?.env.host;
  const escapeLayerId = `popup:${options.id}`;
  const anchorVisible =
    options.anchorVisible !== false && options.motion?.env.anchorVisible !== false;

  if (options.motion && (!options.open || anchorVisible)) {
    enterOverlay(options.motion, options.id, options.open ? options.surface : null, 'popup');
  }
  if (!options.open || options.surface === null || !anchorVisible) {
    if (!anchorVisible && options.open && options.surface !== null && host !== undefined) {
      host.unregisterTabStops(collectZoneTabStops(options.surface));
    }
    host?.releaseEscapeLayer(escapeLayerId);
    return popup();
  }

  const surface = options.surface;
  if (host !== undefined) {
    const handlers = collectZoneEscapeHandlers([surface, options.trigger]);
    if (handlers.length > 0) {
      host.registerEscapeLayer({
        id: escapeLayerId,
        onEscape: () => {
          for (const fn of handlers) {
            if (fn()) return true;
          }
          return false;
        },
      });
    }
  }
  if (options.dismissOnOutsidePress !== false && options.onOutsidePress !== undefined) {
    dismissOnPressOutside(options.trigger, surface, options.onOutsidePress);
  }

  return popup().content(surface);
}

/**
 * Restores tracked keyboard focus on `KitHost` to `partAddress` and notifies `cx`.
 */
export function restoreTriggerFocus(
  host: KitHost | undefined,
  partAddress: string | null,
  cx?: Context,
): void {
  if (host === undefined || partAddress === null || partAddress.length === 0) {
    return;
  }
  host.focusPart(partAddress, cx);
  cx?.notify();
}

/**
 * Both elements hear of a press outside themselves before anything else hears of it. Only one
 * that both report lies outside the popup: a press on the trigger is the trigger's own, or the
 * popup would close here and its click would open it again. An element keeps only the last
 * listener of this kind it was given. A dismiss that stops the event keeps the press from all else.
 */
export function dismissOnPressOutside(
  trigger: NativeElement,
  surface: NativeElement,
  dismiss: (cx: Context) => boolean,
): void {
  type Part = 'trigger' | 'surface';
  let first: { readonly heardBy: Part; readonly event: MouseButtonEvent } | null = null;
  // By its name: a listener that held its own element would keep each drawing alive.
  const hear = (heardBy: Part) => (event: MouseButtonEvent, cx: Context) => {
    if (first === null || first.heardBy === heardBy || !isSamePress(first.event, event)) {
      first = { heardBy, event };
      return;
    }
    first = null;
    if (dismiss(cx)) cx.notify();
  };
  trigger.on_mouse_down_out(hear('trigger'));
  surface.on_mouse_down_out(hear('surface'));
}

/** A press inside one of the two was heard by the other alone; its place tells it from the next. */
function isSamePress(a: MouseButtonEvent, b: MouseButtonEvent): boolean {
  return a.button === b.button && a.position.x === b.position.x && a.position.y === b.position.y;
}

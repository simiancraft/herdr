/**
 * Host GPUI anchored overlay bridge (`renderAnchoredPopup`, `restoreTriggerFocus`).
 *
 * Wraps `gpui-base` `Popup.new(id, trigger).anchor(anchor)` so open/close state
 * belongs strictly to our headless primitive (avoiding `Popover` Escape conflicts
 * and `HoverCard`'s missing `on_open_change`), wires `on_mouse_down_out` outside-press
 * dismissal on the open surface, and restores focus to the invoking trigger part.
 */

import { Popup } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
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
  const anchor: PopupAnchor = options.anchor ?? 'bottom_left';
  const popup = Popup.new(options.id, options.trigger).anchor(anchor);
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
    return popup;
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
    const dismiss = options.onOutsidePress;
    surface.on_mouse_down_out((_ev, cx: Context) => {
      if (dismiss()) {
        cx.notify();
      }
    });
  }

  return popup.content(surface);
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

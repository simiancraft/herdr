/**
 * GPUI element binder for redraw-safe click gestures (`onPressClick`).
 *
 * Binds `on_mouse_down`, `on_mouse_up`, and native `on_click` onto an element
 * backed by a module-scoped `ClickGestureTracker` so a redraw between press and
 * release never drops a click and one gesture never activates twice.
 */

import type { ClickEvent, Context, MouseButton, MouseButtonEvent, NativeElement } from 'gpui-kit';
import { type ClickGestureTracker, createClickGestureTracker } from '../behaviors/click-gesture.ts';

export interface PressClickOptions {
  /** Mouse button that owns the press gesture. Defaults to `'left'`. */
  readonly button?: MouseButton | undefined;
  /** Stop event propagation on activation. Defaults to `true`. */
  readonly stopPropagation?: boolean | undefined;
  /** Stop event propagation on mouse-down. Defaults to `false`. */
  readonly stopMouseDown?: boolean | undefined;
  /** Optional hook called inside `on_mouse_down` after recording the gesture. */
  readonly onMouseDown?: ((event: MouseButtonEvent, cx: Context) => void) | undefined;
  /** Optional hook called inside `on_mouse_up` before activation. */
  readonly onMouseUp?: ((event: MouseButtonEvent, cx: Context) => void) | undefined;
  /** Optional guard run before native `on_click`; returning `true` skips activation. */
  readonly suppressNativeClick?: ((event: ClickEvent, cx: Context) => boolean) | undefined;
  /** Optional isolated tracker; defaults to the shared module tracker. */
  readonly tracker?: ClickGestureTracker | undefined;
}

const DEFAULT_TRACKER: ClickGestureTracker = createClickGestureTracker();

/**
 * Clears the shared pointer click-gesture state (for example on keyboard input
 * or between isolated test runs).
 */
export function clearClickGesture(): void {
  DEFAULT_TRACKER.clear();
}

/** Keeps a press on an inner control away from the pressable surface around it. */
export function stopEvent(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}

/**
 * Ends the shared press without an activation: the pointer drags what it pressed. Call it once
 * the drag begins and again at its release, as the host may report the click after either.
 */
export function cancelClickGesture(): void {
  DEFAULT_TRACKER.cancel();
}

/**
 * Binds a redraw-safe click gesture onto `el`: activates on native `on_click`
 * or on a matching `on_mouse_up` on `id` after moving less than 4 px, whichever
 * arrives first, and never twice.
 */
export function onPressClick<El extends NativeElement>(
  el: El,
  id: string,
  onActivate: (event: ClickEvent, cx: Context) => void,
  options?: PressClickOptions,
): El {
  const button: MouseButton = options?.button ?? 'left';
  const stopPropagation = options?.stopPropagation !== false;
  const stopMouseDown = options?.stopMouseDown === true;
  const tracker = options?.tracker ?? DEFAULT_TRACKER;

  el.on_mouse_down(button, (downEv: MouseButtonEvent, cx: Context) => {
    tracker.onMouseDown({
      id,
      button: downEv.button ?? button,
      position: downEv.position ?? ZERO_POINT,
      clickCount: downEv.click_count ?? 1,
    });
    if (stopMouseDown) {
      cx.stop_propagation();
    }
    options?.onMouseDown?.(downEv, cx);
  });

  el.on_mouse_up(button, (upEv: MouseButtonEvent, cx: Context) => {
    options?.onMouseUp?.(upEv, cx);
    const decision = tracker.onMouseUp({
      id,
      button: upEv.button ?? button,
      position: upEv.position ?? ZERO_POINT,
      clickCount: upEv.click_count ?? 1,
    });
    if (!decision.shouldActivate) {
      return;
    }
    if (stopPropagation) {
      cx.stop_propagation();
    }
    onActivate(
      {
        click_count: decision.clickCount,
        modifiers: upEv.modifiers,
      },
      cx,
    );
  });

  el.on_click((clickEv: ClickEvent, cx: Context) => {
    if (options?.suppressNativeClick?.(clickEv, cx) === true) {
      if (stopPropagation) {
        cx.stop_propagation();
      }
      return;
    }
    const decision = tracker.onClick({
      id,
      clickCount: clickEv?.click_count ?? 1,
    });
    if (!decision.shouldActivate) {
      if (stopPropagation) {
        cx.stop_propagation();
      }
      return;
    }
    if (stopPropagation) {
      cx.stop_propagation();
    }
    onActivate(
      {
        click_count: decision.clickCount,
        modifiers: clickEv?.modifiers ?? EMPTY_MODIFIERS,
      },
      cx,
    );
  });

  return el;
}

const ZERO_POINT = { x: 0, y: 0 } as const;
const EMPTY_MODIFIERS = {
  shift: false,
  control: false,
  alt: false,
  platform: false,
  function: false,
} as const;

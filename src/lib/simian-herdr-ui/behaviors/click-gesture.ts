/**
 * Pointer press-gesture tracker that survives view redraws.
 *
 * Activates an element on whichever arrives first: the host's native click or a
 * matching pointer release on the same element id with the same mouse button
 * after moving less than 4 px, and never twice for one gesture.
 *
 * Pure TypeScript with zero host imports.
 */

export const CLICK_DRAG_THRESHOLD_PX = 4;
const DOWN_BUBBLE_WINDOW_MS = 250;
const LATE_CLICK_WINDOW_MS = 1000;

interface ClickGesturePoint {
  readonly x: number;
  readonly y: number;
}

interface ClickGestureDownInput {
  readonly id: string;
  readonly button: string;
  readonly position: ClickGesturePoint;
  readonly clickCount: number;
  readonly nowMs?: number | undefined;
}

interface ClickGestureUpInput {
  readonly id: string;
  readonly button: string;
  readonly position: ClickGesturePoint;
  readonly clickCount: number;
  readonly nowMs?: number | undefined;
}

interface ClickGestureClickInput {
  readonly id: string;
  readonly clickCount: number;
  readonly nowMs?: number | undefined;
}

interface ClickGestureDecision {
  readonly shouldActivate: boolean;
  readonly clickCount: number;
}

export interface ClickGestureTracker {
  /** Records a pointer press on `id`. Innermost target wins during the same bubble. */
  readonly onMouseDown: (input: ClickGestureDownInput) => void;
  /** Evaluates a pointer release on `id`, returning whether this release activates it. */
  readonly onMouseUp: (input: ClickGestureUpInput) => ClickGestureDecision;
  /** Evaluates a native click on `id`, returning whether this click activates it. */
  readonly onClick: (input: ClickGestureClickInput) => ClickGestureDecision;
  /** Clears any active pointer gesture (for example on keyboard input or test reset). */
  readonly clear: () => void;
  /**
   * Ends the gesture without an activation, because the pointer drags something. What the
   * pointer pressed may move along, so that the host still reports a click on it.
   */
  readonly cancel: (nowMs?: number) => void;
}

interface ActiveGesture {
  readonly id: string;
  readonly button: string;
  readonly downX: number;
  readonly downY: number;
  readonly downAtMs: number;
  readonly clickCount: number;
  activated: boolean;
  released: boolean;
  activatedAtMs: number | null;
  releasedAtMs: number | null;
}

const NO_ACTIVATION: ClickGestureDecision = {
  shouldActivate: false,
  clickCount: 0,
};

/**
 * Creates a press-gesture tracker whose state lives outside individual elements
 * so a redraw between press and release never loses the click.
 */
export function createClickGestureTracker(): ClickGestureTracker {
  let active: ActiveGesture | null = null;

  const onMouseDown = (input: ClickGestureDownInput): void => {
    const now = input.nowMs ?? Date.now();
    const count = normalizeClickCount(input.clickCount);
    if (
      active !== null &&
      !active.released &&
      !active.activated &&
      active.id !== input.id &&
      active.button === input.button &&
      active.downX === input.position.x &&
      active.downY === input.position.y &&
      active.clickCount === count &&
      now - active.downAtMs <= DOWN_BUBBLE_WINDOW_MS
    ) {
      return;
    }

    active = {
      id: input.id,
      button: input.button,
      downX: input.position.x,
      downY: input.position.y,
      downAtMs: now,
      clickCount: count,
      activated: false,
      released: false,
      activatedAtMs: null,
      releasedAtMs: null,
    };
  };

  const onMouseUp = (input: ClickGestureUpInput): ClickGestureDecision => {
    const now = input.nowMs ?? Date.now();
    if (active === null || active.button !== input.button) {
      return NO_ACTIVATION;
    }

    if (active.activated) {
      if (active.id === input.id && !active.released) {
        active.released = true;
        active.releasedAtMs = now;
      }
      return NO_ACTIVATION;
    }

    if (active.released) {
      // A cancelled press may be held for long, and the click of the host follows its release.
      active.releasedAtMs = now;
      return NO_ACTIVATION;
    }

    if (active.id !== input.id) {
      active.released = true;
      active.releasedAtMs = now;
      return NO_ACTIVATION;
    }

    const movedPx = Math.hypot(input.position.x - active.downX, input.position.y - active.downY);
    if (!(movedPx < CLICK_DRAG_THRESHOLD_PX)) {
      active.released = true;
      active.releasedAtMs = now;
      return NO_ACTIVATION;
    }

    const resolvedCount = Math.max(active.clickCount, normalizeClickCount(input.clickCount));
    active.activated = true;
    active.released = true;
    active.activatedAtMs = now;
    active.releasedAtMs = now;
    return { shouldActivate: true, clickCount: resolvedCount };
  };

  const onClick = (input: ClickGestureClickInput): ClickGestureDecision => {
    const now = input.nowMs ?? Date.now();
    const count = normalizeClickCount(input.clickCount);
    if (active === null) {
      return { shouldActivate: true, clickCount: count };
    }

    if (active.activated) {
      const refMs = active.activatedAtMs ?? active.downAtMs;
      if (now - refMs <= LATE_CLICK_WINDOW_MS) {
        return NO_ACTIVATION;
      }
      active = null;
      return { shouldActivate: true, clickCount: count };
    }

    if (active.released) {
      const refMs = active.releasedAtMs ?? active.downAtMs;
      if (now - refMs <= LATE_CLICK_WINDOW_MS) {
        return NO_ACTIVATION;
      }
      active = null;
      return { shouldActivate: true, clickCount: count };
    }

    if (active.id !== input.id) {
      return NO_ACTIVATION;
    }

    const resolvedCount = Math.max(active.clickCount, count);
    active.activated = true;
    active.activatedAtMs = now;
    return { shouldActivate: true, clickCount: resolvedCount };
  };

  const clear = (): void => {
    active = null;
  };

  const cancel = (nowMs: number = Date.now()): void => {
    active = {
      id: active?.id ?? '',
      button: active?.button ?? 'left',
      downX: active?.downX ?? 0,
      downY: active?.downY ?? 0,
      downAtMs: active?.downAtMs ?? nowMs,
      clickCount: active?.clickCount ?? 1,
      activated: false,
      released: true,
      activatedAtMs: null,
      // The press may go on for long; its click counts from the release, which cancels again.
      releasedAtMs: nowMs,
    };
  };

  return {
    onMouseDown,
    onMouseUp,
    onClick,
    clear,
    cancel,
  };
}

function normalizeClickCount(raw: number): number {
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

/**
 * Pure repeat-click and same-position double-click disambiguation for Simian Space.
 * Zero `herdr`, `gpui-kit`, or `gpui-base` dependencies so `bun test` runs cleanly.
 */

export type RepeatClickKind = 'machine' | 'system' | 'body';

export interface PointerPoint {
  x: number;
  y: number;
}

export interface RepeatClickState {
  kind: RepeatClickKind;
  id: string;
  atMs: number;
  position: PointerPoint | null;
}

export interface RepeatClickOutcome {
  targetId: string;
  shouldZoom: boolean;
  nextState: RepeatClickState | null;
}

export const SAME_POSITION_CLICK_RADIUS_PX = 8;

/**
 * Resolves a click on a clickable machine, system, or body into selection or zoom.
 * A double click (`clickCount >= 2`) or a fast second click within `windowMs` always
 * targets the id captured by the first click, even if layout changed between clicks
 * (for example when opening the inspector resizes the canvas under the pointer).
 */
export function resolveRepeatClick(
  prev: RepeatClickState | null,
  kind: RepeatClickKind,
  clickedId: string,
  clickCount: number,
  nowMs: number,
  windowMs: number,
  position: PointerPoint | null = null,
): RepeatClickOutcome {
  const withinWindow =
    prev !== null && prev.kind === kind && nowMs - prev.atMs >= 0 && nowMs - prev.atMs <= windowMs;

  if (clickCount >= 2) {
    return {
      targetId: withinWindow ? prev.id : clickedId,
      shouldZoom: true,
      nextState: null,
    };
  }

  if (withinWindow && prev.id === clickedId) {
    return {
      targetId: prev.id,
      shouldZoom: true,
      nextState: null,
    };
  }

  return {
    targetId: clickedId,
    shouldZoom: false,
    nextState: { kind, id: clickedId, atMs: nowMs, position },
  };
}

/**
 * Event-time check for the second press of a double click landing at the same screen
 * position as the first click (within `radiusPx` and `windowMs`).
 * Runs at root `mouse_down` before any `on_click` fires, so a double click on a
 * right-side machine, system, or planet zooms the first click's target even when the
 * newly opened inspector now sits under the pointer, without firing inspector actions.
 */
export function matchSamePositionDoubleClick(
  prev: RepeatClickState | null,
  position: PointerPoint,
  nowMs: number,
  windowMs: number,
  radiusPx = SAME_POSITION_CLICK_RADIUS_PX,
): { kind: RepeatClickKind; targetId: string } | null {
  if (prev === null || prev.position === null) {
    return null;
  }
  const elapsed = nowMs - prev.atMs;
  if (elapsed < 0 || elapsed > windowMs) {
    return null;
  }
  const dx = position.x - prev.position.x;
  const dy = position.y - prev.position.y;
  if (dx * dx + dy * dy > radiusPx * radiusPx) {
    return null;
  }
  return { kind: prev.kind, targetId: prev.id };
}

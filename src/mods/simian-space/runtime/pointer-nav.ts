import type { Context, MouseButtonEvent, NativeElement } from 'gpui-kit';
import { cancelClickGesture } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { CLICK_DRAG_THRESHOLD_PX } from '../../../lib/simian-herdr-ui/behaviors/click-gesture.ts';
import type { PointerPoint, RepeatClickKind, RepeatClickState } from '../model/nav/click.ts';
import {
  matchSamePositionDoubleClick,
  resolveRepeatClick,
  SAME_POSITION_CLICK_RADIUS_PX,
} from '../model/nav/click.ts';
import type { NavAction } from '../model/nav/state.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';

const DOUBLE_CLICK_MS = 350;
const CLICK_RESET_ACTIONS = new Set<NavAction['type']>([
  'switch-tab',
  'back',
  'close-inspector',
  'zoom-machine',
  'zoom-system',
  'zoom-body',
  'toggle-demo',
]);

/**
 * Tracks repeat/double-click entity gestures and suppresses follow-up clicks
 * after a root mouse-down already zoomed the target entity.
 */
export class PointerClickTracker {
  private lastEntityClick: RepeatClickState | null = null;
  private lastPointerDown: PointerPoint | null = null;
  private suppressNextClick = false;
  private hasOpenedMessage = false;
  private pendingTreeClick: NavAction | null = null;

  // Opening the inspector can move the card between clicks. Track the second
  // press across the window, but cancel it if the pointer starts a pan.
  trackTreeRelease(el: NativeElement, dispatch: (action: NavAction, cx: Context) => void) {
    const cancelDrag = (point: PointerPoint) => {
      const down = this.lastPointerDown;
      if (
        this.pendingTreeClick &&
        down &&
        Math.hypot(point.x - down.x, point.y - down.y) >= CLICK_DRAG_THRESHOLD_PX
      )
        this.pendingTreeClick = null;
    };
    return el
      .on_window_mouse_move((e) => cancelDrag(e.position))
      .on_window_mouse_up('left', (e, cx) => {
        cancelDrag(e.position);
        const pending = this.pendingTreeClick;
        this.pendingTreeClick = null;
        if (pending) dispatch(pending, cx);
      });
  }

  resetSuppression(): void {
    this.suppressNextClick = false;
  }

  clearOnNavAction(actionType: NavAction['type']): void {
    if (CLICK_RESET_ACTIONS.has(actionType)) {
      this.pendingTreeClick = null;
      this.lastEntityClick = null;
    }
  }

  /** The press of now has opened a message, so the other half of a double click means that, too. */
  noteMessage(): void {
    this.hasOpenedMessage = true;
  }

  guardClick<Args extends unknown[]>(fn: (...args: Args) => void): (...args: Args) => void {
    return (...args: Args) => {
      if (this.suppressNextClick) return;
      fn(...args);
    };
  }

  handleRootMouseDown(
    event: MouseButtonEvent,
    cx: Context,
    onPointerDown: () => boolean,
    getIndex: () => SnapshotIndex,
    dispatch: (action: NavAction, cx: Context) => void,
    tree = false,
  ): void {
    const pos: PointerPoint = { x: event.position.x, y: event.position.y };
    this.lastPointerDown = pos;
    this.pendingTreeClick = null;
    this.suppressNextClick = false;
    const hidMark = onPointerDown();
    if (event.click_count === 1) this.hasOpenedMessage = false;
    // The button under this press has heard of it already, whichever that is.
    if (this.hasOpenedMessage) cancelClickGesture();

    const matched = matchSamePositionDoubleClick(
      this.lastEntityClick,
      pos,
      Date.now(),
      DOUBLE_CLICK_MS,
      SAME_POSITION_CLICK_RADIUS_PX,
    );
    if (matched !== null) {
      this.lastEntityClick = null;
      this.suppressNextClick = true;
      cx.stop_propagation();
      const action = resolveEntityZoomAction(matched.kind, matched.targetId, getIndex());
      if (tree && matched.kind === 'body') this.pendingTreeClick = action;
      else dispatch(action, cx);
      return;
    }
    if (hidMark) {
      cx.notify();
    }
  }

  /**
   * A click on the map, where `choose` marks the thing without a step in the navigation.
   * The second press of a double click counts wherever the first has moved the names and panels.
   */
  handleMapClick(
    kind: RepeatClickKind,
    clickedId: string,
    clickCount: number,
    choose: () => void,
    cx: Context,
    getIndex: () => SnapshotIndex,
    dispatch: (action: NavAction, cx: Context) => void,
  ): void {
    if (this.suppressNextClick) return;
    const outcome = resolveRepeatClick(
      this.lastEntityClick,
      kind,
      clickedId,
      clickCount,
      Date.now(),
      DOUBLE_CLICK_MS,
      this.lastPointerDown,
    );
    if (outcome.shouldZoom) {
      this.lastEntityClick = null;
      dispatch(resolveEntityZoomAction(kind, outcome.targetId, getIndex()), cx);
      return;
    }
    // Choosing can close the inspector, and that step forgets the last click.
    choose();
    this.lastEntityClick = outcome.nextState;
  }

  handleEntityClick(
    kind: RepeatClickKind,
    clickedId: string,
    clickCount: number,
    cx: Context,
    getIndex: () => SnapshotIndex,
    dispatch: (action: NavAction, cx: Context) => void,
  ): void {
    if (this.suppressNextClick) return;
    const outcome = resolveRepeatClick(
      this.lastEntityClick,
      kind,
      clickedId,
      clickCount,
      Date.now(),
      DOUBLE_CLICK_MS,
      this.lastPointerDown,
    );
    this.lastEntityClick = outcome.nextState;

    if (outcome.shouldZoom) {
      dispatch(resolveEntityZoomAction(kind, outcome.targetId, getIndex()), cx);
      return;
    }
    if (kind === 'machine') {
      dispatch({ type: 'select-machine', machineId: outcome.targetId }, cx);
      return;
    }
    if (kind === 'system') {
      dispatch({ type: 'select-system', systemId: outcome.targetId }, cx);
      return;
    }
    dispatch({ type: 'select-body', bodyId: outcome.targetId }, cx);
  }
}

/** Maps an entity zoom gesture onto its navigation action, gating unavailable machines to select. */
function resolveEntityZoomAction(
  kind: RepeatClickKind,
  targetId: string,
  index: SnapshotIndex,
): NavAction {
  if (kind === 'machine') {
    const machine = index.machineById.get(targetId);
    return machine?.connection === 'connected'
      ? { type: 'zoom-machine', machineId: targetId }
      : { type: 'select-machine', machineId: targetId };
  }
  return kind === 'system'
    ? { type: 'zoom-system', systemId: targetId }
    : { type: 'zoom-body', bodyId: targetId };
}

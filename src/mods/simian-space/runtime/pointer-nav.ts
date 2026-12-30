import type { Context, MouseButtonEvent } from 'gpui-kit';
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

  resetSuppression(): void {
    this.suppressNextClick = false;
  }

  clearOnNavAction(actionType: NavAction['type']): void {
    if (CLICK_RESET_ACTIONS.has(actionType)) {
      this.lastEntityClick = null;
    }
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
  ): void {
    const pos: PointerPoint = { x: event.position.x, y: event.position.y };
    this.lastPointerDown = pos;
    this.suppressNextClick = false;
    const hidMark = onPointerDown();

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
      dispatch(resolveEntityZoomAction(matched.kind, matched.targetId, getIndex()), cx);
      return;
    }
    if (hidMark) {
      cx.notify();
    }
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

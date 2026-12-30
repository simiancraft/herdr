import { InputState, ScrollHandle, VirtualListScrollHandle } from 'gpui-base';
import type { Context, MouseButtonEvent } from 'gpui-kit';
import { findLaneAnchorIndex } from '../model/factory/station.ts';
import type { PointerPoint, RepeatClickKind, RepeatClickState } from '../model/nav/click.ts';
import {
  matchSamePositionDoubleClick,
  resolveRepeatClick,
  SAME_POSITION_CLICK_RADIUS_PX,
} from '../model/nav/click.ts';
import type { NavAction, NavState } from '../model/nav/state.ts';
import { cameraFields, selectionSubjectKey } from '../model/nav/state.ts';
import { activeFactory } from '../model/select/selection.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';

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

/** Synchronizes inspector, factory, and station-lane scroll handles after a navigation transition. */
function syncLaneScroll(
  handles: {
    inspector: ScrollHandle | null;
    factory: ScrollHandle | null;
    lane: VirtualListScrollHandle | null;
  },
  prev: NavState,
  next: NavState,
  snapshot: SimianSpaceSnapshot,
  index: SnapshotIndex,
): void {
  const prevKey = selectionSubjectKey(prev.selection);
  const nextKey = selectionSubjectKey(next.selection);
  const subjectChanged = prevKey !== nextKey;

  if (subjectChanged && next.selection.kind !== 'none') {
    handles.inspector?.scroll_to_item(next.inspectorScrollIndex ?? 0);
  }

  const prevCam = cameraFields(prev.camera);
  const nextCam = cameraFields(next.camera);
  const prevFactoryId = activeFactory(snapshot, index, prevCam.factoryId)?.id ?? null;
  const nextFactoryId = activeFactory(snapshot, index, nextCam.factoryId)?.id ?? null;
  if (
    nextCam.tab === 'factories' &&
    (next.narrowFactoryBranch !== prev.narrowFactoryBranch ||
      (prevCam.tab === 'factories' && nextFactoryId !== prevFactoryId))
  ) {
    handles.factory?.scroll_to_item(0);
  }

  if (next.selection.kind !== 'station' && next.selection.kind !== 'unclassified') {
    return;
  }
  const fIdx = index.factoryIndexById.get(next.selection.factoryId);
  if (!fIdx) return;

  const cards =
    next.selection.kind === 'station'
      ? (fIdx.cardsByStation.get(next.selection.stationId) ?? [])
      : fIdx.unclassifiedCards;

  if (next.laneScrollAnchorId !== null) {
    const anchorIdx = findLaneAnchorIndex(
      cards,
      next.laneFilter,
      next.laneScrollAnchorId,
      fIdx.cardSearchText,
    );
    if (anchorIdx >= 0) {
      handles.lane?.scroll_to_item(anchorIdx, 'center');
      return;
    }
  }
  if (subjectChanged) {
    handles.lane?.scroll_to_item(0, 'top');
  }
}

/** Updates a GPUI text input programmatically without re-entering its change handler. */
function syncTextInputValue(
  input: InputState | null,
  nextValue: string,
  setSyncing: (syncing: boolean) => void,
): void {
  if (input === null) return;
  if (input.value() === nextValue) return;
  setSyncing(true);
  try {
    input.set_value(nextValue);
  } finally {
    setSyncing(false);
  }
}

export interface ViewHandleCallbacks {
  onInputFocus: (kind: 'lane-search' | 'board-url') => void;
  onInputBlur: (kind: 'lane-search' | 'board-url') => void;
  onLaneFilterChange: (value: string, cx: Context) => void;
  onBoardUrlChange: (value: string, cx: Context) => void;
  onBoardUrlSubmit: (cx: Context) => void;
}

/** Owns persistent scroll handles and text input states for the root view. */
export class ViewHandles {
  laneSearchInput: InputState | null = null;
  boardUrlInput: InputState | null = null;
  inspectorScroll: ScrollHandle | null = null;
  factoryScroll: ScrollHandle | null = null;
  agentsScroll: VirtualListScrollHandle | null = null;
  laneScroll: VirtualListScrollHandle | null = null;
  private syncingFilter = false;
  private syncingBoardUrl = false;

  init(callbacks: ViewHandleCallbacks): void {
    this.inspectorScroll = ScrollHandle.new();
    this.factoryScroll = ScrollHandle.new();
    this.agentsScroll = VirtualListScrollHandle.new();
    this.laneScroll = VirtualListScrollHandle.new();

    this.laneSearchInput = InputState.new({ placeholder: 'Filter cards by #, title, or wait...' });
    this.laneSearchInput.on('focus', () => callbacks.onInputFocus('lane-search'));
    this.laneSearchInput.on('blur', () => callbacks.onInputBlur('lane-search'));
    this.laneSearchInput.on('change', (_e, cx) => {
      if (this.syncingFilter) return;
      callbacks.onLaneFilterChange(this.laneSearchInput?.value() ?? '', cx);
    });

    this.boardUrlInput = InputState.new({
      placeholder: 'https://github.com/orgs/<login>/projects/<n>',
    });
    this.boardUrlInput.on('focus', () => callbacks.onInputFocus('board-url'));
    this.boardUrlInput.on('blur', () => callbacks.onInputBlur('board-url'));
    this.boardUrlInput.on('change', (_e, cx) => {
      if (this.syncingBoardUrl) return;
      callbacks.onBoardUrlChange(this.boardUrlInput?.value() ?? '', cx);
    });
    this.boardUrlInput.on('submit', (_e, cx) => callbacks.onBoardUrlSubmit(cx));
  }

  close(): void {
    this.inspectorScroll?.release();
    this.inspectorScroll = null;
    this.factoryScroll?.release();
    this.factoryScroll = null;
    this.agentsScroll?.release();
    this.agentsScroll = null;
    this.laneScroll?.release();
    this.laneScroll = null;
    this.laneSearchInput = null;
    this.boardUrlInput = null;
  }

  syncFilter(nextFilter: string): void {
    syncTextInputValue(this.laneSearchInput, nextFilter, (syncing) => {
      this.syncingFilter = syncing;
    });
  }

  syncBoardUrl(nextUrl: string): void {
    syncTextInputValue(this.boardUrlInput, nextUrl, (syncing) => {
      this.syncingBoardUrl = syncing;
    });
  }

  syncScroll(
    prev: NavState,
    next: NavState,
    snapshot: SimianSpaceSnapshot,
    index: SnapshotIndex,
  ): void {
    syncLaneScroll(
      { inspector: this.inspectorScroll, factory: this.factoryScroll, lane: this.laneScroll },
      prev,
      next,
      snapshot,
      index,
    );
  }
}

import { InputState, ScrollHandle, VirtualListScrollHandle } from 'gpui-base';
import type { Context } from 'gpui-kit';
import { findLaneAnchorIndex } from '../model/factory/station.ts';
import { type DrawnOrder, visitStart } from '../model/held-order.ts';
import type { NavState } from '../model/nav/state.ts';
import { cameraFields, selectionSubjectKey } from '../model/nav/state.ts';
import { activeFactory } from '../model/select/selection.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';
import { StillParts } from './still-parts.ts';
import { TileScroll } from './tile-scroll.ts';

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
  unavailableFor: string | null = null;
  settingsScroll: ScrollHandle | null = null;
  // Back restores the same camera object. Keep its exact native offset until
  // the visit leaves the bounded history, including repeated visits to Guide.
  private readonly savedScroll = new Map<NavState['camera'], ScrollHandle>();
  private syncSettings(prev: NavState, next: NavState) {
    if (prev.camera === next.camera) return;
    if (prev.camera.tab === 'settings' && this.settingsScroll) {
      this.savedScroll.set(prev.camera, this.settingsScroll);
      this.settingsScroll = null;
    }
    if (next.camera.tab === 'settings') {
      const saved = this.savedScroll.get(next.camera);
      this.savedScroll.delete(next.camera);
      this.settingsScroll = saved ?? this.settingsScroll ?? ScrollHandle.new();
      this.revealedFocus = null;
    }
    for (const [camera, handle] of this.savedScroll) {
      if (!next.history.some((entry) => entry.camera === camera)) {
        handle.release();
        this.savedScroll.delete(camera);
      }
    }
  }
  private revealedFocus: string | null = null;
  revealInSettings(focus: string | null, row: number) {
    if (focus !== this.revealedFocus && row >= 0) this.settingsScroll?.scroll_to_item(row);
    this.revealedFocus = focus;
  }
  railScroll: ScrollHandle | null = null;
  private revealedRailFocus: string | null = null;
  /** Where the rail scrolls, what the keyboard comes to there is brought into view. */
  readonly revealInRail = (focus: string | null, item: number): void => {
    if (focus !== this.revealedRailFocus && item >= 0) this.railScroll?.scroll_to_item(item);
    this.revealedRailFocus = focus;
  };
  factoryScroll: ScrollHandle | null = null;
  bandScroll: ScrollHandle | null = null;
  private bandOffset = 0;
  /** Redraws the range beside the arrows after the overview's band has been scrolled. */
  noteBandScroll(cx: Context) {
    const offset = this.bandScroll?.offset().x ?? 0;
    if (offset === this.bandOffset) return;
    this.bandOffset = offset;
    cx.notify();
  }
  agentsScroll: VirtualListScrollHandle | null = null;
  private listDrawn: DrawnOrder | null = null;
  /** Call before the list is drawn: on a new visit with another order it moves to its start. */
  startAgentsList(order: DrawnOrder, selected: string | null) {
    const row = visitStart(this.listDrawn, order, selected);
    this.listDrawn = order;
    if (row !== null) this.agentsScroll?.scroll_to_item(row);
  }
  tileScroll: TileScroll | null = null;
  readonly tileParts = new StillParts();
  tendTiles(shown: boolean, cx: Context) {
    if (!shown) return this.tileParts.release();
    this.tileScroll?.watch(cx);
    this.tileParts.flush(cx);
  }
  laneScroll: VirtualListScrollHandle | null = null;
  private syncingFilter = false;
  private syncingBoardUrl = false;

  init(callbacks: ViewHandleCallbacks): void {
    this.inspectorScroll = ScrollHandle.new();
    this.bandScroll = ScrollHandle.new();
    this.settingsScroll = ScrollHandle.new();
    this.factoryScroll = ScrollHandle.new();
    this.railScroll = ScrollHandle.new();
    this.agentsScroll = VirtualListScrollHandle.new();
    this.tileScroll = new TileScroll();
    this.laneScroll = VirtualListScrollHandle.new();

    this.laneSearchInput = InputState.new({ placeholder: 'Filter cards by #, title, or wait...' });
    this.laneSearchInput.on('focus', () => callbacks.onInputFocus('lane-search'));
    this.laneSearchInput.on('blur', () => callbacks.onInputBlur('lane-search'));
    this.laneSearchInput.on('change', (_e, cx) => {
      if (this.syncingFilter) return;
      callbacks.onLaneFilterChange(this.laneSearchInput?.value() ?? '', cx);
    });

    this.boardUrlInput = InputState.new({
      placeholder: 'https://github.com/orgs/<login>/projects/<n> or owner/repo',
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
    this.bandScroll?.release();
    this.bandScroll = null;
    for (const handle of this.savedScroll.values()) handle.release();
    this.savedScroll.clear();
    this.settingsScroll?.release();
    this.settingsScroll = null;
    this.railScroll?.release();
    this.railScroll = null;
    this.factoryScroll?.release();
    this.factoryScroll = null;
    this.agentsScroll?.release();
    this.agentsScroll = null;
    this.tileScroll?.release();
    this.tileScroll = null;
    this.tileParts.release();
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
    this.syncSettings(prev, next);
    syncLaneScroll(
      { inspector: this.inspectorScroll, factory: this.factoryScroll, lane: this.laneScroll },
      prev,
      next,
      snapshot,
      index,
    );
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
    prevCam.tab === 'factories' &&
    nextFactoryId !== prevFactoryId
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

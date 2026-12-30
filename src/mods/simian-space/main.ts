import { InputState, ScrollHandle, VirtualListScrollHandle } from 'gpui-base';
import { fps_monitor } from 'gpui-fps';
import type {
  AsyncContext,
  Context,
  FocusHandle,
  KeyEvent,
  MouseButtonEvent,
  NativeElement,
  Task,
} from 'gpui-kit';
import { image, View } from 'gpui-kit';
import { createSurfaceHandlers } from './handlers.ts';
import { GeneratedBodyAssetStore } from './io/body-assets.ts';
import {
  formatCacheNotice,
  formatConfigSaveNotice,
  formatUnreadableConfigNotice,
  loadBoardConfig,
  loadBoardConfigDetailed,
  loadCachedFactory,
  saveBoardConfig,
  saveCachedFactory,
} from './io/cache.ts';
import { closeModOverlay, formatCommandErrorNotice } from './io/commands.ts';
import type { FactoryLoaderHost } from './io/factory-loader.ts';
import { FactoryLoader } from './io/factory-loader.ts';
import { fetchBoardPages } from './io/github.ts';
import { isChecking, isWindowVisible, readHerdrInput } from './io/herdr.ts';
import type { ParsedModProps } from './io/props.ts';
import { readModProps } from './io/props.ts';
import { attentionAssistAction, bodyActions, externalUrlAction } from './model/actions.ts';
import { ART } from './model/assets.ts';
import { BURNDOWN_BLUEPRINT } from './model/blueprint.data.ts';
import {
  createInitialDebugState,
  type DebugAction,
  type DebugScreenState,
  needsSurfaceRegen,
  reduceDebugState,
} from './model/body/debug-state.ts';
import { formatPngEncoderSummary, getPngEncoderDiagnostics } from './model/body/png.ts';
import { GENERATED_BIOMES, type GeneratedBodyBundle } from './model/body/spec.ts';
import { buildDemoSnapshot } from './model/demo.ts';
import type { FactoryLoadState } from './model/factory/load.ts';
import { buildFactorySnapshot } from './model/factory/snapshot.ts';
import { findLaneAnchorIndex } from './model/factory/station.ts';
import type { FamilySummary } from './model/family.ts';
import { computeFamily } from './model/family.ts';
import type { ActivationKeyToken } from './model/focus/keys.ts';
import {
  ACTION_ESCAPE,
  ACTION_FOCUS_NEXT,
  ACTION_FOCUS_PREV,
  activationKeyToken,
  FOCUS_KEY_CONTEXT,
  keyToIntent,
  resolveEscapeLadder,
  SCOPED_KEY_BINDINGS,
} from './model/focus/keys.ts';
import { buildFocusPath, focusTargetToNavAction } from './model/focus/path.ts';
import {
  createInitialFocusState,
  reconcileFocus,
  reduceFocus,
  resolveVisibleFocusHint,
} from './model/focus/reduce.ts';
import type {
  FocusAction,
  FocusEffect,
  FocusMemberId,
  FocusPath,
  FocusState,
  FocusStopId,
  FocusTarget,
} from './model/focus/types.ts';
import { quantizeViewport } from './model/geometry.ts';
import { sameLiveInput } from './model/live/equal.ts';
import { buildLiveSnapshot } from './model/live/snapshot.ts';
import { eventsModePresentation, shellModePresentation } from './model/mode.ts';
import type { PointerPoint, RepeatClickKind, RepeatClickState } from './model/nav/click.ts';
import {
  matchSamePositionDoubleClick,
  resolveRepeatClick,
  SAME_POSITION_CLICK_RADIUS_PX,
} from './model/nav/click.ts';
import { navigate } from './model/nav/reduce.ts';
import type { NavAction, NavState } from './model/nav/state.ts';
import {
  cameraFields,
  canNavigateBack,
  collapsedPhasesFor,
  createInitialNavState,
  selectionSubjectKey,
} from './model/nav/state.ts';
import { activeFactory } from './model/select/selection.ts';
import type { SnapshotIndex } from './model/select/snapshot-index.ts';
import { indexSnapshot } from './model/select/snapshot-index.ts';
import type { Body, Factory, LiveInput, SimianSpaceSnapshot } from './model/types.ts';
import { uiTokens } from './ui/tokens.ts';
import { renderAgentsTab } from './views/agents/index.ts';
import { renderDebugTab } from './views/debug/index.ts';
import { renderEventsTab } from './views/events/index.ts';
import { renderFactoryCanvas } from './views/factory/index.ts';
import type { FactoryConfigControls } from './views/factory/layout.ts';
import { renderInspector } from './views/inspector/index.ts';
import { renderActionNoticeBar, renderBottomBar } from './views/shell/bottom-bar.ts';
import { computeCanvasBudget, computeSkyCover, workspaceLayout } from './views/shell/layout.ts';
import { renderFocusHintBar } from './views/shell/parts/focus-hint-bar.ts';
import { renderLeftRail } from './views/shell/rail.ts';
import { renderTopBar } from './views/shell/top-bar.ts';
import { renderUniverseCanvas } from './views/universe/index.ts';

const DOUBLE_CLICK_MS = 350;
const FOCUS_WATCH_INTERVAL_MS = 100;
const KEYS_BOUND_SESSION_KEY = 'simian-space:keys-bound:v1';
const KEYS_BOUND_SESSION_VALUE = 'bound';

let moduleKeysBound = false;

interface HostWindowFocusBridge {
  sessionStorage?: {
    getItem?: (key: string) => string | null;
    setItem?: (key: string, value: string) => void;
  };
  focus_next?: () => void;
  focus_prev?: () => void;
}

function hostWindowBridge(): HostWindowFocusBridge | undefined {
  return (globalThis as { window?: HostWindowFocusBridge }).window;
}

function ensureScopedKeyBindings(cx: AsyncContext): void {
  if (moduleKeysBound) return;
  const win = hostWindowBridge();
  try {
    if (win?.sessionStorage?.getItem?.(KEYS_BOUND_SESSION_KEY) === KEYS_BOUND_SESSION_VALUE) {
      moduleKeysBound = true;
      return;
    }
  } catch {
    // sessionStorage may be absent in unit-test stand-ins; fall back to module guard.
  }
  cx.bind_keys(SCOPED_KEY_BINDINGS.map((binding) => ({ ...binding })));
  moduleKeysBound = true;
  try {
    win?.sessionStorage?.setItem?.(KEYS_BOUND_SESSION_KEY, KEYS_BOUND_SESSION_VALUE);
  } catch {
    // ignore storage write failures
  }
}

function loaderHost(cx: Context | AsyncContext): FactoryLoaderHost {
  return {
    spawn: (run) => cx.spawn((asyncCx) => run(loaderHost(asyncCx))),
    notify: () => cx.notify(),
  };
}

export default class SimianSpace extends View {
  private modProps: ParsedModProps = {
    demo: false,
    overlay: null,
    initialTab: null,
    initialScale: null,
  };
  private nav: NavState = createInitialNavState(this.modProps);
  private focus: FocusState = createInitialFocusState({ isOverlay: false, initialTab: 'universe' });
  private focusHandle: FocusHandle | null = null;
  private modalFocusHandle: FocusHandle | null = null;
  private focusedInput: 'lane-search' | 'board-url' | null = null;
  private lastRootFocused = false;
  private pointerFocused = false;
  private readonly heldActivationKeys = new Set<ActivationKeyToken>();
  private laneSearchInput: InputState | null = null;
  private boardUrlInput: InputState | null = null;
  private inspectorScrollHandle: ScrollHandle | null = null;
  private factoryScrollHandle: ScrollHandle | null = null;
  private agentsScrollHandle: VirtualListScrollHandle | null = null;
  private laneScrollHandle: VirtualListScrollHandle | null = null;
  private clockTask: Task | null = null;
  private focusWatchTask: Task | null = null;
  private syncingFilterInput = false;
  private syncingBoardUrlInput = false;
  private actionNotice: string | null = null;
  private readonly factoryLoader = new FactoryLoader({
    fetchPages: (target, options) => fetchBoardPages(target, options),
    loadConfig: () => loadBoardConfig(),
    loadConfigDetailed: () => loadBoardConfigDetailed(),
    saveConfig: (config) => saveBoardConfig(config),
    loadCache: (url, machine) => loadCachedFactory(url, machine),
    saveCache: (entry) => saveCachedFactory(entry),
    formatCacheNotice,
    formatConfigSaveNotice,
    formatUnreadableConfigNotice,
    buildSnapshot: (pages, fetchedAtMs) =>
      buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, fetchedAtMs),
    now: () => Date.now(),
    isChecking: () => isChecking(),
    isVisible: () => isWindowVisible(),
    isDemoMode: () => this.nav.demoMode,
    onSyncUrlDraft: (url) => this.syncBoardUrlInput(url),
    onSnapshotFetchedAt: (fetchedAtMs) => {
      this.nowMs = fetchedAtMs;
    },
  });
  private viewportWidth = 1600;
  private viewportHeight = 960;
  private measuredViewport: { width: number; height: number } | null = null;
  private nowMs = Date.now();
  private cachedLiveInput: LiveInput | null = null;
  private cachedLiveFactory: Factory | null = null;
  private cachedLiveSnapshot: SimianSpaceSnapshot | null = null;
  private cachedLiveIndex: SnapshotIndex | null = null;
  private cachedDemoSnapshot: SimianSpaceSnapshot | null = null;
  private cachedDemoIndex: SnapshotIndex | null = null;
  private cachedFamily: {
    factory: Factory;
    familyKey: string;
    summary: FamilySummary;
  } | null = null;
  private lastEntityClick: RepeatClickState | null = null;
  private lastPointerDown: PointerPoint | null = null;
  private suppressNextClick = false;
  private debugState: DebugScreenState = createInitialDebugState();
  private readonly bodyAssetStore = new GeneratedBodyAssetStore();
  private debugBundle: GeneratedBodyBundle | null = null;
  private debugStressPaths: readonly string[] = [];
  private debugLoading = false;
  private debugError: string | null = null;
  private debugSurfaceGenCount = 0;
  private debugRequestSeq = 0;

  private triggerDebugRegen(cx: Context | AsyncContext): void {
    if (isChecking()) return;
    const seq = ++this.debugRequestSeq;
    const { seed, biome, rings } = this.debugState.spec;
    this.debugLoading = true;
    this.debugError = null;
    cx.spawn(async (asyncCx) => {
      try {
        const yieldTurn = () => asyncCx.sleep(1);
        const bundle = await this.bodyAssetStore.prepareForSpec({ seed, biome, rings }, yieldTurn);
        if (seq !== this.debugRequestSeq) return;
        this.debugBundle = bundle;
        this.debugSurfaceGenCount += 1;
        this.debugLoading = false;

        if (this.debugStressPaths.length === 0) {
          const paths: string[] = [];
          for (let i = 0; i < 10; i += 1) {
            await yieldTurn();
            const b = GENERATED_BIOMES[i % GENERATED_BIOMES.length] ?? 'verdant';
            const path = await this.bodyAssetStore.ensureStressSurface(
              { seed: 100 + i * 37, biome: b },
              32,
            );
            if (path !== null) paths.push(path);
          }
          this.debugStressPaths = paths;
        }
        asyncCx.notify();
      } catch (err) {
        if (seq !== this.debugRequestSeq) return;
        this.debugLoading = false;
        this.debugError = `Body asset generation failed: ${String(err)}`;
        asyncCx.notify();
      }
    });
  }

  private handleDebugAction(action: DebugAction, cx: Context): void {
    this.debugState = reduceDebugState(this.debugState, action);
    if (needsSurfaceRegen(action) || (this.debugBundle === null && !this.debugLoading)) {
      this.triggerDebugRegen(cx);
    }
    cx.notify();
  }

  private guardClick<Args extends unknown[]>(fn: (...args: Args) => void): (...args: Args) => void {
    return (...args: Args) => {
      if (this.suppressNextClick) return;
      fn(...args);
    };
  }

  private zoomCapturedEntity(kind: RepeatClickKind, targetId: string, cx: Context): void {
    if (kind === 'machine') {
      const { index } = this.currentData();
      const machine = index.machineById.get(targetId);
      if (machine?.connection === 'connected') {
        this.dispatch({ type: 'zoom-machine', machineId: targetId }, cx);
      } else {
        this.dispatch({ type: 'select-machine', machineId: targetId }, cx);
      }
      return;
    }
    if (kind === 'system') {
      this.dispatch({ type: 'zoom-system', systemId: targetId }, cx);
      return;
    }
    this.dispatch({ type: 'zoom-body', bodyId: targetId }, cx);
  }

  private handleRootMouseDown(event: MouseButtonEvent, cx: Context): void {
    const pos: PointerPoint = { x: event.position.x, y: event.position.y };
    this.lastPointerDown = pos;
    this.suppressNextClick = false;
    this.pointerFocused = true;
    this.heldActivationKeys.clear();
    const hidMark = this.focus.visible;
    if (hidMark) {
      this.focus = { ...this.focus, visible: false, hintDismissedFor: null };
    }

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
      this.zoomCapturedEntity(matched.kind, matched.targetId, cx);
      return;
    }
    if (hidMark) {
      cx.notify();
    }
  }

  private handleEntityClick(
    kind: RepeatClickKind,
    clickedId: string,
    clickCount: number,
    cx: Context,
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
      this.zoomCapturedEntity(kind, outcome.targetId, cx);
      return;
    }

    if (kind === 'machine') {
      this.dispatch({ type: 'select-machine', machineId: outcome.targetId }, cx);
      return;
    }
    if (kind === 'system') {
      this.dispatch({ type: 'select-system', systemId: outcome.targetId }, cx);
      return;
    }
    this.dispatch({ type: 'select-body', bodyId: outcome.targetId }, cx);
  }

  private readonly handlers = createSurfaceHandlers({
    guardClick: (fn) => this.guardClick(fn),
    dispatch: (action, cx) => this.dispatch(action, cx),
    handleEntityClick: (kind, clickedId, clickCount, cx) =>
      this.handleEntityClick(kind, clickedId, clickCount, cx),
    activateFocusTarget: (target, source, cx, pointerAdopt) =>
      this.activateFocusTarget(target, source, cx, pointerAdopt),
    adoptPointerFocus: (stopId, memberId) => {
      const path = this.buildCurrentFocusPath();
      this.focus = reduceFocus(this.focus, { type: 'pointer-adopt', stopId, memberId }, path).state;
    },
    currentData: () => this.currentData(),
    currentMode: () => this.currentMode(),
    isReplaying: () => this.isReplaying(),
    getNav: () => this.nav,
    getOverlayId: () => this.modProps.overlay,
    getMeasuredViewport: () => this.measuredViewport,
    getInspectorScrollHandle: () => this.inspectorScrollHandle,
    recordCommandResult: (actionLabel, result, cx) =>
      this.recordCommandResult(actionLabel, result, cx),
    clearActionNotice: (cx) => {
      this.actionNotice = null;
      cx.notify();
    },
    getFactoryLoader: () => this.factoryLoader,
    loaderHost: (cx) => loaderHost(cx),
    saveBoardConfiguration: (cx) => this.saveBoardConfiguration(cx),
    cancelBoardConfiguration: (cx) => this.cancelBoardConfiguration(cx),
  });

  override init(_props: unknown, cx: AsyncContext): void {
    this.modProps = readModProps();
    this.nav = createInitialNavState(this.modProps);
    this.focus = createInitialFocusState({
      isOverlay: this.modProps.overlay !== null,
      initialTab: cameraFields(this.nav.camera).tab,
    });
    this.focusHandle = cx.focus_handle();
    this.modalFocusHandle = cx.focus_handle();
    this.heldActivationKeys.clear();
    this.pointerFocused = false;
    if (!isChecking()) {
      ensureScopedKeyBindings(cx);
      if (this.modProps.overlay !== null) {
        this.focusHandle.focus();
      }
    }
    this.lastRootFocused = this.ownsKeyboardFocus();

    this.inspectorScrollHandle = ScrollHandle.new();
    this.factoryScrollHandle = ScrollHandle.new();
    this.agentsScrollHandle = VirtualListScrollHandle.new();
    this.laneScrollHandle = VirtualListScrollHandle.new();

    this.laneSearchInput = InputState.new({ placeholder: 'Filter cards by #, title, or wait...' });
    this.laneSearchInput.on('focus', () => {
      this.focusedInput = 'lane-search';
      this.heldActivationKeys.clear();
    });
    this.laneSearchInput.on('blur', () => {
      if (this.focusedInput === 'lane-search') this.focusedInput = null;
      this.heldActivationKeys.clear();
    });
    this.laneSearchInput.on('change', (_e, innerCx) => {
      if (this.syncingFilterInput) return;
      const value = this.laneSearchInput?.value() ?? '';
      this.dispatch({ type: 'set-lane-filter', value }, innerCx);
    });

    this.boardUrlInput = InputState.new({
      placeholder: 'https://github.com/orgs/<login>/projects/<n>',
    });
    this.boardUrlInput.on('focus', () => {
      this.focusedInput = 'board-url';
      this.heldActivationKeys.clear();
    });
    this.boardUrlInput.on('blur', () => {
      if (this.focusedInput === 'board-url') this.focusedInput = null;
      this.heldActivationKeys.clear();
    });
    this.boardUrlInput.on('change', (_e, innerCx) => {
      if (this.syncingBoardUrlInput) return;
      const value = this.boardUrlInput?.value() ?? '';
      if (this.factoryLoader.setUrlDraft(value)) {
        innerCx.notify();
      }
    });
    this.boardUrlInput.on('submit', (_e, innerCx) => {
      this.saveBoardConfiguration(innerCx);
    });

    if (!isChecking()) {
      this.factoryLoader.startInit(loaderHost(cx));
      if (cameraFields(this.nav.camera).tab === 'debug') {
        this.triggerDebugRegen(cx);
      }

      this.clockTask = cx.timer.every(15_000, (tickCx) => {
        this.nowMs = Date.now();
        if (!isWindowVisible()) return;
        if (!this.factoryLoader.maybeAutoRefresh(loaderHost(tickCx), this.nowMs)) {
          tickCx.notify();
        }
      });

      this.focusWatchTask = cx.timer.every(FOCUS_WATCH_INTERVAL_MS, (tickCx) => {
        if (!isWindowVisible()) return;
        this.syncFocusOwnership(tickCx);
      });
    }
  }

  override close(_cx: AsyncContext): void {
    if (this.clockTask !== null) {
      this.clockTask.cancel();
      this.clockTask = null;
    }
    if (this.focusWatchTask !== null) {
      this.focusWatchTask.cancel();
      this.focusWatchTask = null;
    }
    this.factoryLoader.close();
    this.heldActivationKeys.clear();
    this.lastRootFocused = false;
    this.pointerFocused = false;
    this.focusHandle?.release();
    this.focusHandle = null;
    this.modalFocusHandle?.release();
    this.modalFocusHandle = null;
    this.focusedInput = null;
    this.inspectorScrollHandle?.release();
    this.inspectorScrollHandle = null;
    this.factoryScrollHandle?.release();
    this.factoryScrollHandle = null;
    this.agentsScrollHandle?.release();
    this.agentsScrollHandle = null;
    this.laneScrollHandle?.release();
    this.laneScrollHandle = null;
    this.laneSearchInput = null;
    this.boardUrlInput = null;
  }

  private syncBoardUrlInput(nextUrl: string): void {
    if (this.boardUrlInput === null) return;
    if (this.boardUrlInput.value() === nextUrl) return;
    this.syncingBoardUrlInput = true;
    try {
      this.boardUrlInput.set_value(nextUrl);
    } finally {
      this.syncingBoardUrlInput = false;
    }
  }

  private saveBoardConfiguration(cx: Context): void {
    if (!this.factoryLoader.saveConfig(loaderHost(cx))) return;
    this.boardUrlInput?.blur();
    this.focusHandle?.focus();
  }

  private cancelBoardConfiguration(cx: Context): void {
    if (!this.factoryLoader.cancelConfig()) return;
    this.boardUrlInput?.blur();
    this.focusHandle?.focus();
    cx.notify();
  }

  private currentData(): { snapshot: SimianSpaceSnapshot; index: SnapshotIndex } {
    if (this.nav.demoMode) {
      if (this.cachedDemoSnapshot !== null && this.cachedDemoIndex !== null) {
        return { snapshot: this.cachedDemoSnapshot, index: this.cachedDemoIndex };
      }
      const nextDemo = buildDemoSnapshot(this.nowMs);
      const nextIndex = indexSnapshot(nextDemo);
      this.cachedDemoSnapshot = nextDemo;
      this.cachedDemoIndex = nextIndex;
      return { snapshot: nextDemo, index: nextIndex };
    }

    const input = readHerdrInput();
    const liveFactory = this.factoryLoader.snapshot().activeFactory;
    if (
      this.cachedLiveInput !== null &&
      this.cachedLiveSnapshot !== null &&
      this.cachedLiveIndex !== null &&
      this.cachedLiveFactory === liveFactory &&
      sameLiveInput(this.cachedLiveInput, input)
    ) {
      return { snapshot: this.cachedLiveSnapshot, index: this.cachedLiveIndex };
    }
    this.nowMs = Date.now();
    const baseLive = buildLiveSnapshot(input, this.nowMs);
    const nextLive: SimianSpaceSnapshot =
      liveFactory !== null ? { ...baseLive, factories: [liveFactory] } : baseLive;
    const nextIndex = indexSnapshot(nextLive);
    this.cachedLiveInput = input;
    this.cachedLiveFactory = liveFactory;
    this.cachedLiveSnapshot = nextLive;
    this.cachedLiveIndex = nextIndex;
    return { snapshot: nextLive, index: nextIndex };
  }

  private currentMode(): SimianSpaceSnapshot['mode'] {
    return this.nav.demoMode ? 'demo' : 'live';
  }

  private recordCommandResult(
    actionLabel: string,
    result: { error: string | null; standalone?: boolean },
    cx: Context,
  ): void {
    const notice = formatCommandErrorNotice(actionLabel, result);
    if (notice !== null) {
      this.actionNotice = notice;
      cx.notify();
    } else if (this.actionNotice !== null) {
      this.actionNotice = null;
      cx.notify();
    }
  }

  private isReplaying(): boolean {
    return this.nav.replayEventId !== null;
  }

  private syncFilterInput(nextFilter: string): void {
    if (this.laneSearchInput === null) return;
    if (this.laneSearchInput.value() === nextFilter) return;
    this.syncingFilterInput = true;
    try {
      this.laneSearchInput.set_value(nextFilter);
    } finally {
      this.syncingFilterInput = false;
    }
  }

  private syncLaneScroll(
    prev: NavState,
    next: NavState,
    snapshot: SimianSpaceSnapshot,
    index: SnapshotIndex,
  ): void {
    const prevKey = selectionSubjectKey(prev.selection);
    const nextKey = selectionSubjectKey(next.selection);
    const subjectChanged = prevKey !== nextKey;

    // Reset inspector body scroll when switching to a different subject, or restore
    // the clicked item's index when returning via Back from a followed blocker or parent.
    if (subjectChanged && next.selection.kind !== 'none') {
      this.inspectorScrollHandle?.scroll_to_item(next.inspectorScrollIndex ?? 0);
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
      this.factoryScrollHandle?.scroll_to_item(0);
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
        this.laneScrollHandle?.scroll_to_item(anchorIdx, 'center');
        return;
      }
    }
    if (subjectChanged) {
      this.laneScrollHandle?.scroll_to_item(0, 'top');
    }
  }

  private dispatch(action: NavAction, cx: Context): void {
    const { snapshot, index } = this.currentData();
    const prev = this.nav;
    const next = navigate(prev, action, snapshot, index);
    if (next === prev) return;
    this.actionNotice = null;
    if (
      action.type === 'switch-tab' ||
      action.type === 'back' ||
      action.type === 'close-inspector' ||
      action.type === 'zoom-machine' ||
      action.type === 'zoom-system' ||
      action.type === 'zoom-body' ||
      action.type === 'toggle-demo'
    ) {
      this.lastEntityClick = null;
    }
    this.nav = next;
    if (next.laneFilter !== prev.laneFilter) {
      this.syncFilterInput(next.laneFilter);
    }
    this.syncLaneScroll(prev, next, snapshot, index);
    if (
      cameraFields(next.camera).tab === 'debug' &&
      this.debugBundle === null &&
      !this.debugLoading
    ) {
      this.triggerDebugRegen(cx);
    }
    if (
      action.type === 'toggle-demo' &&
      !next.demoMode &&
      this.factoryLoader.maybeAutoRefresh(loaderHost(cx), Date.now())
    ) {
      return;
    }
    cx.notify();
  }

  private activeFocusHandle(): FocusHandle | null {
    return this.focusHandle;
  }

  private isTextFieldFocused(): boolean {
    return this.focusedInput !== null || !this.activeFocusHandle()?.is_focused();
  }

  private ownsKeyboardFocus(): boolean {
    return (
      this.focusedInput !== null ||
      this.focusHandle?.is_focused() === true ||
      this.modalFocusHandle?.is_focused() === true
    );
  }

  /**
   * Detects focus gain and focus loss on the root handle (W3) since `gpui-kit`
   * declares no `on_focus`/`on_blur` listener on `FocusHandle` or `View`.
   * - On loss: clears held-key gate (W2) and hides mark/hint while retaining active IDs.
   * - On keyboard gain (not preceded by mouse-down): enters keyboard mode on the active tab or retained ID.
   */
  private syncFocusOwnership(cx: Context): boolean {
    const rootFocused = this.ownsKeyboardFocus();
    if (rootFocused === this.lastRootFocused) return false;
    this.lastRootFocused = rootFocused;
    if (!rootFocused) {
      this.pointerFocused = false;
      this.heldActivationKeys.clear();
      if (this.focus.visible) {
        this.focus = { ...this.focus, visible: false, hintDismissedFor: null };
        cx.notify();
        return true;
      }
      return false;
    }
    if (this.pointerFocused) {
      this.pointerFocused = false;
      return false;
    }
    if (!this.focus.visible) {
      const path = this.buildCurrentFocusPath();
      const { state, effect } = reduceFocus(
        this.focus,
        { type: 'enter-keyboard', defaultTab: cameraFields(this.nav.camera).tab },
        path,
      );
      this.focus = state;
      this.applyFocusEffect(effect, cx);
      cx.notify();
      return true;
    }
    return false;
  }

  private buildCurrentFocusPath(): FocusPath {
    const loader = this.factoryLoader.snapshot();
    const { snapshot, index } = this.currentData();
    const cam = cameraFields(this.nav.camera);
    const currentFactory = activeFactory(snapshot, index, cam.factoryId);
    const inspectorOpen = this.nav.selection.kind !== 'none';
    const budget = computeCanvasBudget(this.viewportWidth, this.viewportHeight, inspectorOpen);
    return buildFocusPath({
      snapshot,
      index,
      tab: cam.tab,
      scale: cam.scale,
      scan: this.nav.scan,
      machineId: cam.machineId,
      systemId: cam.systemId,
      planetId: cam.planetId,
      factoryId: currentFactory?.id ?? null,
      canGoBack: canNavigateBack(this.nav),
      isOverlay: this.modProps.overlay !== null,
      narrowWindow: budget.narrowWindow,
      inspectorOpen,
      factoryBoardConfigured:
        this.nav.demoMode || loader.boardConfig !== null || currentFactory !== null,
      replayEventId: this.nav.replayEventId,
      actionNotice: this.actionNotice,
      modePresentation: shellModePresentation(snapshot.mode),
      railWidth: budget.railWidth,
      canvasWidth: budget.canvasWidth,
      canvasHeight: budget.canvasHeight,
    });
  }

  private applyFocusEffect(effect: FocusEffect, cx: Context): void {
    if (effect.kind === 'none') return;
    if (effect.kind === 'reveal') {
      if (effect.stopId === 'canvas:agents-roster') {
        this.agentsScrollHandle?.scroll_to_item(effect.scrollIndex);
      }
      return;
    }
    if (effect.kind === 'leave-host') {
      this.heldActivationKeys.clear();
      this.pointerFocused = false;
      const win = hostWindowBridge();
      if (effect.direction === 'next') {
        win?.focus_next?.();
      } else {
        win?.focus_prev?.();
      }
      return;
    }
    if (effect.kind === 'activate') {
      this.activateFocusTarget(effect.target, 'keyboard', cx);
    }
  }

  private activateFocusTarget(
    target: FocusTarget,
    source: 'pointer' | 'keyboard',
    cx: Context,
    pointerAdopt?: { readonly stopId: FocusStopId; readonly memberId: FocusMemberId },
  ): void {
    if (source === 'pointer' && pointerAdopt !== undefined) {
      const path = this.buildCurrentFocusPath();
      this.focus = reduceFocus(
        this.focus,
        { type: 'pointer-adopt', stopId: pointerAdopt.stopId, memberId: pointerAdopt.memberId },
        path,
      ).state;
    }
    if (target.kind === 'close-overlay') {
      closeModOverlay(this.modProps.overlay);
      return;
    }
    if (target.kind === 'notice-dismiss') {
      if (this.actionNotice !== null) {
        this.actionNotice = null;
        this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
        cx.notify();
      }
      return;
    }
    const navAction = focusTargetToNavAction(target);
    if (navAction !== null) {
      this.dispatch(navAction, cx);
      if (navAction.type === 'switch-tab') {
        this.focus = reduceFocus(
          this.focus,
          { type: 'sync-tab', tab: navAction.tab },
          this.buildCurrentFocusPath(),
        ).state;
      }
    }
  }

  private performFocusAction(action: FocusAction, path: FocusPath, cx: Context): void {
    const prevFocus = this.focus;
    const { state, effect } = reduceFocus(prevFocus, action, path);
    this.focus = state;
    if (effect.kind !== 'none') {
      this.applyFocusEffect(effect, cx);
      cx.stop_propagation();
      if (effect.kind !== 'activate' || state !== prevFocus) {
        cx.notify();
      }
      return;
    }
    if (action.type !== 'activate' || state !== prevFocus) {
      cx.stop_propagation();
      cx.notify();
    }
  }

  private performEscape(textFieldFocused: boolean, cx: Context): void {
    const path = textFieldFocused ? null : this.buildCurrentFocusPath();
    const loader = this.factoryLoader.snapshot();
    const step = resolveEscapeLadder({
      textFieldFocused,
      hasVisibleHint: path !== null && resolveVisibleFocusHint(this.focus, path) !== null,
      canCancelBoardConfig: loader.editingConfig && loader.boardConfig !== null,
      isOverlay: this.modProps.overlay !== null,
      nav: this.nav,
    });
    switch (step.kind) {
      case 'none':
        return;
      case 'blur-input':
        this.laneSearchInput?.blur();
        this.boardUrlInput?.blur();
        this.focusedInput = null;
        this.activeFocusHandle()?.focus();
        cx.stop_propagation();
        cx.notify();
        return;
      case 'dismiss-hint':
        if (path !== null) {
          this.focus = reduceFocus(this.focus, { type: 'escape-hint' }, path).state;
        }
        cx.stop_propagation();
        cx.notify();
        return;
      case 'cancel-board-config':
        if (this.factoryLoader.cancelConfig()) {
          this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
          cx.stop_propagation();
          cx.notify();
        }
        return;
      case 'nav-escape':
        this.nav = step.nextState;
        this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
        cx.stop_propagation();
        cx.notify();
        return;
      case 'close-overlay':
        cx.stop_propagation();
        closeModOverlay(this.modProps.overlay);
        return;
    }
  }

  private handleTabAction(direction: 'next' | 'prev', cx: Context): void {
    if (!this.ownsKeyboardFocus()) return;
    this.lastRootFocused = true;
    this.pointerFocused = false;
    this.suppressNextClick = false;
    if (this.focusedInput !== null) {
      this.laneSearchInput?.blur();
      this.boardUrlInput?.blur();
      this.focusedInput = null;
      this.activeFocusHandle()?.focus();
    }
    const defaultTab = cameraFields(this.nav.camera).tab;
    this.performFocusAction(
      { type: direction === 'next' ? 'tab-next' : 'tab-prev', defaultTab },
      this.buildCurrentFocusPath(),
      cx,
    );
  }

  private handleEscapeAction(cx: Context): void {
    if (!this.ownsKeyboardFocus()) return;
    this.suppressNextClick = false;
    this.performEscape(this.isTextFieldFocused(), cx);
  }

  private handleKeyUp(event: KeyEvent): void {
    const token = activationKeyToken(event.key);
    if (token !== null) {
      this.heldActivationKeys.delete(token);
    }
  }

  private handleKeyDown(event: KeyEvent, cx: Context): void {
    this.suppressNextClick = false;
    const textFieldFocused = this.isTextFieldFocused();
    if (!textFieldFocused) {
      this.lastRootFocused = true;
      this.pointerFocused = false;
    }
    const intent = keyToIntent(event.key, event.is_held === true, {
      textFieldFocused,
      canGoBack: canNavigateBack(this.nav),
      activeTab: cameraFields(this.nav.camera).tab,
      heldActivationKeys: this.heldActivationKeys,
    });
    switch (intent.kind) {
      case 'none':
        return;
      case 'consume':
        cx.stop_propagation();
        return;
      case 'escape-ladder':
        this.performEscape(textFieldFocused, cx);
        return;
      case 'focus-action':
        if (intent.activationKey !== undefined) {
          this.heldActivationKeys.add(intent.activationKey);
        }
        this.performFocusAction(intent.action, this.buildCurrentFocusPath(), cx);
        return;
      case 'back':
        this.dispatch({ type: 'back' }, cx);
        this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
        cx.stop_propagation();
        return;
      case 'shortcut':
        this.activateFocusTarget(intent.target, 'keyboard', cx);
        cx.stop_propagation();
        return;
    }
  }

  private handleResize(rawW: number, rawH: number, cx: Context): void {
    if (!(Number.isFinite(rawW) && Number.isFinite(rawH)) || rawW <= 0 || rawH <= 0) return;
    const { width: nextW, height: nextH } = quantizeViewport(rawW, rawH);
    this.measuredViewport = { width: nextW, height: nextH };
    if (nextW !== this.viewportWidth || nextH !== this.viewportHeight) {
      this.viewportWidth = nextW;
      this.viewportHeight = nextH;
      cx.notify();
    }
  }

  private resolveFamily(factory: Factory | null, familyKey: string | null): FamilySummary | null {
    if (familyKey === null) {
      this.cachedFamily = null;
      return null;
    }
    if (factory === null) return null;
    if (
      this.cachedFamily !== null &&
      this.cachedFamily.factory === factory &&
      this.cachedFamily.familyKey === familyKey
    ) {
      return this.cachedFamily.summary;
    }
    const summary = computeFamily(factory, familyKey);
    this.cachedFamily = { factory, familyKey, summary };
    return summary;
  }

  override render(): NativeElement {
    const t = uiTokens();
    const loader = this.factoryLoader.snapshot();
    const { snapshot, index } = this.currentData();
    const cam = cameraFields(this.nav.camera);
    const currentFactory = activeFactory(snapshot, index, cam.factoryId);
    const collapsedPhases = collapsedPhasesFor(this.nav, currentFactory);
    const expandedSet: ReadonlySet<string> = new Set(this.nav.expandedLists);

    const isReplay = this.isReplaying();
    const { hasUnknownStatus } = index;
    const modePresentation = shellModePresentation(snapshot.mode);
    const eventsPresentation = eventsModePresentation(snapshot.mode, { hasUnknownStatus });
    const bodyActionsFor = (body: Body) => bodyActions(body, snapshot.mode, isReplay);
    const attentionAssistFor = (bodyPresent: boolean) =>
      attentionAssistAction(bodyPresent, snapshot.mode, isReplay);
    const externalUrlActionFor = (url: string | null) =>
      externalUrlAction(url, snapshot.mode, isReplay);
    const inspectorOpen = this.nav.selection.kind !== 'none';
    const budget = computeCanvasBudget(this.viewportWidth, this.viewportHeight, inspectorOpen);
    const { narrowWindow, canvasWidth, canvasHeight } = budget;
    const sky = computeSkyCover(this.viewportWidth, this.viewportHeight);

    const focusPath = buildFocusPath({
      snapshot,
      index,
      tab: cam.tab,
      scale: cam.scale,
      scan: this.nav.scan,
      machineId: cam.machineId,
      systemId: cam.systemId,
      planetId: cam.planetId,
      factoryId: currentFactory?.id ?? null,
      canGoBack: canNavigateBack(this.nav),
      isOverlay: this.modProps.overlay !== null,
      narrowWindow,
      inspectorOpen,
      factoryBoardConfigured:
        this.nav.demoMode || loader.boardConfig !== null || currentFactory !== null,
      replayEventId: this.nav.replayEventId,
      actionNotice: this.actionNotice,
      modePresentation,
      railWidth: budget.railWidth,
      canvasWidth,
      canvasHeight,
    });
    const rootFocused = this.ownsKeyboardFocus();
    if (rootFocused !== this.lastRootFocused) {
      this.lastRootFocused = rootFocused;
      if (!rootFocused) {
        this.pointerFocused = false;
        this.heldActivationKeys.clear();
        if (this.focus.visible) {
          this.focus = { ...this.focus, visible: false, hintDismissedFor: null };
        }
      } else if (this.pointerFocused) {
        this.pointerFocused = false;
      } else if (!this.focus.visible) {
        this.focus = reduceFocus(
          this.focus,
          { type: 'enter-keyboard', defaultTab: cam.tab },
          focusPath,
        ).state;
      }
    }
    this.focus = reconcileFocus(this.focus, focusPath);
    const focusedMemberId = this.focus.visible ? this.focus.activeMemberId : null;
    const focusedAgentId =
      this.focus.visible && this.focus.activeStopId === 'canvas:agents-roster'
        ? this.focus.activeMemberId
        : null;
    const focusHintText = resolveVisibleFocusHint(this.focus, focusPath);

    const shellProps = {
      t,
      snapshot,
      index,
      tab: cam.tab,
      scale: cam.scale,
      scan: this.nav.scan,
      machineId: cam.machineId,
      systemId: cam.systemId,
      planetId: cam.planetId,
      factoryId: currentFactory?.id ?? null,
      canGoBack: canNavigateBack(this.nav),
      isOverlay: this.modProps.overlay !== null,
      narrowWindow,
      inspectorOpen,
      factoryBoardConfigured:
        this.nav.demoMode || loader.boardConfig !== null || currentFactory !== null,
      replayEventId: this.nav.replayEventId,
      reducedMotion: this.nav.reducedMotion,
      modePresentation,
      focusedMemberId,
      nowMs: this.nowMs,
      handlers: this.handlers.shell,
    };

    const isZoomedPlanet =
      cam.scale === 'planet' &&
      this.nav.selection.kind === 'body' &&
      this.nav.selection.bodyId === cam.planetId;

    const factoryLoadState: FactoryLoadState = this.nav.demoMode
      ? currentFactory !== null
        ? {
            kind: 'ready',
            current: {
              factory: currentFactory,
              fetchedAtMs: currentFactory.refreshedAtMs,
            },
          }
        : { kind: 'never-loaded' }
      : loader.loadState;

    const boardFactory: Factory | null =
      factoryLoadState.kind === 'ready' || factoryLoadState.kind === 'stale'
        ? factoryLoadState.current.factory
        : factoryLoadState.kind === 'loading'
          ? (factoryLoadState.previous?.factory ?? null)
          : null;
    const boardFamily =
      cam.tab === 'factories' ? this.resolveFamily(boardFactory, this.nav.familyKey) : null;

    const inspectorFactory: Factory | null =
      this.nav.selection.kind === 'station' || this.nav.selection.kind === 'unclassified'
        ? (index.factoryById.get(this.nav.selection.factoryId) ?? null)
        : null;
    const inspectorFamily = this.resolveFamily(inspectorFactory, this.nav.familyKey);

    const mainCanvas: NativeElement =
      cam.tab === 'universe'
        ? renderUniverseCanvas({
            canvasWidth,
            canvasHeight,
            expandedLists: expandedSet,
            t,
            snapshot,
            index,
            scale: cam.scale,
            scan: this.nav.scan,
            machineId: cam.machineId,
            systemId: cam.systemId,
            planetId: cam.planetId,
            selection: this.nav.selection,
            reducedMotion: this.nav.reducedMotion,
            preferDirectoriesWhenEmpty: modePresentation.preferDirectoriesWhenEmpty,
            nowMs: this.nowMs,
            handlers: this.handlers.universe,
          })
        : cam.tab === 'factories'
          ? renderFactoryCanvas({
              t,
              loadState: factoryLoadState,
              configNotice: this.nav.demoMode ? null : loader.configNotice,
              cacheNotice: this.nav.demoMode ? null : loader.cacheNotice,
              boardConfigControls:
                !this.nav.demoMode && this.boardUrlInput !== null
                  ? ({
                      configuredUrl: loader.boardConfig?.url ?? null,
                      configuredMachine: loader.boardConfig?.machine ?? null,
                      editing: loader.editingConfig,
                      canCancel: loader.boardConfig !== null,
                      urlDraft: loader.urlDraft,
                      urlInput: this.boardUrlInput,
                      machineDraft: loader.machineDraft,
                      availableMachines: snapshot.machines
                        .map((m) => m.machineKey)
                        .filter((k): k is string => k !== null && k.length > 0),
                      savingOrLoading: loader.savingOrLoading,
                    } satisfies FactoryConfigControls)
                  : null,
              index,
              selection: this.nav.selection,
              collapsedPhases,
              focusedPhaseId: this.nav.focusedPhaseId,
              narrowBranch: this.nav.narrowFactoryBranch,
              family: boardFamily,
              canvasWidth,
              canvasHeight,
              scrollHandle: this.factoryScrollHandle,
              nowMs: this.nowMs,
              handlers: this.handlers.factory,
            })
          : cam.tab === 'agents'
            ? renderAgentsTab({
                t,
                index,
                selection: this.nav.selection,
                focusedBodyId: focusedAgentId,
                scrollHandle: this.agentsScrollHandle,
                nowMs: this.nowMs,
                handlers: this.handlers.secondary,
                canvasWidth,
                canvasHeight,
              })
            : cam.tab === 'events'
              ? renderEventsTab({
                  t,
                  index,
                  selection: this.nav.selection,
                  filterKind: this.nav.eventFilter,
                  presentation: eventsPresentation,
                  nowMs: this.nowMs,
                  handlers: this.handlers.secondary,
                  canvasWidth,
                  canvasHeight,
                })
              : renderDebugTab({
                  t,
                  state: this.debugState,
                  bundle: this.debugBundle,
                  stressSurfacePaths: this.debugStressPaths,
                  loading: this.debugLoading,
                  error: this.debugError,
                  encoderSummary: formatPngEncoderSummary(getPngEncoderDiagnostics()),
                  surfaceGenCount: this.debugSurfaceGenCount,
                  reducedMotion: this.nav.reducedMotion,
                  fpsMonitorZone: this.debugState.showFps ? fps_monitor() : null,
                  onDispatch: (action, actionCx) => this.handleDebugAction(action, actionCx),
                });

    const inspector =
      this.laneSearchInput !== null
        ? renderInspector({
            t,
            snapshot,
            index,
            selection: this.nav.selection,
            bodyActionsFor,
            attentionAssistFor,
            externalUrlActionFor,
            eventsPresentation,
            isZoomed: isZoomedPlanet,
            nowMs: this.nowMs,
            canvasHeight,
            expandedLists: expandedSet,
            laneFilter: this.nav.laneFilter,
            laneSearchInput: this.laneSearchInput,
            stationExitStart: this.nav.stationExitStart,
            inspectorScrollHandle: this.inspectorScrollHandle,
            laneScrollHandle: this.laneScrollHandle,
            familyKey: this.nav.familyKey,
            family: inspectorFamily,
            handlers: this.handlers.inspector,
          })
        : null;

    return workspaceLayout({
      t,
      narrowWindow,
      skyZone: image(ART.sky).absolute().left(sky.left).top(sky.top).w(sky.width).h(sky.height),
      topBarZone: renderTopBar(shellProps),
      railZone: renderLeftRail(shellProps),
      canvasZone: mainCanvas,
      inspectorZone: inspector,
      actionNoticeZone:
        this.actionNotice !== null
          ? renderActionNoticeBar(
              t,
              this.actionNotice,
              (cx) => {
                this.activateFocusTarget({ kind: 'notice-dismiss' }, 'pointer', cx, {
                  stopId: 'shell:notice',
                  memberId: 'action-notice-dismiss',
                });
              },
              focusedMemberId === 'action-notice-dismiss',
            )
          : null,
      focusHintZone: focusHintText !== null ? renderFocusHintBar(t, focusHintText) : null,
      bottomBarZone: renderBottomBar(shellProps),
      onInspectorMouseDown: (e, cx) => this.handleRootMouseDown(e, cx),
    })
      .id('simian-space-root')
      .key_context(FOCUS_KEY_CONTEXT)
      .tab_index(0)
      .when(this.focusHandle !== null, (el) =>
        this.focusHandle ? el.track_focus(this.focusHandle) : el,
      )
      .on_action(ACTION_FOCUS_NEXT, (_e, cx) => this.handleTabAction('next', cx))
      .on_action(ACTION_FOCUS_PREV, (_e, cx) => this.handleTabAction('prev', cx))
      .on_action(ACTION_ESCAPE, (_e, cx) => this.handleEscapeAction(cx))
      .on_mouse_down('left', (e, cx) => this.handleRootMouseDown(e, cx))
      .on_key_down((e, cx) => this.handleKeyDown(e, cx))
      .on_key_up((e) => this.handleKeyUp(e))
      .on_size_change((size, cx) => this.handleResize(size.width, size.height, cx));
  }
}

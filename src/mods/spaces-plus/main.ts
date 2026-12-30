import { InputState, ScrollHandle, VirtualListScrollHandle, v_flex } from 'gpui-base';
import type {
  AsyncContext,
  Context,
  Entity,
  FocusHandle,
  KeyEvent,
  NativeElement,
  Task,
  ViewClass,
} from 'gpui-kit';
import { div, image, View } from 'gpui-kit';
import {
  assistTerminal,
  closeModOverlay,
  focusTerminal,
  openExternalUrl,
  peekTerminal,
  pinTerminal,
} from './io/commands.ts';
import { isChecking, isWindowVisible, readHerdrInput } from './io/herdr.ts';
import type { ParsedModProps } from './io/props.ts';
import { readModProps } from './io/props.ts';
import { ART } from './model/assets.ts';
import { buildDemoSnapshot } from './model/demo.ts';
import { findLaneAnchorIndex } from './model/factory.ts';
import { buildLiveSnapshot } from './model/live.ts';
import type { InvalidationTargets, NavAction, NavState } from './model/nav.ts';
import {
  cameraFields,
  collapsedPhasesFor,
  createInitialNavState,
  invalidationTargetsFor,
  navigate,
  resolveEscape,
  selectionSubjectKey,
} from './model/nav.ts';
import type { SnapshotIndex } from './model/select.ts';
import { activeFactory, indexSnapshot, sameLiveInput } from './model/select.ts';
import type {
  Body,
  EventFilter,
  LiveInput,
  ScanMode,
  SpacesPlusSnapshot,
  TopTab,
} from './model/types.ts';
import { renderFactoryCanvas } from './ui/factory.ts';
import { renderInspector } from './ui/inspector.ts';
import { computeCanvasBudget, computeSkyCover, workspaceLayout } from './ui/layout.ts';
import { renderBottomBar, renderLeftRail, renderTopBar } from './ui/shell.ts';
import { renderAgentsTab, renderEventsTab } from './ui/tabs.ts';
import { uiTokens } from './ui/theme.ts';
import { renderUniverseCanvas } from './ui/universe.ts';

const SIZE_BUCKET_PX = 32;
const NARROW_WINDOW_W = 960;
const DOUBLE_CLICK_MS = 350;

function quantizeSize(px: number): number {
  return Math.max(SIZE_BUCKET_PX, Math.round(px / SIZE_BUCKET_PX) * SIZE_BUCKET_PX);
}

interface ViewFactoryContext {
  readonly new: (Class: ViewClass, props?: Record<string, unknown>) => Entity;
}

/**
 * Invokes GPUI's runtime `cx.new(Class, props)` method.
 * Needed because auto-generated `types/gpui-kit.d.ts` declares `new(...)` unquoted
 * (which TypeScript parses as a construct signature rather than a method named `new`).
 */
function createRetainedView(
  cx: AsyncContext,
  viewClass: ViewClass,
  props: Record<string, unknown>,
): Entity {
  return (cx as unknown as ViewFactoryContext).new(viewClass, props);
}

interface ChildHost {
  renderCanvasContent(): NativeElement;
  renderInspectorContent(): NativeElement;
}

function extractHost(raw: unknown): ChildHost | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const candidate = (raw as { host?: unknown }).host;
  if (typeof candidate !== 'object' || candidate === null) return null;
  return candidate as ChildHost;
}

/** Retained child view owning canvas renders so inspector-only updates skip the canvas. */
class CanvasHostView extends View {
  private host: ChildHost | null = null;

  override init(props: unknown): void {
    this.host = extractHost(props);
  }

  override render(): NativeElement {
    return this.host ? this.host.renderCanvasContent() : div().size_full();
  }
}

/** Retained child view owning inspector renders so lane-filter keystrokes rebuild ONLY the inspector. */
class InspectorHostView extends View {
  private host: ChildHost | null = null;

  override init(props: unknown): void {
    this.host = extractHost(props);
  }

  override render(): NativeElement {
    return this.host ? this.host.renderInspectorContent() : div().size(0);
  }
}

export default class SpacesPlus extends View implements ChildHost {
  private modProps: ParsedModProps = {
    demo: false,
    overlay: null,
    initialTab: null,
    initialScale: null,
  };
  private nav: NavState = createInitialNavState(this.modProps);
  private focusHandle: FocusHandle | null = null;
  private laneSearchInput: InputState | null = null;
  private inspectorScrollHandle: ScrollHandle | null = null;
  private laneScrollHandle: VirtualListScrollHandle | null = null;
  private canvasEntity: Entity | null = null;
  private inspectorEntity: Entity | null = null;
  private clockTask: Task | null = null;
  private notifyTask: Task | null = null;
  private pendingTargets: InvalidationTargets = { root: false, canvas: false, inspector: false };
  private hasPendingNotify = false;
  private wakeNotify: (() => void) | null = null;
  private closed = false;
  private syncingFilterInput = false;
  private viewportWidth = 1600;
  private viewportHeight = 960;
  private nowMs = Date.now();
  private cachedLiveInput: LiveInput | null = null;
  private cachedLiveSnapshot: SpacesPlusSnapshot | null = null;
  private cachedLiveIndex: SnapshotIndex | null = null;
  private cachedDemoSnapshot: SpacesPlusSnapshot | null = null;
  private cachedDemoIndex: SnapshotIndex | null = null;
  private lastAgentClick: { id: string; atMs: number } | null = null;

  private readonly universeHandlers = {
    onSelectMachine: (machineId: string, cx: Context) =>
      this.dispatch({ type: 'select-machine', machineId }, cx),
    onZoomMachine: (machineId: string, cx: Context) =>
      this.dispatch({ type: 'zoom-machine', machineId }, cx),
    onSelectSystem: (systemId: string, cx: Context) =>
      this.dispatch({ type: 'select-system', systemId }, cx),
    onZoomSystem: (systemId: string, cx: Context) =>
      this.dispatch({ type: 'zoom-system', systemId }, cx),
    onSelectPlanet: (bodyId: string, cx: Context) =>
      this.dispatch({ type: 'select-body', bodyId }, cx),
    onZoomPlanet: (bodyId: string, cx: Context) => this.dispatch({ type: 'zoom-body', bodyId }, cx),
    onSelectExchange: (exchangeId: string, cx: Context) =>
      this.dispatch({ type: 'select-exchange', exchangeId }, cx),
    onSelectWorkstation: (workstationId: string, cx: Context) =>
      this.dispatch({ type: 'select-workstation', workstationId }, cx),
    onJumpToIssue: (factoryId: string, cardNumber: number, cx: Context) =>
      this.dispatch({ type: 'jump-to-card', factoryId, cardNumber }, cx),
    onToggleExpandedList: (key: string, cx: Context) =>
      this.dispatch({ type: 'toggle-expanded-list', key }, cx),
  };

  private readonly factoryHandlers = {
    onSelectStation: (factoryId: string, stationId: string, cx: Context) =>
      this.dispatch({ type: 'select-station', factoryId, stationId }, cx),
    onSelectUnclassified: (factoryId: string, cx: Context) =>
      this.dispatch({ type: 'select-unclassified', factoryId }, cx),
    onSelectIssue: (factoryId: string, cardId: string, fromStationId: string | null, cx: Context) =>
      this.dispatch({ type: 'select-card', factoryId, cardId, fromStationId }, cx),
    onTogglePhase: (phaseId: string, cx: Context) => {
      const { snapshot, index } = this.currentData();
      const fac = activeFactory(snapshot, index, cameraFields(this.nav.camera).factoryId);
      if (fac === null) return;
      this.dispatch({ type: 'toggle-phase', factoryId: fac.id, phaseId }, cx);
    },
    onClearFamily: (cx: Context) => this.dispatch({ type: 'clear-family' }, cx),
  };

  private readonly shellHandlers = {
    onSelectTab: (tab: TopTab, cx: Context) => this.dispatch({ type: 'switch-tab', tab }, cx),
    onSelectScan: (scan: ScanMode, cx: Context) => this.dispatch({ type: 'select-scan', scan }, cx),
    onBack: (cx: Context) => this.dispatch({ type: 'back' }, cx),
    onCrumbUniverse: (cx: Context) => this.dispatch({ type: 'crumb-universe' }, cx),
    onCrumbMachine: (machineId: string, cx: Context) =>
      this.dispatch({ type: 'crumb-machine', machineId }, cx),
    onCrumbSystem: (systemId: string, cx: Context) =>
      this.dispatch({ type: 'crumb-system', systemId }, cx),
    onOpenNeedsYou: (cx: Context) => this.dispatch({ type: 'open-needs-you' }, cx),
    onOpenFactoryDecisions: (cx: Context) => this.dispatch({ type: 'open-factory-decisions' }, cx),
    onToggleDemo: (cx: Context) => this.dispatch({ type: 'toggle-demo' }, cx),
    onCloseOverlay: (_cx: Context) => {
      closeModOverlay(this.modProps.overlay);
    },
    onPeerPrev: (cx: Context) => this.dispatch({ type: 'step-peer', delta: -1 }, cx),
    onPeerNext: (cx: Context) => this.dispatch({ type: 'step-peer', delta: 1 }, cx),
    onSelectFactory: (factoryId: string, cx: Context) =>
      this.dispatch({ type: 'select-factory', factoryId }, cx),
    onSelectReplayEvent: (eventId: string, cx: Context) =>
      this.dispatch({ type: 'toggle-replay-event', eventId }, cx),
    onReturnToLive: (cx: Context) => this.dispatch({ type: 'return-to-live' }, cx),
    onToggleReducedMotion: (cx: Context) => this.dispatch({ type: 'toggle-reduced-motion' }, cx),
  };

  private readonly inspectorHandlers = {
    onCloseInspector: (cx: Context) => this.dispatch({ type: 'close-inspector' }, cx),
    onZoomMachine: this.universeHandlers.onZoomMachine,
    onZoomSystem: this.universeHandlers.onZoomSystem,
    onZoomPlanet: this.universeHandlers.onZoomPlanet,
    onSelectPlanet: this.universeHandlers.onSelectPlanet,
    onSelectExchange: this.universeHandlers.onSelectExchange,
    onSelectWorkstation: this.universeHandlers.onSelectWorkstation,
    onSelectIssue: this.factoryHandlers.onSelectIssue,
    onSelectStation: this.factoryHandlers.onSelectStation,
    onBackToStation: (factoryId: string, stationId: string, anchorCardId: string, cx: Context) =>
      this.dispatch({ type: 'back-to-station', factoryId, stationId, anchorCardId }, cx),
    onJumpToIssue: this.universeHandlers.onJumpToIssue,
    onShowFamily: (epicNumber: number, cx: Context) =>
      this.dispatch({ type: 'toggle-family', epicNumber }, cx),
    onPeekAgent: (body: Body, _cx: Context) => {
      if (!this.canRunLiveActions()) return;
      peekTerminal(body, this.modProps.overlay);
    },
    onAssistAgent: (body: Body, _cx: Context) => {
      if (!this.canRunLiveActions()) return;
      assistTerminal(body, this.modProps.overlay);
    },
    onFocusAgent: (body: Body, _cx: Context) => {
      if (!this.canRunLiveActions()) return;
      focusTerminal(body, this.modProps.overlay);
    },
    onTogglePinAgent: (body: Body, cx: Context) => {
      if (!this.canRunLiveActions() || body.pinned === null) return;
      const result = pinTerminal(body);
      if (result.error === null) {
        this.applyInvalidation({ root: true, canvas: true, inspector: true }, cx);
      }
    },
    onOpenExternalUrl: (url: string, cx: Context) => {
      if (!this.canRunLiveActions()) return;
      openExternalUrl(url, cx);
    },
    onToggleExpandedList: (key: string, cx: Context) =>
      this.dispatch({ type: 'toggle-expanded-list', key }, cx),
  };

  private readonly secondaryHandlers = {
    onClickAgentRow: (bodyId: string, cx: Context) => {
      const now = Date.now();
      if (
        this.lastAgentClick !== null &&
        this.lastAgentClick.id === bodyId &&
        now - this.lastAgentClick.atMs <= DOUBLE_CLICK_MS
      ) {
        this.lastAgentClick = null;
        this.dispatch({ type: 'zoom-body', bodyId }, cx);
      } else {
        this.lastAgentClick = { id: bodyId, atMs: now };
        this.dispatch({ type: 'select-body', bodyId }, cx);
      }
    },
    onSelectEvent: (eventId: string, cx: Context) =>
      this.dispatch({ type: 'select-event', eventId }, cx),
    onFilterEventKind: (kind: EventFilter, cx: Context) =>
      this.dispatch({ type: 'filter-event-kind', kind }, cx),
  };

  override init(_props: unknown, cx: AsyncContext): void {
    this.modProps = readModProps();
    this.nav = createInitialNavState(this.modProps);
    this.focusHandle = cx.focus_handle();
    if (!isChecking() && this.modProps.overlay !== null) {
      this.focusHandle.focus();
    }

    this.canvasEntity = createRetainedView(cx, CanvasHostView, { host: this });
    this.inspectorEntity = createRetainedView(cx, InspectorHostView, { host: this });
    this.inspectorScrollHandle = ScrollHandle.new();
    this.laneScrollHandle = VirtualListScrollHandle.new();

    this.laneSearchInput = InputState.new({ placeholder: 'Filter cards by #, title, or wait...' });
    this.laneSearchInput.on('change', (_e, innerCx) => {
      if (this.syncingFilterInput) return;
      const value = this.laneSearchInput?.value() ?? '';
      this.dispatch({ type: 'set-lane-filter', value }, innerCx);
    });

    if (!isChecking()) {
      // Owned by root SpacesPlus: `rootAsyncCx.notify()` redraws root SpacesPlus even when
      // woken from a click inside retained CanvasHostView or InspectorHostView, and wakes
      // retained children immediately on live-data changes without calling notify() in render().
      this.notifyTask = cx.spawn(async (rootAsyncCx) => {
        for (;;) {
          if (!this.hasPendingNotify) {
            await new Promise<void>((resolve) => {
              this.wakeNotify = resolve;
            });
          }
          this.hasPendingNotify = false;
          if (this.closed) return;
          const { root, canvas, inspector } = this.pendingTargets;
          this.pendingTargets = { root: false, canvas: false, inspector: false };
          if (root) rootAsyncCx.notify();
          if (canvas && this.canvasEntity !== null) rootAsyncCx.notify(this.canvasEntity);
          if (inspector && this.inspectorEntity !== null) rootAsyncCx.notify(this.inspectorEntity);
        }
      });

      this.clockTask = cx.timer.every(15_000, (tickCx) => {
        if (!isWindowVisible()) return;
        this.nowMs = Date.now();
        this.applyInvalidation(invalidationTargetsFor({ kind: 'clock-tick' }), tickCx);
      });
    }
  }

  override close(_cx: AsyncContext): void {
    this.closed = true;
    this.hasPendingNotify = false;
    if (this.wakeNotify !== null) {
      const wake = this.wakeNotify;
      this.wakeNotify = null;
      wake();
    }
    if (this.notifyTask !== null) {
      this.notifyTask.cancel();
      this.notifyTask = null;
    }
    if (this.clockTask !== null) {
      this.clockTask.cancel();
      this.clockTask = null;
    }
    this.inspectorScrollHandle?.release();
    this.inspectorScrollHandle = null;
    this.laneScrollHandle?.release();
    this.laneScrollHandle = null;
    this.canvasEntity?.release();
    this.canvasEntity = null;
    this.inspectorEntity?.release();
    this.inspectorEntity = null;
  }

  private scheduleTargets(targets: InvalidationTargets): void {
    if (!(targets.root || targets.canvas || targets.inspector)) return;
    this.pendingTargets.root = this.pendingTargets.root || targets.root;
    this.pendingTargets.canvas = this.pendingTargets.canvas || targets.canvas;
    this.pendingTargets.inspector = this.pendingTargets.inspector || targets.inspector;
    this.hasPendingNotify = true;
    if (this.wakeNotify !== null) {
      const wake = this.wakeNotify;
      this.wakeNotify = null;
      wake();
    }
  }

  private applyInvalidation(targets: InvalidationTargets, cx?: Context): void {
    if (!(targets.root || targets.canvas || targets.inspector)) return;
    if (cx !== undefined) {
      if (targets.canvas && this.canvasEntity !== null) cx.notify(this.canvasEntity);
      if (targets.inspector && this.inspectorEntity !== null) cx.notify(this.inspectorEntity);
      if (targets.root) {
        // Notify current context synchronously (covers root-originated events) and wake root's
        // spawn task so child-originated clicks always invalidate root SpacesPlus too.
        cx.notify();
        this.scheduleTargets({ root: true, canvas: false, inspector: false });
      }
      return;
    }
    this.scheduleTargets(targets);
  }

  private currentData(): { snapshot: SpacesPlusSnapshot; index: SnapshotIndex } {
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
    if (
      this.cachedLiveInput !== null &&
      this.cachedLiveSnapshot !== null &&
      this.cachedLiveIndex !== null &&
      sameLiveInput(this.cachedLiveInput, input)
    ) {
      return { snapshot: this.cachedLiveSnapshot, index: this.cachedLiveIndex };
    }
    const nextLive = buildLiveSnapshot(input, this.nowMs);
    const nextIndex = indexSnapshot(nextLive);
    const hadPreviousLive = this.cachedLiveInput !== null;
    this.cachedLiveInput = input;
    this.cachedLiveSnapshot = nextLive;
    this.cachedLiveIndex = nextIndex;
    // Propagate live Herdr store changes to retained canvas and inspector views on the
    // next foreground tick without calling host notify() during render().
    if (hadPreviousLive) {
      this.applyInvalidation(invalidationTargetsFor({ kind: 'live-data' }));
    }
    return { snapshot: nextLive, index: nextIndex };
  }

  private canRunLiveActions(): boolean {
    return !this.nav.demoMode && this.nav.replayEventId === null;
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

  private syncLaneScroll(prev: NavState, next: NavState, index: SnapshotIndex): void {
    const prevKey = selectionSubjectKey(prev.selection);
    const nextKey = selectionSubjectKey(next.selection);
    const subjectChanged = prevKey !== nextKey;

    // Reset inspector body scroll ONLY when switching to a different subject;
    // expanding moons or sub-lists on the same subject preserves exact scroll offset.
    if (subjectChanged && next.selection.kind !== 'none') {
      this.inspectorScrollHandle?.scroll_to_item(0);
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
    this.nav = next;
    if (next.laneFilter !== prev.laneFilter) {
      this.syncFilterInput(next.laneFilter);
    }
    this.syncLaneScroll(prev, next, index);

    const targets = invalidationTargetsFor({ kind: 'action', prev, next, action });
    this.applyInvalidation(targets, cx);
  }

  private handleKeyDown(event: KeyEvent, cx: Context): void {
    if (!this.focusHandle?.is_focused()) {
      if (event.key === 'escape') {
        this.laneSearchInput?.blur();
        this.focusHandle?.focus();
        cx.stop_propagation();
      }
      return;
    }

    if (event.key === 'escape') {
      const { nextState, shouldCloseOverlay } = resolveEscape(this.nav);
      if (nextState !== this.nav) {
        this.nav = nextState;
        this.applyInvalidation(invalidationTargetsFor({ kind: 'escape' }), cx);
      } else if (shouldCloseOverlay) {
        closeModOverlay(this.modProps.overlay);
      }
      return;
    }

    if (event.key === 'backspace' && this.nav.history.length > 0) {
      this.dispatch({ type: 'back' }, cx);
      return;
    }

    if (event.key === '1') {
      this.dispatch({ type: 'switch-tab', tab: 'universe' }, cx);
    } else if (event.key === '2') {
      this.dispatch({ type: 'switch-tab', tab: 'factories' }, cx);
    } else if (event.key === '3') {
      this.dispatch({ type: 'switch-tab', tab: 'agents' }, cx);
    } else if (event.key === '4') {
      this.dispatch({ type: 'switch-tab', tab: 'events' }, cx);
    } else if (event.key === 'm') {
      this.dispatch({ type: 'toggle-reduced-motion' }, cx);
    } else if (event.key === '[') {
      this.dispatch({ type: 'step-peer', delta: -1 }, cx);
    } else if (event.key === ']') {
      this.dispatch({ type: 'step-peer', delta: 1 }, cx);
    }
  }

  private handleResize(rawW: number, rawH: number, cx: Context): void {
    if (rawW <= 0 || rawH <= 0) return;
    const prevNarrow = this.viewportWidth < NARROW_WINDOW_W;
    const nextNarrow = rawW < NARROW_WINDOW_W;
    const nextW = nextNarrow !== prevNarrow ? Math.round(rawW) : quantizeSize(rawW);
    const nextH = quantizeSize(rawH);
    if (
      nextNarrow !== prevNarrow ||
      nextW !== this.viewportWidth ||
      nextH !== this.viewportHeight
    ) {
      this.viewportWidth = nextW;
      this.viewportHeight = nextH;
      this.applyInvalidation(invalidationTargetsFor({ kind: 'resize' }), cx);
    }
  }

  renderCanvasContent(): NativeElement {
    const t = uiTokens();
    const { snapshot, index } = this.currentData();
    const cam = cameraFields(this.nav.camera);
    const currentFactory = activeFactory(snapshot, index, cam.factoryId);
    const collapsedPhases = collapsedPhasesFor(this.nav, currentFactory);
    const expandedSet: ReadonlySet<string> = new Set(this.nav.expandedLists);
    const inspectorOpen = this.nav.selection.kind !== 'none';
    const { canvasWidth, canvasHeight } = computeCanvasBudget(
      this.viewportWidth,
      this.viewportHeight,
      inspectorOpen,
    );

    const content: NativeElement =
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
            nowMs: this.nowMs,
            handlers: this.universeHandlers,
          })
        : cam.tab === 'factories'
          ? renderFactoryCanvas({
              t,
              factory: currentFactory,
              index,
              selection: this.nav.selection,
              collapsedPhases,
              familyEpicNumber: this.nav.familyEpicNumber,
              nowMs: this.nowMs,
              handlers: this.factoryHandlers,
            })
          : cam.tab === 'agents'
            ? renderAgentsTab(
                t,
                index,
                this.nav.selection,
                this.nowMs,
                this.secondaryHandlers,
                canvasWidth,
                canvasHeight,
              )
            : renderEventsTab(
                t,
                index,
                this.nav.selection,
                this.nav.eventFilter,
                this.nowMs,
                this.secondaryHandlers,
                canvasHeight,
              );

    return v_flex().size_full().min_h(0).child(content);
  }

  renderInspectorContent(): NativeElement {
    if (this.laneSearchInput === null) return div().size(0);
    const t = uiTokens();
    const { snapshot, index } = this.currentData();
    const cam = cameraFields(this.nav.camera);
    const inspectorOpen = this.nav.selection.kind !== 'none';
    const { canvasHeight } = computeCanvasBudget(
      this.viewportWidth,
      this.viewportHeight,
      inspectorOpen,
    );
    const expandedSet: ReadonlySet<string> = new Set(this.nav.expandedLists);
    const isZoomedPlanet =
      cam.scale === 'planet' &&
      this.nav.selection.kind === 'body' &&
      this.nav.selection.bodyId === cam.planetId;

    const panel = renderInspector({
      t,
      snapshot,
      index,
      selection: this.nav.selection,
      isReplay: this.nav.replayEventId !== null,
      isZoomed: isZoomedPlanet,
      nowMs: this.nowMs,
      canvasHeight,
      expandedLists: expandedSet,
      laneFilter: this.nav.laneFilter,
      laneSearchInput: this.laneSearchInput,
      inspectorScrollHandle: this.inspectorScrollHandle,
      laneScrollHandle: this.laneScrollHandle,
      familyEpicNumber: this.nav.familyEpicNumber,
      handlers: this.inspectorHandlers,
    });
    return panel ?? div().size(0);
  }

  override render(): NativeElement {
    const t = uiTokens();
    const { snapshot, index } = this.currentData();
    const cam = cameraFields(this.nav.camera);
    const currentFactory = activeFactory(snapshot, index, cam.factoryId);
    const inspectorOpen = this.nav.selection.kind !== 'none';
    const { narrowWindow } = computeCanvasBudget(
      this.viewportWidth,
      this.viewportHeight,
      inspectorOpen,
    );
    const sky = computeSkyCover(this.viewportWidth, this.viewportHeight);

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
      canGoBack: this.nav.history.length > 0,
      isOverlay: this.modProps.overlay !== null,
      narrowWindow,
      inspectorOpen,
      replayEventId: this.nav.replayEventId,
      reducedMotion: this.nav.reducedMotion,
      nowMs: this.nowMs,
      handlers: this.shellHandlers,
    };

    const canvasZone = this.canvasEntity ?? this.renderCanvasContent();
    const inspectorZone = inspectorOpen
      ? (this.inspectorEntity ?? this.renderInspectorContent())
      : null;

    return workspaceLayout({
      t,
      narrowWindow,
      skyZone: image(ART.sky).absolute().left(sky.left).top(sky.top).w(sky.width).h(sky.height),
      topBarZone: renderTopBar(shellProps),
      railZone: renderLeftRail(shellProps),
      canvasZone,
      inspectorZone,
      bottomBarZone: renderBottomBar(shellProps),
    })
      .id('spaces-plus-root')
      .when(this.focusHandle !== null, (el) =>
        this.focusHandle ? el.track_focus(this.focusHandle) : el,
      )
      .on_key_down((e, cx) => this.handleKeyDown(e, cx))
      .on_size_change((size, cx) => this.handleResize(size.width, size.height, cx));
  }
}

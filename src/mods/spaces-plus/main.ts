import { InputState, ScrollHandle, VirtualListScrollHandle } from 'gpui-base';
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
import {
  assistTerminal,
  closeModOverlay,
  focusTerminal,
  formatCommandErrorNotice,
  openExternalUrl,
  peekTerminal,
  pinTerminal,
} from './io/commands.ts';
import type { FactoryLoaderHost } from './io/factory-loader.ts';
import { FactoryLoader } from './io/factory-loader.ts';
import { fetchBoardPages } from './io/github.ts';
import { isChecking, isWindowVisible, readHerdrInput } from './io/herdr.ts';
import type { ParsedModProps } from './io/props.ts';
import { readModProps } from './io/props.ts';
import { attentionAssistAction, bodyActions, externalUrlAction } from './model/actions.ts';
import { ART } from './model/assets.ts';
import { BURNDOWN_BLUEPRINT } from './model/blueprint.data.ts';
import { buildDemoSnapshot } from './model/demo.ts';
import type { StationExitStepKind } from './model/factory/layout.ts';
import type { FactoryLoadState } from './model/factory/load.ts';
import { buildFactorySnapshot } from './model/factory/snapshot.ts';
import { findLaneAnchorIndex } from './model/factory/station.ts';
import type { FamilySummary } from './model/family.ts';
import { computeFamily } from './model/family.ts';
import { buildFocusPath, focusTargetToNavAction } from './model/focus/path.ts';
import {
  createInitialFocusState,
  reconcileFocus,
  reduceFocus,
  resolveVisibleFocusHint,
} from './model/focus/reduce.ts';
import type {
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
  captureAttentionScrollAnchor,
  collapsedPhasesFor,
  createInitialNavState,
  MAX_ATTENTION_ITEMS,
  resolveEscape,
  selectionSubjectKey,
} from './model/nav/state.ts';
import { activeFactory } from './model/select/selection.ts';
import type { SnapshotIndex } from './model/select/snapshot-index.ts';
import { indexSnapshot } from './model/select/snapshot-index.ts';
import type {
  Body,
  EventFilter,
  Factory,
  FactoryColumn,
  LiveInput,
  ScanMode,
  SpacesPlusSnapshot,
  TopTab,
} from './model/types.ts';
import { renderAgentsTab } from './ui/agents.ts';
import { renderEventsTab } from './ui/events.ts';
import { renderFactoryCanvas } from './ui/factory/index.ts';
import type { FactoryConfigControls } from './ui/factory/layout.ts';
import { renderInspector } from './ui/inspector/index.ts';
import { computeCanvasBudget, computeSkyCover, workspaceLayout } from './ui/layout.ts';
import { renderFocusHintBar } from './ui/parts/focus.ts';
import { renderActionNoticeBar, renderBottomBar } from './ui/shell/bottom-bar.ts';
import { renderLeftRail } from './ui/shell/rail.ts';
import { renderTopBar } from './ui/shell/top-bar.ts';
import { uiTokens } from './ui/theme.ts';
import { renderUniverseCanvas } from './ui/universe/index.ts';

const DOUBLE_CLICK_MS = 350;
const FOCUS_KEY_CONTEXT = 'SpacesPlus';
const ACTION_FOCUS_NEXT = 'spaces-plus:focus-next';
const ACTION_FOCUS_PREV = 'spaces-plus:focus-prev';
const KEYS_BOUND_SESSION_KEY = 'spaces-plus:keys-bound:v1';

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
    if (win?.sessionStorage?.getItem?.(KEYS_BOUND_SESSION_KEY) === '1') {
      moduleKeysBound = true;
      return;
    }
  } catch {
    // sessionStorage may be absent in unit-test stand-ins; fall back to module guard.
  }
  cx.bind_keys([
    { keystroke: 'tab', action: ACTION_FOCUS_NEXT, context: FOCUS_KEY_CONTEXT },
    { keystroke: 'shift-tab', action: ACTION_FOCUS_PREV, context: FOCUS_KEY_CONTEXT },
  ]);
  moduleKeysBound = true;
  try {
    win?.sessionStorage?.setItem?.(KEYS_BOUND_SESSION_KEY, '1');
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

export default class SpacesPlus extends View {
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
  private laneSearchInput: InputState | null = null;
  private boardUrlInput: InputState | null = null;
  private inspectorScrollHandle: ScrollHandle | null = null;
  private factoryScrollHandle: ScrollHandle | null = null;
  private agentsScrollHandle: VirtualListScrollHandle | null = null;
  private laneScrollHandle: VirtualListScrollHandle | null = null;
  private clockTask: Task | null = null;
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
  private cachedLiveSnapshot: SpacesPlusSnapshot | null = null;
  private cachedLiveIndex: SnapshotIndex | null = null;
  private cachedDemoSnapshot: SpacesPlusSnapshot | null = null;
  private cachedDemoIndex: SnapshotIndex | null = null;
  private cachedFamily: {
    factory: Factory;
    familyKey: string;
    summary: FamilySummary;
  } | null = null;
  private lastEntityClick: RepeatClickState | null = null;
  private lastPointerDown: PointerPoint | null = null;
  private suppressNextClick = false;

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
    if (this.focus.visible) {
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

  private readonly universeHandlers = {
    onClickMachine: (machineId: string, clickCount: number, cx: Context) =>
      this.handleEntityClick('machine', machineId, clickCount, cx),
    onZoomMachine: this.guardClick((machineId: string, cx: Context) =>
      this.dispatch({ type: 'zoom-machine', machineId }, cx),
    ),
    onClickSystem: (systemId: string, clickCount: number, cx: Context) =>
      this.handleEntityClick('system', systemId, clickCount, cx),
    onZoomSystem: this.guardClick((systemId: string, cx: Context) =>
      this.dispatch({ type: 'zoom-system', systemId }, cx),
    ),
    onClickPlanet: (bodyId: string, clickCount: number, cx: Context) =>
      this.handleEntityClick('body', bodyId, clickCount, cx),
    onSelectPlanet: this.guardClick((bodyId: string, cx: Context) =>
      this.dispatch({ type: 'select-body', bodyId }, cx),
    ),
    onZoomPlanet: this.guardClick((bodyId: string, cx: Context) =>
      this.dispatch({ type: 'zoom-body', bodyId }, cx),
    ),
    onSelectExchange: this.guardClick((exchangeId: string, cx: Context) =>
      this.dispatch({ type: 'select-exchange', exchangeId }, cx),
    ),
    onSelectWorkstation: this.guardClick((workstationId: string, cx: Context) =>
      this.dispatch({ type: 'select-workstation', workstationId }, cx),
    ),
    onJumpToIssue: this.guardClick((factoryId: string, cardKey: string, cx: Context) =>
      this.dispatch({ type: 'jump-to-card', factoryId, cardKey }, cx),
    ),
    onToggleExpandedList: this.guardClick((key: string, cx: Context) =>
      this.dispatch({ type: 'toggle-expanded-list', key }, cx),
    ),
  };

  private readonly factoryHandlers = {
    onSelectStation: (factoryId: string, stationId: string, cx: Context) =>
      this.dispatch({ type: 'select-station', factoryId, stationId }, cx),
    onSelectUnclassified: (factoryId: string, cx: Context) =>
      this.dispatch({ type: 'select-unclassified', factoryId }, cx),
    onSelectIssue: (
      factoryId: string,
      cardId: string,
      fromStationId: string | null,
      cx: Context,
      sourceScrollIndex?: number | null,
    ) =>
      this.dispatch(
        {
          type: 'select-card',
          factoryId,
          cardId,
          fromStationId,
          ...(sourceScrollIndex !== undefined ? { sourceScrollIndex } : {}),
        },
        cx,
      ),
    onTogglePhase: (phaseId: string, cx: Context) => {
      const { snapshot, index } = this.currentData();
      const fac = activeFactory(snapshot, index, cameraFields(this.nav.camera).factoryId);
      if (fac === null) return;
      this.dispatch({ type: 'toggle-phase', factoryId: fac.id, phaseId }, cx);
    },
    onFocusPhase: (phaseId: string, cx: Context) => {
      const { snapshot, index } = this.currentData();
      const fac = activeFactory(snapshot, index, cameraFields(this.nav.camera).factoryId);
      if (fac === null) return;
      this.dispatch({ type: 'focus-phase', factoryId: fac.id, phaseId }, cx);
    },
    onSelectBranch: (branch: FactoryColumn, cx: Context) =>
      this.dispatch({ type: 'select-factory-branch', branch }, cx),
    onClearFamily: (cx: Context) => this.dispatch({ type: 'clear-family' }, cx),
    onRefreshBoard: (cx: Context) => this.factoryLoader.startRefresh(loaderHost(cx)),
    onOpenBoardConfig: (cx: Context) => {
      this.factoryLoader.openConfig();
      cx.notify();
    },
    onSelectConfigMachine: (machine: string | null, cx: Context) => {
      if (this.factoryLoader.setMachineDraft(machine)) {
        cx.notify();
      }
    },
    onSaveBoardConfig: (cx: Context) => this.saveBoardConfiguration(cx),
    onCancelBoardConfig: (cx: Context) => {
      if (!this.factoryLoader.cancelConfig()) return;
      this.boardUrlInput?.blur();
      this.focusHandle?.focus();
      cx.notify();
    },
  };

  private readonly shellHandlers = {
    onSelectTab: (tab: TopTab, cx: Context) =>
      this.activateFocusTarget({ kind: 'tab', tab }, 'pointer', cx, {
        stopId: 'shell:tabs',
        memberId: `nav-${tab}`,
      }),
    onSelectScan: (scan: ScanMode, cx: Context) =>
      this.activateFocusTarget({ kind: 'scan', scan }, 'pointer', cx, {
        stopId: 'shell:scans',
        memberId: `scan-${scan}`,
      }),
    onBack: (cx: Context) =>
      this.activateFocusTarget({ kind: 'back' }, 'pointer', cx, {
        stopId: 'shell:back-crumbs',
        memberId: 'top-back',
      }),
    onCrumbUniverse: (cx: Context) =>
      this.activateFocusTarget({ kind: 'crumb-all' }, 'pointer', cx, {
        stopId: 'shell:back-crumbs',
        memberId: 'crumb-universe',
      }),
    onCrumbMachine: (machineId: string, cx: Context) =>
      this.activateFocusTarget({ kind: 'crumb-machine', machineId }, 'pointer', cx, {
        stopId: 'shell:back-crumbs',
        memberId: 'crumb-machine',
      }),
    onCrumbSystem: (systemId: string, cx: Context) =>
      this.activateFocusTarget({ kind: 'crumb-system', systemId }, 'pointer', cx, {
        stopId: 'shell:back-crumbs',
        memberId: 'crumb-system',
      }),
    onOpenNeedsYou: (cx: Context) =>
      this.activateFocusTarget({ kind: 'needs-you' }, 'pointer', cx, {
        stopId: 'shell:needs-you',
        memberId: 'top-needs-you',
      }),
    onOpenFactoryDecisions: (cx: Context) =>
      this.activateFocusTarget({ kind: 'decisions' }, 'pointer', cx, {
        stopId: 'shell:decisions',
        memberId: 'top-factory-decisions',
      }),
    onToggleDemo: (cx: Context) =>
      this.activateFocusTarget({ kind: 'toggle-demo' }, 'pointer', cx, {
        stopId: 'shell:mode',
        memberId: 'top-demo-toggle',
      }),
    onCloseOverlay: (cx: Context) =>
      this.activateFocusTarget({ kind: 'close-overlay' }, 'pointer', cx, {
        stopId: 'shell:close-overlay',
        memberId: 'top-close-overlay',
      }),
    onPeerPrev: (cx: Context) =>
      this.activateFocusTarget({ kind: 'peer-step', delta: -1 }, 'pointer', cx, {
        stopId: 'shell:rail-actions',
        memberId: 'rail-peer-prev',
      }),
    onPeerNext: (cx: Context) =>
      this.activateFocusTarget({ kind: 'peer-step', delta: 1 }, 'pointer', cx, {
        stopId: 'shell:rail-actions',
        memberId: 'rail-peer-next',
      }),
    onSelectFactory: (factoryId: string, cx: Context) =>
      this.activateFocusTarget({ kind: 'select-factory', factoryId }, 'pointer', cx, {
        stopId: 'shell:rail-actions',
        memberId: `rail-fac-${factoryId}`,
      }),
    onSelectReplayEvent: (eventId: string, cx: Context) =>
      this.activateFocusTarget({ kind: 'replay-event', eventId }, 'pointer', cx, {
        stopId: 'shell:footer-events',
        memberId: `tl-pip-${eventId}`,
      }),
    onReturnToLive: (cx: Context) =>
      this.activateFocusTarget({ kind: 'return-to-live' }, 'pointer', cx, {
        stopId: 'shell:return-to-live',
        memberId: 'return-to-live',
      }),
    onToggleReducedMotion: (cx: Context) =>
      this.activateFocusTarget({ kind: 'motion' }, 'pointer', cx, {
        stopId: 'shell:motion',
        memberId: 'toggle-reduced-motion',
      }),
  };

  private readonly inspectorHandlers = {
    onCloseInspector: this.guardClick((cx: Context) =>
      this.dispatch({ type: 'close-inspector' }, cx),
    ),
    onZoomMachine: this.universeHandlers.onZoomMachine,
    onZoomSystem: this.universeHandlers.onZoomSystem,
    onZoomPlanet: this.guardClick((bodyId: string, cx: Context) => {
      if (this.nav.selection.kind === 'attention') {
        const { snapshot } = this.currentData();
        const addresses = snapshot.attentionQueue.map((item) => item.address);
        const clickedAddress =
          snapshot.attentionQueue.find((item) => item.bodyId === bodyId)?.address ?? null;
        const expanded = this.nav.expandedLists.includes('attention');
        const visibleCount = expanded
          ? addresses.length
          : Math.min(addresses.length, MAX_ATTENTION_ITEMS);
        const handle = this.inspectorScrollHandle;
        const scroll =
          handle !== null
            ? {
                offsetY: handle.offset().y,
                contentHeight: handle.content_size().height,
                viewportHeight: handle.viewport_size().height,
              }
            : null;
        const attentionScrollAnchor = captureAttentionScrollAnchor(
          addresses,
          clickedAddress,
          scroll,
          visibleCount,
          expanded,
        );
        this.dispatch({ type: 'zoom-body', bodyId, attentionScrollAnchor }, cx);
        return;
      }
      this.dispatch({ type: 'zoom-body', bodyId }, cx);
    }),
    onSelectPlanet: this.universeHandlers.onSelectPlanet,
    onSelectExchange: this.universeHandlers.onSelectExchange,
    onSelectWorkstation: this.universeHandlers.onSelectWorkstation,
    onSelectIssue: this.guardClick(
      (
        factoryId: string,
        cardId: string,
        fromStationId: string | null,
        cx: Context,
        sourceScrollIndex?: number | null,
      ) =>
        this.factoryHandlers.onSelectIssue(factoryId, cardId, fromStationId, cx, sourceScrollIndex),
    ),
    onFollowStationExit: this.guardClick((factoryId: string, stationId: string, cx: Context) =>
      this.dispatch({ type: 'follow-station-exit', factoryId, stationId }, cx),
    ),
    onStepStationExits: (
      direction: -1 | 1,
      step: StationExitStepKind,
      visibleCount: number,
      totalExits: number,
      cx: Context,
    ) => {
      this.dispatch({ type: 'step-station-exits', direction, step, visibleCount, totalExits }, cx);
    },
    onBackToStation: this.guardClick(
      (factoryId: string, stationId: string, anchorCardId: string, cx: Context) =>
        this.dispatch({ type: 'back-to-station', factoryId, stationId, anchorCardId }, cx),
    ),
    onJumpToIssue: this.universeHandlers.onJumpToIssue,
    onShowFamily: this.guardClick((familyKey: string, cx: Context) =>
      this.dispatch({ type: 'toggle-family', familyKey }, cx),
    ),
    onPeekAgent: this.guardClick((body: Body, cx: Context) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).peek.available) return;
      this.recordCommandResult('Peek', peekTerminal(body, this.modProps.overlay), cx);
    }),
    onAssistAgent: this.guardClick((body: Body, cx: Context) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).assist.available) return;
      this.recordCommandResult(
        'Assist',
        assistTerminal(body, this.modProps.overlay, this.measuredViewport),
        cx,
      );
    }),
    onFocusAgent: this.guardClick((body: Body, cx: Context) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).focus.available) return;
      this.recordCommandResult('Focus', focusTerminal(body, this.modProps.overlay), cx);
    }),
    onTogglePinAgent: this.guardClick((body: Body, cx: Context) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).pin.availability.available) {
        return;
      }
      const result = pinTerminal(body);
      if (result.error !== null) {
        this.recordCommandResult('Pin', result, cx);
      } else {
        this.actionNotice = null;
        cx.notify();
      }
    }),
    onOpenExternalUrl: this.guardClick((url: string, cx: Context) => {
      if (!externalUrlAction(url, this.currentMode(), this.isReplaying()).available) return;
      this.recordCommandResult('Open link', openExternalUrl(url, cx), cx);
    }),
    onToggleExpandedList: this.guardClick((key: string, cx: Context) =>
      this.dispatch({ type: 'toggle-expanded-list', key }, cx),
    ),
  };

  private readonly secondaryHandlers = {
    onClickAgentRow: (bodyId: string, cx: Context) => {
      const path = this.buildCurrentFocusPath();
      this.focus = reduceFocus(
        this.focus,
        { type: 'pointer-adopt', stopId: 'canvas:agents-roster', memberId: bodyId },
        path,
      ).state;
      this.handleEntityClick('body', bodyId, 1, cx);
    },
    onSelectEvent: (eventId: string, cx: Context) =>
      this.dispatch({ type: 'select-event', eventId }, cx),
    onFilterEventKind: (kind: EventFilter, cx: Context) =>
      this.dispatch({ type: 'filter-event-kind', kind }, cx),
  };

  override init(_props: unknown, cx: AsyncContext): void {
    this.modProps = readModProps();
    this.nav = createInitialNavState(this.modProps);
    this.focus = createInitialFocusState({
      isOverlay: this.modProps.overlay !== null,
      initialTab: cameraFields(this.nav.camera).tab,
    });
    this.focusHandle = cx.focus_handle();
    this.modalFocusHandle = cx.focus_handle();
    if (!isChecking()) {
      ensureScopedKeyBindings(cx);
      if (this.modProps.overlay !== null) {
        this.focusHandle.focus();
      }
    }

    this.inspectorScrollHandle = ScrollHandle.new();
    this.factoryScrollHandle = ScrollHandle.new();
    this.agentsScrollHandle = VirtualListScrollHandle.new();
    this.laneScrollHandle = VirtualListScrollHandle.new();

    this.laneSearchInput = InputState.new({ placeholder: 'Filter cards by #, title, or wait...' });
    this.laneSearchInput.on('focus', () => {
      this.focusedInput = 'lane-search';
    });
    this.laneSearchInput.on('blur', () => {
      if (this.focusedInput === 'lane-search') this.focusedInput = null;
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
    });
    this.boardUrlInput.on('blur', () => {
      if (this.focusedInput === 'board-url') this.focusedInput = null;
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

      this.clockTask = cx.timer.every(15_000, (tickCx) => {
        this.nowMs = Date.now();
        if (!isWindowVisible()) return;
        if (!this.factoryLoader.maybeAutoRefresh(loaderHost(tickCx), this.nowMs)) {
          tickCx.notify();
        }
      });
    }
  }

  override close(_cx: AsyncContext): void {
    if (this.clockTask !== null) {
      this.clockTask.cancel();
      this.clockTask = null;
    }
    this.factoryLoader.close();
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
    const nextLive: SpacesPlusSnapshot =
      liveFactory !== null ? { ...baseLive, factories: [liveFactory] } : baseLive;
    const nextIndex = indexSnapshot(nextLive);
    this.cachedLiveInput = input;
    this.cachedLiveFactory = liveFactory;
    this.cachedLiveSnapshot = nextLive;
    this.cachedLiveIndex = nextIndex;
    return { snapshot: nextLive, index: nextIndex };
  }

  private currentMode(): SpacesPlusSnapshot['mode'] {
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
    snapshot: SpacesPlusSnapshot,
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

  private handleTabAction(direction: 'next' | 'prev', cx: Context): void {
    if (!this.ownsKeyboardFocus()) return;
    this.suppressNextClick = false;
    if (this.focusedInput !== null) {
      this.laneSearchInput?.blur();
      this.boardUrlInput?.blur();
      this.focusedInput = null;
      this.activeFocusHandle()?.focus();
    }
    const path = this.buildCurrentFocusPath();
    const action =
      this.focus.activeStopId === null
        ? ({ type: 'enter-keyboard', defaultTab: cameraFields(this.nav.camera).tab } as const)
        : ({ type: direction === 'next' ? 'tab-next' : 'tab-prev' } as const);
    const { state, effect } = reduceFocus(this.focus, action, path);
    this.focus = state;
    this.applyFocusEffect(effect, cx);
    cx.stop_propagation();
    cx.notify();
  }

  private handleKeyDown(event: KeyEvent, cx: Context): void {
    this.suppressNextClick = false;
    if (this.isTextFieldFocused()) {
      if (event.key === 'escape') {
        this.laneSearchInput?.blur();
        this.boardUrlInput?.blur();
        this.focusedInput = null;
        this.activeFocusHandle()?.focus();
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }

    const path = this.buildCurrentFocusPath();

    if (event.key === 'escape') {
      if (resolveVisibleFocusHint(this.focus, path) !== null) {
        this.focus = reduceFocus(this.focus, { type: 'escape-hint' }, path).state;
        cx.stop_propagation();
        cx.notify();
        return;
      }
      if (this.factoryLoader.snapshot().editingConfig && this.factoryLoader.cancelConfig()) {
        this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
        cx.stop_propagation();
        cx.notify();
        return;
      }
      const { nextState, shouldCloseOverlay } = resolveEscape(this.nav);
      if (nextState !== this.nav) {
        this.nav = nextState;
        this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
        cx.stop_propagation();
        cx.notify();
      } else if (shouldCloseOverlay) {
        cx.stop_propagation();
        closeModOverlay(this.modProps.overlay);
      }
      return;
    }

    // Arrow / Home / End / Page navigation (repeats allowed)
    const arrowDir =
      event.key === 'up' || event.key === 'arrowup'
        ? 'up'
        : event.key === 'down' || event.key === 'arrowdown'
          ? 'down'
          : event.key === 'left' || event.key === 'arrowleft'
            ? 'left'
            : event.key === 'right' || event.key === 'arrowright'
              ? 'right'
              : null;
    if (arrowDir !== null) {
      let state = this.focus;
      if (state.activeStopId === null) {
        state = reduceFocus(
          state,
          { type: 'enter-keyboard', defaultTab: cameraFields(this.nav.camera).tab },
          path,
        ).state;
      }
      const res = reduceFocus(state, { type: 'arrow', direction: arrowDir }, path);
      this.focus = res.state;
      this.applyFocusEffect(res.effect, cx);
      cx.stop_propagation();
      cx.notify();
      return;
    }

    if (event.key === 'home' || event.key === 'end') {
      let state = this.focus;
      if (state.activeStopId === null) {
        state = reduceFocus(
          state,
          { type: 'enter-keyboard', defaultTab: cameraFields(this.nav.camera).tab },
          path,
        ).state;
      }
      const res = reduceFocus(state, { type: event.key }, path);
      this.focus = res.state;
      this.applyFocusEffect(res.effect, cx);
      cx.stop_propagation();
      cx.notify();
      return;
    }

    if (event.key === 'pageup' || event.key === 'pagedown') {
      let state = this.focus;
      if (state.activeStopId === null) {
        state = reduceFocus(
          state,
          { type: 'enter-keyboard', defaultTab: cameraFields(this.nav.camera).tab },
          path,
        ).state;
      }
      const res = reduceFocus(
        state,
        { type: 'page', direction: event.key === 'pageup' ? 'up' : 'down' },
        path,
      );
      this.focus = res.state;
      this.applyFocusEffect(res.effect, cx);
      cx.stop_propagation();
      cx.notify();
      return;
    }

    if (event.key === 'enter' || event.key === 'space' || event.key === ' ') {
      if (event.is_held === true) {
        cx.stop_propagation();
        return;
      }
      const prevFocus = this.focus;
      const res = reduceFocus(prevFocus, { type: 'activate', isHeld: false }, path);
      this.focus = res.state;
      if (res.effect.kind !== 'none') {
        this.applyFocusEffect(res.effect, cx);
        cx.stop_propagation();
      } else if (res.state !== prevFocus) {
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }

    if (event.key === 'backspace' && canNavigateBack(this.nav)) {
      this.dispatch({ type: 'back' }, cx);
      this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
      cx.stop_propagation();
      return;
    }

    if (event.key === '1') {
      this.activateFocusTarget({ kind: 'tab', tab: 'universe' }, 'keyboard', cx);
      cx.stop_propagation();
    } else if (event.key === '2') {
      this.activateFocusTarget({ kind: 'tab', tab: 'factories' }, 'keyboard', cx);
      cx.stop_propagation();
    } else if (event.key === '3') {
      this.activateFocusTarget({ kind: 'tab', tab: 'agents' }, 'keyboard', cx);
      cx.stop_propagation();
    } else if (event.key === '4') {
      this.activateFocusTarget({ kind: 'tab', tab: 'events' }, 'keyboard', cx);
      cx.stop_propagation();
    } else if (event.key === 'm') {
      this.activateFocusTarget({ kind: 'motion' }, 'keyboard', cx);
      cx.stop_propagation();
    } else if (event.key === '[') {
      this.activateFocusTarget({ kind: 'peer-step', delta: -1 }, 'keyboard', cx);
      cx.stop_propagation();
    } else if (event.key === ']') {
      this.activateFocusTarget({ kind: 'peer-step', delta: 1 }, 'keyboard', cx);
      cx.stop_propagation();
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
      handlers: this.shellHandlers,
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
            handlers: this.universeHandlers,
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
              handlers: this.factoryHandlers,
            })
          : cam.tab === 'agents'
            ? renderAgentsTab({
                t,
                index,
                selection: this.nav.selection,
                focusedBodyId: focusedAgentId,
                scrollHandle: this.agentsScrollHandle,
                nowMs: this.nowMs,
                handlers: this.secondaryHandlers,
                canvasWidth,
                canvasHeight,
              })
            : renderEventsTab({
                t,
                index,
                selection: this.nav.selection,
                filterKind: this.nav.eventFilter,
                presentation: eventsPresentation,
                nowMs: this.nowMs,
                handlers: this.secondaryHandlers,
                canvasWidth,
                canvasHeight,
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
            handlers: this.inspectorHandlers,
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
      .id('spaces-plus-root')
      .key_context(FOCUS_KEY_CONTEXT)
      .tab_index(0)
      .when(this.focusHandle !== null, (el) =>
        this.focusHandle ? el.track_focus(this.focusHandle) : el,
      )
      .on_action(ACTION_FOCUS_NEXT, (_e, cx) => this.handleTabAction('next', cx))
      .on_action(ACTION_FOCUS_PREV, (_e, cx) => this.handleTabAction('prev', cx))
      .on_mouse_down('left', (e, cx) => this.handleRootMouseDown(e, cx))
      .on_key_down((e, cx) => this.handleKeyDown(e, cx))
      .on_size_change((size, cx) => this.handleResize(size.width, size.height, cx));
  }
}

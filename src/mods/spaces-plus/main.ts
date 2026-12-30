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
import type { BoardConfig } from './io/cache.ts';
import {
  formatCacheNotice,
  loadBoardConfig,
  loadCachedFactory,
  saveBoardConfig,
  saveCachedFactory,
} from './io/cache.ts';
import {
  assistTerminal,
  closeModOverlay,
  focusTerminal,
  openExternalUrl,
  peekTerminal,
  pinTerminal,
} from './io/commands.ts';
import { fetchBoardPages } from './io/github.ts';
import { isChecking, isWindowVisible, readHerdrInput } from './io/herdr.ts';
import type { ParsedModProps } from './io/props.ts';
import { readModProps } from './io/props.ts';
import { ART } from './model/assets.ts';
import { BURNDOWN_BLUEPRINT } from './model/blueprint.data.ts';
import { parseBoardUrl } from './model/board-url.ts';
import { buildDemoSnapshot } from './model/demo.ts';
import type { FactoryLoadState } from './model/factory.ts';
import {
  activeLoadedFactory,
  beginFactoryLoad,
  buildFactorySnapshot,
  canStartManualFactoryRefresh,
  completeFactoryLoad,
  failFactoryLoad,
  findLaneAnchorIndex,
  shouldAutoRefreshFactory,
} from './model/factory.ts';
import { quantizeViewport } from './model/geometry.ts';
import { buildLiveSnapshot } from './model/live.ts';
import {
  attentionAssistAction,
  bodyActions,
  eventsModePresentation,
  externalUrlAction,
  shellModePresentation,
} from './model/mode.ts';
import type {
  NavAction,
  NavState,
  PointerPoint,
  RepeatClickKind,
  RepeatClickState,
} from './model/nav.ts';
import {
  cameraFields,
  collapsedPhasesFor,
  createInitialNavState,
  matchSamePositionDoubleClick,
  navigate,
  resolveEscape,
  resolveRepeatClick,
  SAME_POSITION_CLICK_RADIUS_PX,
  selectionSubjectKey,
} from './model/nav.ts';
import type { SnapshotIndex } from './model/select.ts';
import { activeFactory, indexSnapshot, sameLiveInput } from './model/select.ts';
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
import { renderBottomBar, renderLeftRail, renderTopBar } from './ui/shell.ts';
import { uiTokens } from './ui/theme.ts';
import { renderUniverseCanvas } from './ui/universe/index.ts';

const DOUBLE_CLICK_MS = 350;

export default class SpacesPlus extends View {
  private modProps: ParsedModProps = {
    demo: false,
    overlay: null,
    initialTab: null,
    initialScale: null,
  };
  private nav: NavState = createInitialNavState(this.modProps);
  private focusHandle: FocusHandle | null = null;
  private boardSaveFocusHandle: FocusHandle | null = null;
  private boardCancelFocusHandle: FocusHandle | null = null;
  private laneSearchInput: InputState | null = null;
  private boardUrlInput: InputState | null = null;
  private inspectorScrollHandle: ScrollHandle | null = null;
  private laneScrollHandle: VirtualListScrollHandle | null = null;
  private clockTask: Task | null = null;
  private factoryInitTask: Task | null = null;
  private factoryRefreshTask: Task | null = null;
  private factoryConfigSaveTask: Task | null = null;
  private syncingFilterInput = false;
  private syncingBoardUrlInput = false;
  private boardConfig: BoardConfig | null = null;
  private liveFactoryState: FactoryLoadState = { kind: 'never-loaded' };
  private factoryCacheNotice: string | null = null;
  private editingBoardConfig = false;
  private boardUrlDraft = '';
  private boardMachineDraft: string | null = null;
  private factoryRefreshInFlight = false;
  private lastFactoryAttemptAtMs: number | null = null;
  private factoryRefreshGeneration = 0;
  private factoryConfigSaveGeneration = 0;
  private viewportWidth = 1600;
  private viewportHeight = 960;
  private nowMs = Date.now();
  private cachedLiveInput: LiveInput | null = null;
  private cachedLiveFactory: Factory | null = null;
  private cachedLiveSnapshot: SpacesPlusSnapshot | null = null;
  private cachedLiveIndex: SnapshotIndex | null = null;
  private cachedDemoSnapshot: SpacesPlusSnapshot | null = null;
  private cachedDemoIndex: SnapshotIndex | null = null;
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
    onRefreshBoard: (cx: Context) => this.startFactoryRefresh(cx),
    onOpenBoardConfig: (cx: Context) => {
      this.editingBoardConfig = true;
      this.boardUrlDraft = this.boardConfig?.url ?? this.boardUrlDraft;
      this.boardMachineDraft = this.boardConfig?.machine ?? null;
      this.syncBoardUrlInput(this.boardUrlDraft);
      cx.notify();
    },
    onSelectConfigMachine: (machine: string | null, cx: Context) => {
      if (this.boardMachineDraft === machine) return;
      this.boardMachineDraft = machine;
      cx.notify();
    },
    onSaveBoardConfig: (cx: Context) => this.saveBoardConfiguration(cx),
    onCancelBoardConfig: (cx: Context) => {
      if (this.boardConfig === null) return;
      this.editingBoardConfig = false;
      this.boardUrlDraft = this.boardConfig.url;
      this.boardMachineDraft = this.boardConfig.machine;
      this.syncBoardUrlInput(this.boardConfig.url);
      this.boardUrlInput?.blur();
      this.focusHandle?.focus();
      cx.notify();
    },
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
    onCloseInspector: this.guardClick((cx: Context) =>
      this.dispatch({ type: 'close-inspector' }, cx),
    ),
    onZoomMachine: this.universeHandlers.onZoomMachine,
    onZoomSystem: this.universeHandlers.onZoomSystem,
    onZoomPlanet: this.universeHandlers.onZoomPlanet,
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
    onBackToStation: this.guardClick(
      (factoryId: string, stationId: string, anchorCardId: string, cx: Context) =>
        this.dispatch({ type: 'back-to-station', factoryId, stationId, anchorCardId }, cx),
    ),
    onJumpToIssue: this.universeHandlers.onJumpToIssue,
    onShowFamily: this.guardClick((familyKey: string, cx: Context) =>
      this.dispatch({ type: 'toggle-family', familyKey }, cx),
    ),
    onPeekAgent: this.guardClick((body: Body, _cx: Context) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).peek.available) return;
      peekTerminal(body, this.modProps.overlay);
    }),
    onAssistAgent: this.guardClick((body: Body, _cx: Context) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).assist.available) return;
      assistTerminal(body, this.modProps.overlay);
    }),
    onFocusAgent: this.guardClick((body: Body, _cx: Context) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).focus.available) return;
      focusTerminal(body, this.modProps.overlay);
    }),
    onTogglePinAgent: this.guardClick((body: Body, cx: Context) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).pin.availability.available) {
        return;
      }
      const result = pinTerminal(body);
      if (result.error === null) cx.notify();
    }),
    onOpenExternalUrl: this.guardClick((url: string, cx: Context) => {
      if (!externalUrlAction(url, this.currentMode(), this.isReplaying()).available) return;
      openExternalUrl(url, cx);
    }),
    onToggleExpandedList: this.guardClick((key: string, cx: Context) =>
      this.dispatch({ type: 'toggle-expanded-list', key }, cx),
    ),
  };

  private readonly secondaryHandlers = {
    onClickAgentRow: (bodyId: string, cx: Context) => {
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
    this.focusHandle = cx.focus_handle();
    this.boardSaveFocusHandle = cx.focus_handle();
    this.boardCancelFocusHandle = cx.focus_handle();
    if (!isChecking() && this.modProps.overlay !== null) {
      this.focusHandle.focus();
    }

    this.inspectorScrollHandle = ScrollHandle.new();
    this.laneScrollHandle = VirtualListScrollHandle.new();

    this.laneSearchInput = InputState.new({ placeholder: 'Filter cards by #, title, or wait...' });
    this.laneSearchInput.on('change', (_e, innerCx) => {
      if (this.syncingFilterInput) return;
      const value = this.laneSearchInput?.value() ?? '';
      this.dispatch({ type: 'set-lane-filter', value }, innerCx);
    });

    this.boardUrlInput = InputState.new({
      placeholder: 'https://github.com/orgs/<login>/projects/<n>',
    });
    this.boardUrlInput.on('change', (_e, innerCx) => {
      if (this.syncingBoardUrlInput) return;
      const value = this.boardUrlInput?.value() ?? '';
      if (value !== this.boardUrlDraft) {
        this.boardUrlDraft = value;
        innerCx.notify();
      }
    });
    this.boardUrlInput.on('submit', (_e, innerCx) => {
      this.saveBoardConfiguration(innerCx);
    });
    this.boardUrlInput.on('blur', (_e, innerCx) => {
      innerCx.notify();
    });

    if (!isChecking()) {
      this.factoryInitTask = cx.spawn(async (asyncCx) => {
        const config = await loadBoardConfig();
        if (config === null) return;
        this.boardConfig = config;
        this.boardUrlDraft = config.url;
        this.boardMachineDraft = config.machine;
        this.syncBoardUrlInput(config.url);

        const cached = await loadCachedFactory(config.url);
        if (cached !== null) {
          this.liveFactoryState = completeFactoryLoad(cached.factory, cached.fetchedAtMs);
          asyncCx.notify();
        }
        if (!this.nav.demoMode) {
          this.startFactoryRefresh(asyncCx);
        }
      });

      this.clockTask = cx.timer.every(15_000, (tickCx) => {
        if (!isWindowVisible()) return;
        this.nowMs = Date.now();
        if (
          shouldAutoRefreshFactory({
            hasConfig: this.boardConfig !== null,
            demoMode: this.nav.demoMode,
            isChecking: isChecking(),
            isVisible: isWindowVisible(),
            inFlight: this.factoryRefreshInFlight,
            lastAttemptAtMs: this.lastFactoryAttemptAtMs,
            nowMs: this.nowMs,
          })
        ) {
          this.startFactoryRefresh(tickCx);
        } else {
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
    if (this.factoryInitTask !== null) {
      this.factoryInitTask.cancel();
      this.factoryInitTask = null;
    }
    if (this.factoryRefreshTask !== null) {
      this.factoryRefreshTask.cancel();
      this.factoryRefreshTask = null;
    }
    if (this.factoryConfigSaveTask !== null) {
      this.factoryConfigSaveTask.cancel();
      this.factoryConfigSaveTask = null;
    }
    this.boardSaveFocusHandle?.release();
    this.boardSaveFocusHandle = null;
    this.boardCancelFocusHandle?.release();
    this.boardCancelFocusHandle = null;
    this.inspectorScrollHandle?.release();
    this.inspectorScrollHandle = null;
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

  private startFactoryRefresh(cx: Context): void {
    const config = this.boardConfig;
    if (
      config === null ||
      !canStartManualFactoryRefresh({
        hasConfig: true,
        demoMode: this.nav.demoMode,
        isChecking: isChecking(),
        inFlight: this.factoryRefreshInFlight,
      })
    ) {
      return;
    }

    const target = parseBoardUrl(config.url);
    if (target === null) {
      this.liveFactoryState = failFactoryLoad(
        this.liveFactoryState,
        'Saved board URL is not a valid GitHub org or user project URL.',
      );
      cx.notify();
      return;
    }

    this.factoryRefreshInFlight = true;
    this.lastFactoryAttemptAtMs = Date.now();
    this.liveFactoryState = beginFactoryLoad(this.liveFactoryState);
    const generation = ++this.factoryRefreshGeneration;
    cx.notify();

    this.factoryRefreshTask = cx.spawn(async (asyncCx) => {
      try {
        const pages = await fetchBoardPages(target, { machine: config.machine });
        if (generation !== this.factoryRefreshGeneration) return;
        const fetchedAtMs = Date.now();
        const factory = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, fetchedAtMs);
        this.liveFactoryState = completeFactoryLoad(factory, fetchedAtMs);
        this.nowMs = fetchedAtMs;
        const saveResult = await saveCachedFactory({
          url: target.url,
          machine: config.machine,
          fetchedAtMs,
          factory,
        });
        if (generation === this.factoryRefreshGeneration) {
          this.factoryCacheNotice = formatCacheNotice(saveResult);
        }
      } catch (error) {
        if (generation !== this.factoryRefreshGeneration) return;
        const message = error instanceof Error ? error.message : String(error);
        this.liveFactoryState = failFactoryLoad(this.liveFactoryState, message);
      } finally {
        if (generation === this.factoryRefreshGeneration) {
          this.factoryRefreshInFlight = false;
          this.factoryRefreshTask = null;
          asyncCx.notify();
        }
      }
    });
  }

  private saveBoardConfiguration(cx: Context): void {
    const parsed = parseBoardUrl(this.boardUrlDraft);
    if (parsed === null || isChecking()) return;

    const nextConfig: BoardConfig = {
      url: parsed.url,
      machine: this.boardMachineDraft,
    };
    const urlChanged = this.boardConfig?.url !== nextConfig.url;
    const machineChanged = this.boardConfig?.machine !== nextConfig.machine;

    this.boardConfig = nextConfig;
    this.boardUrlDraft = nextConfig.url;
    this.syncBoardUrlInput(nextConfig.url);
    this.editingBoardConfig = false;
    this.boardUrlInput?.blur();
    this.focusHandle?.focus();

    if (this.factoryConfigSaveTask !== null) {
      this.factoryConfigSaveTask.cancel();
      this.factoryConfigSaveTask = null;
    }
    if (urlChanged || machineChanged) {
      if (this.factoryRefreshTask !== null) {
        this.factoryRefreshTask.cancel();
        this.factoryRefreshTask = null;
      }
      this.factoryRefreshInFlight = false;
      this.factoryRefreshGeneration += 1;
    }
    if (urlChanged) {
      this.liveFactoryState = { kind: 'never-loaded' };
      this.factoryCacheNotice = null;
    }
    const saveGen = ++this.factoryConfigSaveGeneration;
    cx.notify();

    this.factoryConfigSaveTask = cx.spawn(async (asyncCx) => {
      try {
        try {
          await saveBoardConfig(nextConfig);
        } catch {
          // Proceed with loading even if persistence fails.
        }
        if (saveGen !== this.factoryConfigSaveGeneration) return;
        if (urlChanged) {
          const cached = await loadCachedFactory(nextConfig.url);
          if (saveGen !== this.factoryConfigSaveGeneration) return;
          if (cached !== null && this.boardConfig?.url === nextConfig.url) {
            this.liveFactoryState = completeFactoryLoad(cached.factory, cached.fetchedAtMs);
            asyncCx.notify();
          }
        }
        this.startFactoryRefresh(asyncCx);
      } finally {
        if (saveGen === this.factoryConfigSaveGeneration) {
          this.factoryConfigSaveTask = null;
        }
      }
    });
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
    const liveFactory = activeLoadedFactory(this.liveFactoryState);
    if (
      this.cachedLiveInput !== null &&
      this.cachedLiveSnapshot !== null &&
      this.cachedLiveIndex !== null &&
      this.cachedLiveFactory === liveFactory &&
      sameLiveInput(this.cachedLiveInput, input)
    ) {
      return { snapshot: this.cachedLiveSnapshot, index: this.cachedLiveIndex };
    }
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

  private syncLaneScroll(prev: NavState, next: NavState, index: SnapshotIndex): void {
    const prevKey = selectionSubjectKey(prev.selection);
    const nextKey = selectionSubjectKey(next.selection);
    const subjectChanged = prevKey !== nextKey;

    // Reset inspector body scroll when switching to a different subject, or restore
    // the clicked item's index when returning via Back from a followed blocker or parent.
    if (subjectChanged && next.selection.kind !== 'none') {
      this.inspectorScrollHandle?.scroll_to_item(next.inspectorScrollIndex ?? 0);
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
    this.syncLaneScroll(prev, next, index);
    if (
      action.type === 'toggle-demo' &&
      !next.demoMode &&
      shouldAutoRefreshFactory({
        hasConfig: this.boardConfig !== null,
        demoMode: next.demoMode,
        isChecking: isChecking(),
        isVisible: isWindowVisible(),
        inFlight: this.factoryRefreshInFlight,
        lastAttemptAtMs: this.lastFactoryAttemptAtMs,
        nowMs: Date.now(),
      })
    ) {
      this.startFactoryRefresh(cx);
      return;
    }
    cx.notify();
  }

  private handleKeyDown(event: KeyEvent, cx: Context): void {
    this.suppressNextClick = false;
    if (!this.focusHandle?.is_focused()) {
      if (event.key === 'escape') {
        this.laneSearchInput?.blur();
        this.boardUrlInput?.blur();
        this.focusHandle?.focus();
        cx.stop_propagation();
      }
      return;
    }

    if (event.key === 'escape') {
      if (this.editingBoardConfig && this.boardConfig !== null) {
        this.editingBoardConfig = false;
        this.boardUrlDraft = this.boardConfig.url;
        this.boardMachineDraft = this.boardConfig.machine;
        this.syncBoardUrlInput(this.boardConfig.url);
        cx.notify();
        return;
      }
      const { nextState, shouldCloseOverlay } = resolveEscape(this.nav);
      if (nextState !== this.nav) {
        this.nav = nextState;
        cx.notify();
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
    const { width: nextW, height: nextH } = quantizeViewport(rawW, rawH);
    if (nextW !== this.viewportWidth || nextH !== this.viewportHeight) {
      this.viewportWidth = nextW;
      this.viewportHeight = nextH;
      cx.notify();
    }
  }

  override render(): NativeElement {
    const t = uiTokens();
    const { snapshot, index } = this.currentData();
    const cam = cameraFields(this.nav.camera);
    const currentFactory = activeFactory(snapshot, index, cam.factoryId);
    const collapsedPhases = collapsedPhasesFor(this.nav, currentFactory);
    const expandedSet: ReadonlySet<string> = new Set(this.nav.expandedLists);

    const isReplay = this.isReplaying();
    const hasUnknownStatus = snapshot.bodies.some((body) => body.status === 'unknown');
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
      factoryBoardConfigured:
        this.nav.demoMode || this.boardConfig !== null || currentFactory !== null,
      replayEventId: this.nav.replayEventId,
      reducedMotion: this.nav.reducedMotion,
      modePresentation,
      nowMs: this.nowMs,
      handlers: this.shellHandlers,
    };

    const isZoomedPlanet =
      cam.scale === 'planet' &&
      this.nav.selection.kind === 'body' &&
      this.nav.selection.bodyId === cam.planetId;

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
              loadState: this.nav.demoMode
                ? currentFactory !== null
                  ? ({
                      kind: 'ready',
                      current: {
                        factory: currentFactory,
                        fetchedAtMs: currentFactory.refreshedAtMs,
                      },
                    } satisfies FactoryLoadState)
                  : { kind: 'never-loaded' }
                : this.liveFactoryState,
              cacheNotice: this.nav.demoMode ? null : this.factoryCacheNotice,
              boardConfigControls:
                !this.nav.demoMode &&
                this.boardUrlInput !== null &&
                this.boardSaveFocusHandle !== null &&
                this.boardCancelFocusHandle !== null
                  ? ({
                      configuredUrl: this.boardConfig?.url ?? null,
                      configuredMachine: this.boardConfig?.machine ?? null,
                      editing: this.editingBoardConfig,
                      canCancel: this.boardConfig !== null,
                      urlDraft: this.boardUrlDraft,
                      urlInput: this.boardUrlInput,
                      saveFocusHandle: this.boardSaveFocusHandle,
                      cancelFocusHandle: this.boardCancelFocusHandle,
                      machineDraft: this.boardMachineDraft,
                      availableMachines: snapshot.machines
                        .map((m) => m.machineKey)
                        .filter((k): k is string => k !== null && k.length > 0),
                      savingOrLoading:
                        this.factoryRefreshInFlight || this.liveFactoryState.kind === 'loading',
                    } satisfies FactoryConfigControls)
                  : null,
              index,
              selection: this.nav.selection,
              collapsedPhases,
              focusedPhaseId: this.nav.focusedPhaseId,
              narrowBranch: this.nav.narrowFactoryBranch,
              familyKey: this.nav.familyKey,
              canvasWidth,
              canvasHeight,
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
                eventsPresentation,
                this.nowMs,
                this.secondaryHandlers,
                canvasHeight,
              );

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
            inspectorScrollHandle: this.inspectorScrollHandle,
            laneScrollHandle: this.laneScrollHandle,
            familyKey: this.nav.familyKey,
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
      bottomBarZone: renderBottomBar(shellProps),
      onInspectorMouseDown: (e, cx) => this.handleRootMouseDown(e, cx),
    })
      .id('spaces-plus-root')
      .tab_stop(false)
      .when(this.focusHandle !== null, (el) =>
        this.focusHandle ? el.track_focus(this.focusHandle) : el,
      )
      .on_mouse_down('left', (e, cx) => this.handleRootMouseDown(e, cx))
      .on_key_down((e, cx) => this.handleKeyDown(e, cx))
      .on_size_change((size, cx) => this.handleResize(size.width, size.height, cx));
  }
}

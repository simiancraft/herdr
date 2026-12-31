import type { AsyncContext, Context, MouseButtonEvent, NativeElement, Task } from 'gpui-kit';
import { View } from 'gpui-kit';
import { clearClickGesture } from '../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { createSurfaceHandlers } from './handlers.ts';
import { formatCommandErrorNotice, openExternalUrl } from './io/commands.ts';
import { isChecking, isWindowVisible, readHerdrInput } from './io/herdr.ts';
import type { ParsedModProps } from './io/props.ts';
import { readModProps } from './io/props.ts';
import {
  ACTION_ESCAPE,
  ACTION_FOCUS_NEXT,
  ACTION_FOCUS_PREV,
  ESCAPE_KEY,
  FOCUS_KEY_CONTEXT,
} from './model/focus/keys.ts';
import { quantizeViewport } from './model/geometry.ts';
import { navigate } from './model/nav/reduce.ts';
import type { NavAction, NavState } from './model/nav/state.ts';
import { cameraFields, createInitialNavState } from './model/nav/state.ts';
import { RenderMeter } from './model/render-meter.ts';
import { isHostUnavailable } from './model/select/availability.ts';
import { showsFactoryOverview } from './model/select/selection.ts';
import type { Body } from './model/types.ts';
import { AgentWorlds } from './runtime/agent-worlds.ts';
import {
  buildFrameContext,
  buildShellProps,
  renderActiveCanvasZone,
  renderActiveInspectorZone,
} from './runtime/canvas-zones.ts';
import { ComponentsController } from './runtime/components-controller.ts';
import { DebugController } from './runtime/debug-controller.ts';
import { Explorer } from './runtime/explorer.ts';
import { FactorySettings } from './runtime/factory-settings.ts';
import { FlowRecord } from './runtime/flow-record.ts';
import { FocusController } from './runtime/focus-controller.ts';
import { HistoryRecorder } from './runtime/history-recorder.ts';
import { IssueReader } from './runtime/issue-reader.ts';
import { LiveFactories } from './runtime/live-factories.ts';
import { PlaceSkies } from './runtime/place-skies.ts';
import { PointerClickTracker } from './runtime/pointer-nav.ts';
import {
  createSimianAgentUsagePoller,
  createSimianFactoryLoader,
  loaderHost,
  SnapshotStore,
} from './runtime/snapshot-store.ts';
import { TerminalPreview } from './runtime/terminal-preview.ts';
import { ViewHandles } from './runtime/view-handles.ts';
import { AgentRosterView } from './views/agents/roster-view.ts';
import { renderWorkspaceShell } from './views/shell/index.ts';
import { renderHudMeterOverlay } from './views/shell/parts/render-meter.ts';

const FOCUS_WATCH_INTERVAL_MS = 100;

interface SimianSpaceOptions {
  readonly openUrl?: (url: string, cx: Context) => { readonly error: string | null };
}

export default class SimianSpace extends View {
  private readonly injectedOpenUrl:
    | ((url: string, cx: Context) => { readonly error: string | null })
    | undefined;

  constructor(options?: SimianSpaceOptions) {
    super();
    this.injectedOpenUrl = options?.openUrl;
  }
  private modProps: ParsedModProps = {
    demo: false,
    overlay: null,
    initialTab: null,
    initialSettingsSection: null,
    initialScale: null,
  };
  private nav: NavState = createInitialNavState(this.modProps);
  private readonly skies = new PlaceSkies();
  private readonly snapshots = new SnapshotStore();
  private readonly pointer = new PointerClickTracker();
  private readonly handles = new ViewHandles();
  private readonly flow = new FlowRecord();
  private readonly agentsView = new AgentRosterView((body, range, now) =>
    this.flow.summary(body, range, now),
  );
  private readonly worlds = new AgentWorlds();
  private readonly preview = new TerminalPreview();
  private readonly explorer = new Explorer(
    this.worlds,
    (target, cx) => {
      switch (target.kind) {
        case 'body':
          this.dispatch({ type: 'select-body', bodyId: target.bodyId }, cx);
          break;
        case 'machine':
          this.dispatch({ type: 'select-machine', machineId: target.machineId }, cx);
          break;
        case 'system':
          this.dispatch({ type: 'select-system', systemId: target.systemId }, cx);
          break;
        case 'exchange':
          this.dispatch({ type: 'select-exchange', exchangeId: target.exchangeId }, cx);
          break;
        case 'none':
          this.dispatch({ type: 'close-inspector' }, cx);
          break;
      }
    },
    (tab, cx) => this.dispatch({ type: 'switch-tab', tab }, cx),
  );
  private readonly debug = new DebugController();
  private readonly components = new ComponentsController();
  private readonly history = new HistoryRecorder();
  private readonly renderMeter = new RenderMeter();
  private clockTask: Task | null = null;
  private focusWatchTask: Task | null = null;
  private actionNotice: string | null = null;
  private viewportWidth = 1600;
  private viewportHeight = 960;
  private measuredViewport: { width: number; height: number } | null = null;

  private readonly issueReader = new IssueReader();
  private readonly liveFactories = new LiveFactories();
  private readonly factorySettings = new FactorySettings(this.liveFactories, (s, submitted) => {
    this.handles.syncBoardUrl(s);
    if (submitted && this.handles.boardUrlInput) {
      this.handles.boardUrlInput.blur();
      this.focus.focusRoot();
    }
  });
  private readonly factoryLoader = createSimianFactoryLoader({
    isDemoMode: () => this.nav.demoMode,
    onSyncUrlDraft: (url) => this.handles.syncBoardUrl(url),
    onSnapshotFetchedAt: (fetchedAtMs) => {
      this.snapshots.nowMs = fetchedAtMs;
    },
  });

  private readonly agentUsage = createSimianAgentUsagePoller({
    isDemoMode: () => this.nav.demoMode,
  });

  private readonly focus = new FocusController({
    agentsView: this.agentsView,
    getNav: () => this.nav,
    setNav: (next) => {
      this.nav = next;
    },
    getOverlayId: () => this.modProps.overlay,
    getViewport: () => ({ width: this.viewportWidth, height: this.viewportHeight }),
    getActionNotice: () => this.actionNotice,
    clearActionNotice: () => {
      this.actionNotice = null;
    },
    getFactoryLoader: () => this.factoryLoader,
    currentData: () => this.currentData(),
    getInputs: () => ({
      laneSearch: this.handles.laneSearchInput,
      boardUrl: this.handles.boardUrlInput,
    }),
    getAgentsScrollHandle: () => this.handles.agentsScroll,
    dispatch: (action, cx) => this.dispatch(action, cx),
    onResetClickSuppression: () => this.pointer.resetSuppression(),
    openUrl: (url, cx) =>
      this.injectedOpenUrl !== undefined ? this.injectedOpenUrl(url, cx) : openExternalUrl(url, cx),
    onToggleAgentUsage: (cx) => this.setAgentUsageEnabled(!this.agentUsage.isEnabled(), cx),
    onRetrySaveAgentUsage: (cx) => this.retryAgentUsageSave(cx),
    hasAgentUsageSaveFailure: () => this.agentUsage.hasSaveFailure(),
    canvasFocus: {
      isActiveTab: () => {
        const cam = cameraFields(this.nav.camera);
        return cam.tab === 'settings' && cam.settingsSection === 'components';
      },
      hasFocus: () => this.components.hasFocus(),
      hasActiveModal: () => this.components.hasActiveModal(),
      handleEscape: (cx) => this.components.handleEscape(cx),
      clearFocus: () => this.components.clearFocus(),
      focusBoundary: (edge, cx) => this.components.focusBoundary(edge, cx),
      moveFocus: (direction, cx) => this.components.moveFocus(direction, cx),
    },
  });

  private readonly handlers = createSurfaceHandlers({
    guardClick: (fn) => this.pointer.guardClick(fn),
    dispatch: (action, cx) => this.dispatch(action, cx),
    handleEntityClick: (kind, id, count, cx) =>
      this.pointer.handleEntityClick(
        kind,
        id,
        count,
        cx,
        () => this.currentData().index,
        (action, innerCx) => this.dispatch(action, innerCx),
      ),
    activateFocusTarget: (target, source, cx, adopt) =>
      this.focus.activateTarget(target, source, cx, adopt),
    adoptPointerFocus: (stopId, memberId) => this.focus.adoptPointer(stopId, memberId),
    currentData: () => this.currentData(),
    currentMode: () => (this.nav.demoMode ? 'demo' : 'live'),
    isReplaying: () => this.nav.replayEventId !== null,
    getNav: () => this.nav,
    getOverlayId: () => this.modProps.overlay,
    getMeasuredViewport: () => this.measuredViewport,
    getInspectorScrollHandle: () => this.handles.inspectorScroll,
    previewTerminal: (body: Body, cx: Context) => {
      if (!body.paneId || isHostUnavailable(body, this.currentData().index)) return;
      this.focus.focusRoot();
      this.preview.open(body, cx);
    },
    recordCommandResult: (label, result, cx) => this.recordCommandResult(label, result, cx),
    clearActionNotice: (cx) => {
      this.actionNotice = null;
      cx.notify();
    },
    getFactoryLoader: () => this.factoryLoader,
    loaderHost: (cx) => loaderHost(cx),
    refreshRegistered: (cx, id) => {
      if (!(this.liveFactories.factories || this.liveFactories.notice)) return false;
      this.liveFactories.refresh(loaderHost(cx), true, id);
      return true;
    },
    saveBoardConfiguration: (cx) => this.saveBoardConfiguration(cx),
    cancelBoardConfiguration: (cx) => this.cancelBoardConfiguration(cx),
  });

  override init(_props: unknown, cx: AsyncContext): void {
    this.modProps = readModProps();
    this.nav = createInitialNavState(this.modProps);
    const initialTab = cameraFields(this.nav.camera).tab;
    this.focus.init(cx, { isOverlay: this.modProps.overlay !== null, initialTab });
    if (initialTab === 'tree') this.explorer.enter('tree');
    this.components.init();
    this.handles.init({
      onInputFocus: (kind) => this.focus.onInputFocus(kind),
      onInputBlur: (kind) => this.focus.onInputBlur(kind),
      onLaneFilterChange: (value, innerCx) =>
        this.dispatch({ type: 'set-lane-filter', value }, innerCx),
      onBoardUrlChange: (value, innerCx) => {
        if (cameraFields(this.nav.camera).settingsSection === 'factories') {
          this.factorySettings.draft = value;
          innerCx.notify();
          return;
        }
        if (this.factoryLoader.setUrlDraft(value)) innerCx.notify();
      },
      onBoardUrlSubmit: (innerCx) =>
        cameraFields(this.nav.camera).settingsSection === 'factories'
          ? this.factorySettings.submit(innerCx)
          : this.saveBoardConfiguration(innerCx),
    });

    if (!isChecking()) {
      this.syncFactories(cx);
      if (!this.nav.demoMode) this.agentUsage.maybePoll(readHerdrInput(), loaderHost(cx));
      if (this.showsWorlds()) this.worlds.prepare(cx);
      if (
        initialTab === 'universe' &&
        this.modProps.initialScale &&
        this.modProps.initialScale !== 'all'
      )
        this.explorer.cards();
      this.clockTask = cx.timer.every(15_000, (tickCx) => {
        this.snapshots.nowMs = Date.now();
        if (!isWindowVisible()) return;
        const tickHost = loaderHost(tickCx);
        this.liveFactories.refresh(tickHost);
        if (!this.nav.demoMode) {
          const activeFactory = this.factoryLoader.snapshot().activeFactory;
          if (this.snapshots.cachedLiveInput)
            this.agentsView.recordingStarted(this.snapshots.nowMs);
          this.history.tick(
            this.snapshots.cachedLiveInput,
            this.liveFactories.factories ?? (activeFactory === null ? [] : [activeFactory]),
            this.snapshots.nowMs,
            tickCx,
          );
          this.agentUsage.maybePoll(readHerdrInput(), tickHost);
        }
        if (!this.factoryLoader.maybeAutoRefresh(tickHost, this.snapshots.nowMs)) {
          tickCx.notify();
        }
      });
      this.focusWatchTask = cx.timer.every(FOCUS_WATCH_INTERVAL_MS, (tickCx) => {
        if (!isWindowVisible()) return;
        if (this.liveFactories.retryDue(Date.now())) this.liveFactories.refresh(loaderHost(tickCx));
        if (!this.nav.demoMode)
          this.flow.tick(
            this.snapshots.cachedLiveInput,
            this.snapshots.cachedLiveSnapshot?.bodies ?? [],
            this.snapshots.nowMs,
            tickCx,
          );
        else this.flow.reset();
        this.focus.syncOwnership(tickCx);
        if (this.agentUsage.consumePendingNotify()) tickCx.notify();
        this.skies.flush(tickCx);
        this.handles.revealBand(tickCx);
        if (this.showsWorlds()) this.worlds.flush(tickCx);
        this.explorer.flush(tickCx);
        if (cameraFields(this.nav.camera).settingsSection === 'components')
          this.components.syncScroll(tickCx);
      });
    }
  }

  override close(cx: AsyncContext): void {
    this.clockTask?.cancel();
    this.clockTask = null;
    this.focusWatchTask?.cancel();
    this.focusWatchTask = null;
    this.flow.reset();
    this.history.close(cx, Date.now());
    this.skies.close();
    this.preview.close();
    this.explorer.close();
    this.worlds.close();
    this.debug.close();
    this.components.close();
    this.factorySettings.visit(false, loaderHost(cx));
    this.issueReader.clear();
    this.liveFactories.close();
    this.factoryLoader.close();
    this.agentUsage.close();
    this.focus.close();
    this.handles.close();
  }

  private showsWorlds(nav: NavState = this.nav) {
    return (
      nav.camera.tab === 'tree' ||
      nav.camera.tab === 'agents' ||
      nav.camera.tab === 'universe' ||
      nav.selection.kind === 'body'
    );
  }

  private syncFactories(cx: Context) {
    const camera = this.nav.camera;
    const active = !this.nav.demoMode && camera.tab === 'factories' && !isChecking();
    this.liveFactories.visit(active, active ? camera.factoryId : null, loaderHost(cx));
    this.factorySettings.visit(
      !(this.nav.demoMode || isChecking()) && cameraFields(camera).settingsSection === 'factories',
      loaderHost(cx),
    );
  }

  private currentData() {
    const data = this.snapshots.currentData(
      this.nav.demoMode,
      this.factoryLoader.snapshot().activeFactory,
      this.liveFactories.factories,
      this.agentUsage,
    );
    this.agentsView.observe(data.snapshot.mode === 'demo', this.snapshots.nowMs);
    return this.nav.camera.tab === 'agents'
      ? {
          ...data,
          index: this.agentsView.project(data.index, (body) => this.worlds.identity(body)),
        }
      : data;
  }

  private dispatch(action: NavAction, cx: Context): void {
    const { snapshot, index } = this.currentData();
    const prev = this.nav;
    const next = navigate(prev, action, snapshot, index);
    if (next === prev) return;
    this.actionNotice = null;
    this.pointer.clearOnNavAction(action.type);
    this.nav = next;
    const selection = next.selection;
    if (next.demoMode || selection.kind !== 'card' || prev.selection !== selection)
      this.issueReader.clear();
    if (
      !next.demoMode &&
      next.replayEventId === null &&
      selection.kind === 'card' &&
      (action.type === 'select-card' || action.type === 'jump-to-card')
    ) {
      const { factoryId, cardId } = selection;
      const card = index.factoryIndexById.get(factoryId)?.cardById.get(cardId);
      const machine = snapshot.registered
        ? this.liveFactories.reader(factoryId)
        : this.factoryLoader.snapshot().boardConfig?.machine;
      if (card && machine !== undefined)
        this.issueReader.open(factoryId, card, machine, loaderHost(cx));
    }
    if (prev.demoMode !== next.demoMode) {
      this.preview.close();
      this.explorer.resetData();
    }
    if (
      next.camera.tab === 'universe' &&
      prev.camera !== next.camera &&
      next.camera.scale !== 'all'
    )
      this.explorer.cards();
    else if (
      prev.camera.tab !== next.camera.tab &&
      (next.camera.tab === 'tree' || next.camera.tab === 'universe')
    ) {
      this.explorer.enter(
        next.camera.tab,
        prev.camera.tab === 'tree' || prev.camera.tab === 'universe' ? prev.selection : undefined,
      );
    }
    this.syncFactories(cx);
    if (next.laneFilter !== prev.laneFilter) this.handles.syncFilter(next.laneFilter);
    this.handles.syncScroll(prev, next, snapshot, index);
    const prevCam = cameraFields(prev.camera);
    const nextCam = cameraFields(next.camera);
    if (this.showsWorlds(next) && !this.showsWorlds(prev) && !isChecking()) this.worlds.prepare(cx);
    const wasComponents = prevCam.tab === 'settings' && prevCam.settingsSection === 'components';
    const isComponents = nextCam.tab === 'settings' && nextCam.settingsSection === 'components';
    if (wasComponents && !isComponents) {
      this.components.clearFocus();
    }
    const wasAbout = prevCam.tab === 'settings' && prevCam.settingsSection === 'about';
    const isAbout = nextCam.tab === 'settings' && nextCam.settingsSection === 'about';
    if (wasAbout && !isAbout) {
      this.focus.clearAboutError();
    }
    if (action.type === 'toggle-demo' && !next.demoMode) {
      const host = loaderHost(cx);
      if (!isChecking()) this.agentUsage.maybePoll(readHerdrInput(), host);
      if (this.factoryLoader.maybeAutoRefresh(host, Date.now())) return;
    }
    cx.notify();
  }

  private onRootMouseDown(event: MouseButtonEvent, cx: Context): void {
    this.pointer.handleRootMouseDown(
      event,
      cx,
      () => this.focus.onPointerDown(),
      () => this.currentData().index,
      (action, innerCx) => this.dispatch(action, innerCx),
    );
  }

  private saveBoardConfiguration(cx: Context): void {
    if (!this.factoryLoader.saveConfig(loaderHost(cx))) return;
    this.handles.boardUrlInput?.blur();
    this.focus.focusRoot();
  }

  private cancelBoardConfiguration(cx: Context): void {
    if (!this.factoryLoader.cancelConfig()) return;
    this.handles.boardUrlInput?.blur();
    this.focus.focusRoot();
    cx.notify();
  }

  private setAgentUsageEnabled(next: boolean, cx?: Context): void {
    this.agentUsage.setEnabled(
      next,
      readHerdrInput(),
      cx !== undefined ? loaderHost(cx) : undefined,
    );
    cx?.notify();
  }

  private retryAgentUsageSave(cx: Context): void {
    this.agentUsage.retrySave(loaderHost(cx));
    cx.notify();
  }

  private recordCommandResult(
    actionLabel: string,
    result: { error: string | null; standalone?: boolean },
    cx: Context,
  ): void {
    const notice = formatCommandErrorNotice(actionLabel, result);
    if (notice !== null || this.actionNotice !== null) {
      this.actionNotice = notice;
      cx.notify();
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

  override render(): NativeElement {
    const hudEnabled = this.debug.isFpsHudEnabled();
    const renderT0 = hudEnabled ? Date.now() : 0;

    const { snapshot, index } = this.currentData();
    const frame = buildFrameContext({
      nav: this.nav,
      snapshot,
      index,
      loader:
        !this.nav.demoMode && (this.liveFactories.factories || this.liveFactories.notice)
          ? {
              ...this.factoryLoader.snapshot(),
              loadState: this.liveFactories.state,
              configNotice: this.liveFactories.notice,
              cacheNotice: this.liveFactories.cacheNotice,
            }
          : this.factoryLoader.snapshot(),
      viewportWidth: this.viewportWidth,
      viewportHeight: this.viewportHeight,
      nowMs: this.snapshots.nowMs,
    });
    const activeTab = cameraFields(this.nav.camera).tab;
    this.explorer.begin(this.nav.reducedMotion);
    this.worlds.turning.begin(this.showsWorlds() && !this.nav.reducedMotion, this.showsWorlds());
    const focusPath = this.focus.buildPath(frame);
    this.focus.syncForRender(focusPath, activeTab);
    const rootHandle = this.focus.getRootHandle();

    const focusedMemberId = this.focus.focusedMemberId();
    const preview = this.preview;
    const modalZone = preview.render(frame.t, this.viewportWidth, this.viewportHeight);

    const canvasT0 = hudEnabled ? Date.now() : 0;
    const canvasZone = renderActiveCanvasZone(frame, {
      factorySettings: this.factorySettings,
      factorySkies: this.skies.previews(
        snapshot,
        showsFactoryOverview(snapshot, activeTab, cameraFields(this.nav.camera).factoryId) ||
          cameraFields(this.nav.camera).settingsSection === 'factories',
        this.factorySettings.register?.entries.map((e) => e.id),
      ),
      focusedMemberId,
      focusedAgentId: this.focus.focusedAgentId(),
      rememberedAgentId: this.focus.rememberedAgentId(),
      browseAgent: (id) => this.focus.adoptPointer('canvas:agents-roster', id),
      aboutOpenError: this.focus.getAboutError(),
      agentUsageStatus: this.agentUsage.statusSnapshot(),
      onToggleAgentUsage: (next) => this.setAgentUsageEnabled(next),
      onRetrySaveAgentUsage: (cx) => this.retryAgentUsageSave(cx),
      handles: this.handles,
      snapshots: this.snapshots,
      explorer: this.explorer,
      agentWorlds: this.worlds,
      agentsView: this.agentsView,
      components: this.components,
      handlers: this.handlers,
    });
    const canvasMs = hudEnabled ? Date.now() - canvasT0 : 0;

    const inspT0 = hudEnabled ? Date.now() : 0;
    const inspectorZone = renderActiveInspectorZone(frame, {
      handles: this.handles,
      snapshots: this.snapshots,
      explorer: this.explorer,
      agentsView: this.agentsView,
      issue: this.issueReader.reading,
      inspectorHandlers: this.handlers.inspector,
    });
    const inspectorMs = hudEnabled ? Date.now() - inspT0 : 0;

    const buildHudOverlay = hudEnabled
      ? (chrome: {
          readonly topBarMs: number;
          readonly railMs: number;
          readonly bottomBarMs: number;
        }) => {
          const now = Date.now();
          const meterSnap = this.renderMeter.record(
            {
              totalMs: now - renderT0,
              zones: {
                canvas: canvasMs,
                inspector: inspectorMs,
                topBar: chrome.topBarMs,
                rail: chrome.railMs,
                bottomBar: chrome.bottomBarMs,
              },
            },
            now,
          );
          return renderHudMeterOverlay({
            t: frame.t,
            snapshot: meterSnap,
            fpsMonitor: this.debug.renderFpsMonitor(),
          });
        }
      : undefined;

    return renderWorkspaceShell({
      placeSky: this.skies.present(
        this.nav.reducedMotion,
        snapshot,
        this.nav.camera.tab === 'factories'
          ? { tab: 'factories', factoryId: frame.currentFactory?.id ?? null }
          : this.nav.camera,
      ),
      shellProps: buildShellProps(frame, {
        isOverlay: this.modProps.overlay !== null,
        focusedMemberId,
        handlers: this.handlers.shell,
      }),
      viewportWidth: this.viewportWidth,
      viewportHeight: this.viewportHeight,
      backdropContext: this.components.renderContext(this.nav.reducedMotion, this.viewportWidth),
      canvasZone,
      inspectorZone,
      actionNotice: this.actionNotice,
      onDismissActionNotice: (cx) =>
        this.focus.activateTarget({ kind: 'notice-dismiss' }, 'pointer', cx, {
          stopId: 'shell:notice',
          memberId: 'action-notice-dismiss',
        }),
      focusHintText: this.focus.resolveHint(focusPath),
      modalZone,
      ...(buildHudOverlay !== undefined ? { buildHudOverlay } : {}),
      onInspectorMouseDown: (e, cx) => this.onRootMouseDown(e, cx),
    })
      .id('simian-space-root')
      .key_context(FOCUS_KEY_CONTEXT)
      .tab_index(0)
      .when(rootHandle !== null, (el) => (rootHandle ? el.track_focus(rootHandle) : el))
      .on_action(ACTION_FOCUS_NEXT, (_e, cx) =>
        preview.isOpen() ? cx.stop_propagation() : this.focus.handleTabAction('next', cx),
      )
      .on_action(ACTION_FOCUS_PREV, (_e, cx) =>
        preview.isOpen() ? cx.stop_propagation() : this.focus.handleTabAction('prev', cx),
      )
      .on_action(ACTION_ESCAPE, (_e, cx) => {
        if (preview.handleEscape(cx)) return;
        if (
          (activeTab === 'universe' || activeTab === 'tree') &&
          this.nav.selection.kind === 'none' &&
          this.explorer.dismiss(cx)
        )
          return;
        this.focus.handleEscapeAction(cx);
      })
      .on_mouse_down('left', (e, cx) => this.onRootMouseDown(e, cx))
      .on_key_down((e, cx) => {
        clearClickGesture();
        if (preview.isOpen()) {
          if (e.keystroke === ESCAPE_KEY) preview.handleEscape(cx);
          else cx.stop_propagation();
          return;
        }
        this.focus.handleKeyDown(e, cx);
      })
      .on_key_up((e) => this.focus.handleKeyUp(e))
      .on_size_change((size, cx) => this.handleResize(size.width, size.height, cx));
  }
}

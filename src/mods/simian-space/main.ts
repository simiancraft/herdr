import type { AsyncContext, Context, MouseButtonEvent, NativeElement, Task } from 'gpui-kit';
import { View } from 'gpui-kit';
import { clearClickGesture } from '../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { CutRender, currentDrawing } from '../../lib/simian-herdr-ui/adapter/cut-render.ts';
import { createSurfaceHandlers } from './handlers.ts';
import { formatCommandErrorNotice, openExternalUrl } from './io/commands.ts';
import { isChecking, isWindowActive, isWindowVisible } from './io/herdr.ts';
import type { ParsedModProps } from './io/props.ts';
import { readModProps } from './io/props.ts';
import {
  ACTION_ESCAPE,
  ACTION_FOCUS_NEXT,
  ACTION_FOCUS_PREV,
  ESCAPE_KEY,
  FOCUS_KEY_CONTEXT,
} from './model/focus/keys.ts';
import { LEGEND_MARK_ID, showsLegendMark } from './model/focus/path.ts';
import { quantizeViewport } from './model/geometry.ts';
import { drawnScan } from './model/mode.ts';
import { navigate, refreshInspectedMoon } from './model/nav/reduce.ts';
import type { NavAction, NavState } from './model/nav/state.ts';
import { cameraFields, createInitialNavState } from './model/nav/state.ts';
import { chartQuestion, KeptLens, lensQuestion } from './model/select/lens.ts';
import { showsFactoryOverview } from './model/select/selection.ts';
import type { SelectionTarget } from './model/types.ts';
import { ActivityController } from './runtime/activity-controller.ts';
import { AgentWorlds } from './runtime/agent-worlds.ts';
import { BackgroundSettings } from './runtime/backgrounds.ts';
import { buildFrameContext, type FrameContext, type ShellProps } from './runtime/canvas-frame.ts';
import {
  buildShellProps,
  renderActiveCanvasZone,
  renderActiveInspectorZone,
} from './runtime/canvas-zones.ts';
import { ComponentsLoader } from './runtime/components-loader.ts';
import { DrawingMeter } from './runtime/drawing-meter.ts';
import { Explorer, explorerTargetAction } from './runtime/explorer.ts';
import { FactoryLife } from './runtime/factory-life.ts';
import { FocusController } from './runtime/focus-controller.ts';
import { holdKeyboard } from './runtime/keyboard-hold.ts';
import { LiveData } from './runtime/live-data.ts';
import { OpenPlanet } from './runtime/open-planet.ts';
import { PlaceSkies } from './runtime/place-skies.ts';
import { PlanetRecords } from './runtime/planet-records.ts';
import { PointerClickTracker } from './runtime/pointer-nav.ts';
import { renderProvisionConfirmDialog, shownConfirmRing } from './runtime/registration-view.ts';
import { ScriptLoads } from './runtime/script-loads.ts';
import { SystemDayView } from './runtime/system-day.ts';
import { ViewHandles } from './runtime/view-handles.ts';
import { WholeWindow } from './runtime/whole-window.ts';
import { AgentRosterView } from './views/agents/roster-view.ts';
import { DATA_LOADS_ROW } from './views/settings/sections/data.ts';
import { renderWorkspaceShell } from './views/shell/index.ts';
import { railPad, smallMapRoom } from './views/shell/layout.ts';

const FOCUS_WATCH_INTERVAL_MS = 100;
const CONFIRM_LOOK_MS = 10;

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
    keyboardHold: false,
  };
  private nav: NavState = createInitialNavState(this.modProps);
  private readonly backgrounds = new BackgroundSettings((reducedMotion) => {
    this.nav = { ...this.nav, reducedMotion };
  });
  private readonly skies = new PlaceSkies();
  private readonly pointer = new PointerClickTracker();
  private readonly handles = new ViewHandles();
  private readonly live = new LiveData({
    isDemoMode: () => this.nav.demoMode,
    onSyncBoardUrl: (url, submitted) => {
      this.handles.syncBoardUrl(url);
      if (submitted) this.blurBoardUrl();
    },
    prepareActivity: (view) => this.activity.prepare(view),
    onObserved: (nowMs) => this.agentsView.recordingStarted(nowMs),
  });
  private readonly wholeWindow = new WholeWindow();
  private readonly systemDay = new SystemDayView({
    wholeWindow: this.wholeWindow,
    unsaved: () => this.live.unsavedHistory(),
    saveFailure: () => this.live.saveFailure,
    trails: {
      agentTrail: (address) => this.live.agentTrail(address),
      wantTrails: (addresses) => this.live.wantTrails(addresses, 'system'),
    },
    returnKeys: () => this.focus.takeFromPagePart(),
  });
  private readonly openPlanet = new OpenPlanet();
  private readonly planetRecords = new PlanetRecords({
    agentTrail: (address) => this.live.agentTrail(address),
    wantTrails: (addresses) => this.live.wantTrails(addresses, 'planet'),
    pullRequests: (found) => this.live.pullRequests(found),
    demoWork: (address, atMs) => this.live.demoWork(address, atMs),
  });
  private readonly agentsView = new AgentRosterView((body, range, now) =>
    this.live.flowSummary(body, range, now),
  );
  private readonly worlds = new AgentWorlds();
  private readonly life = new FactoryLife({
    record: (id) => this.live.factoryRecord(id),
    repositories: (id) => this.live.factoryRepositories(id),
    retry: (id, cx) => this.live.retryFactoryRecord(id, cx),
  });
  private readonly explorer = new Explorer(
    this.worlds,
    (t, cx) => {
      if (t.kind === 'exchange') this.pointer.noteMessage();
      this.dispatch(explorerTargetAction(t), cx);
    },
    (tab, cx) => this.dispatch({ type: 'switch-tab', tab }, cx),
    (event, cx) => this.onRootMouseDown(event, cx),
    this.wholeWindow,
  );
  private readonly meter = new DrawingMeter();
  private readonly cutRender = new CutRender(() => {
    this.meter.noteCut();
    // Until the next finished drawing Herdr shows an error, and the page hears no key.
    this.focus.noteAway();
    this.live.factorySettings.provisioning.resetRing();
  });
  private readonly components = new ComponentsLoader(
    {
      worlds: this.worlds,
      meter: this.meter,
      drawing: currentDrawing,
      onKeysGone: (by) => this.focus.recoverKeys(by),
    },
    // Stays an import of its own file, `components.js`; see `scripts/build.ts`.
    () => import('./components.ts'),
  );
  private readonly activity = new ActivityController();
  private readonly lens = new KeptLens();
  private readonly loads = new ScriptLoads();
  private clockTask: Task | null = null;
  private focusWatchTask: Task | null = null;
  private confirmLookTask: Task | null = null;
  private actionNotice: string | null = null;
  private legendOpen = false;
  private viewportWidth = 1600;
  private viewportHeight = 960;

  private get snapshots() {
    return this.live.snapshots;
  }

  private readonly focus = new FocusController({
    agentsView: this.agentsView,
    onMap: () => this.explorer.onMap,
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
    currentData: () => this.currentData(),
    getInputs: () => ({
      laneSearch: this.handles.laneSearchInput,
      boardUrl: this.handles.boardUrlInput,
    }),
    getAgentsScrollHandle: () => this.handles.agentsScroll,
    revealTile: (id) => this.handles.tileScroll?.press(id),
    dispatch: (action, cx) => this.dispatch(action, cx),
    onResetClickSuppression: () => this.pointer.resetSuppression(),
    openUrl: (url, cx) =>
      this.injectedOpenUrl !== undefined ? this.injectedOpenUrl(url, cx) : openExternalUrl(url, cx),
    onMinimap: (key, cx) => {
      // The keyboard chooses a sun in the small map; pressed once more, its mark opens the sun.
      if (key !== this.explorer.chosenKey || !this.enterChosen(cx))
        this.explorer.minimap.activate(key, cx);
    },
    isSmallMapOpen: () => this.explorer.minimap.isOpen,
    onEnterChosen: (cx) => this.enterChosen(cx),
    onAgentAction: (action, bodyId, cx) => this.handlers.onAgentAction(action, bodyId, cx),
    onShowActivity: () => {
      this.activity.state.screen = 'activity';
    },
    onToggleAgentUsage: (cx) => this.live.toggleUsage(cx),
    onRetrySaveAgentUsage: (cx) => this.live.retryUsageSave(cx),
    hasAgentUsageSaveFailure: () => this.live.hasUsageSaveFailure(),
    onMeasureMemory: (cx) => this.measureMemory(cx),
    onToggleLegend: (cx) => this.setLegend(!this.legendOpen, cx),
    canvasFocus: {
      isActiveTab: () =>
        this.kitScreen() !== this.components ||
        isSection(cameraFields(this.nav.camera), 'components'),
      hasFocus: () => this.kitScreen().hasFocus(),
      hasActiveModal: () => this.kitScreen().hasActiveModal(),
      handleEscape: (cx) => this.kitScreen().handleEscape(cx),
      clearFocus: () => this.kitScreen().clearFocus(),
      focusBoundary: (edge, cx) => this.kitScreen().focusBoundary(edge, cx),
      moveFocus: (direction, cx) => this.kitScreen().moveFocus(direction, cx),
    },
    pageParts: [
      this.systemDay,
      this.activity,
      this.planetRecords,
      {
        hasFocus: () => this.components.leavesPageKeys(),
        clearFocus: () => this.components.clearFocus(),
      },
    ],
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
    handleMapClick: (kind, id, count, choose, cx) =>
      this.pointer.handleMapClick(
        kind,
        id,
        count,
        choose,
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
    getInspectorScrollHandle: () => this.handles.inspectorScroll,
    recordCommandResult: (label, result, cx) => this.recordCommandResult(label, result, cx),
    clearActionNotice: (cx) => {
      this.actionNotice = null;
      cx.notify();
    },
    refreshRegistered: (cx, id) => this.live.refreshRegistered(cx, id),
  });

  private keyboardHold: ReturnType<typeof holdKeyboard> | null = null;

  override init(_props: unknown, cx: AsyncContext): void {
    this.modProps = readModProps();
    if (this.modProps.keyboardHold) {
      this.keyboardHold = holdKeyboard(cx);
      return;
    }
    this.nav = createInitialNavState(this.modProps);
    const initialTab = cameraFields(this.nav.camera).tab;
    this.focus.init(cx, { isOverlay: this.modProps.overlay !== null, initialTab });
    if (initialTab === 'tree') this.explorer.enter('tree');
    this.wholeWindow.keep(cx);
    this.components.init(this.wholeWindow);
    if (isSection(cameraFields(this.nav.camera), 'components')) this.components.enter();
    this.activity.init(this.wholeWindow, (by) => this.focus.recoverKeys(by));
    this.planetRecords.init(this.wholeWindow, {
      onLeave: () => this.focus.focusRoot(),
      onGone: (by) => this.focus.recoverKeys(by),
    });
    this.handles.init({
      onInputFocus: (kind) => this.focus.onInputFocus(kind),
      onInputBlur: (kind) => this.focus.onInputBlur(kind),
      onLaneFilterChange: (value, innerCx) =>
        this.dispatch({ type: 'set-lane-filter', value }, innerCx),
      onBoardUrlChange: (value, innerCx) => this.live.onBoardUrlChange(this.nav, value, innerCx),
      onBoardUrlSubmit: (innerCx) => this.live.onBoardUrlSubmit(this.nav, innerCx),
    });

    if (!isChecking()) {
      this.backgrounds.update({}, cx);
      this.live.start(this.nav, cx);
      if (this.showsWorlds()) this.worlds.prepare(cx);
      if (
        initialTab === 'universe' &&
        this.modProps.initialScale &&
        this.modProps.initialScale !== 'all'
      )
        this.explorer.cards();
      this.clockTask = cx.timer.every(15_000, (tickCx) => {
        this.live.tick(this.nav, tickCx);
      });
      this.focusWatchTask = cx.timer.every(FOCUS_WATCH_INTERVAL_MS, (tickCx) => {
        this.wholeWindow.keep(tickCx);
        this.watchConfirmRing(tickCx);
        if (!isWindowVisible()) {
          // Nobody looks: whoever comes back finds every row in a fresh order.
          this.systemDay.leave();
          this.agentsView.leave();
          this.explorer.minimap.letGo();
          return;
        }
        if (this.cutRender.look()) tickCx.notify();
        if (this.nav.camera.tab === 'agents' && this.agentsView.left) tickCx.notify();
        this.live.watch(this.nav, tickCx);
        this.focus.syncOwnership(tickCx);
        this.skies.flush(tickCx);
        this.handles.noteBandScroll(tickCx);
        this.life.flush(tickCx, cameraFields(this.nav.camera).factoryId !== null);
        this.handles.tendTiles(
          this.nav.camera.tab === 'agents' && this.agentsView.layout === 'tiles',
          tickCx,
        );
        if (this.showsWorlds()) this.worlds.flush(tickCx);
        this.explorer.flush(tickCx);
        this.systemDay.flush(tickCx);
        this.planetRecords.flush(tickCx);
        if (cameraFields(this.nav.camera).settingsSection === 'components')
          this.components.syncScroll(tickCx);
        if (this.nav.camera.tab === 'events') this.activity.watch(tickCx);
      });
    }
  }

  override close(cx: AsyncContext): void {
    if (this.keyboardHold) {
      this.keyboardHold.close();
      return;
    }
    this.clockTask?.cancel();
    this.clockTask = null;
    this.focusWatchTask?.cancel();
    this.focusWatchTask = null;
    this.confirmLookTask?.cancel();
    this.confirmLookTask = null;
    this.live.close(cx);
    this.systemDay.close();
    this.planetRecords.close();
    this.backgrounds.close();
    this.skies.close();
    this.explorer.close();
    this.worlds.close();
    this.components.close();
    this.wholeWindow.forget();
    this.activity.close();
    this.focus.close();
    this.handles.close();
  }

  private showsWorlds(nav: NavState = this.nav) {
    return (
      (nav.camera.tab === 'settings' &&
        (nav.camera.section === 'components' || nav.camera.section === 'guide')) ||
      nav.camera.tab === 'tree' ||
      nav.camera.tab === 'agents' ||
      nav.camera.tab === 'universe' ||
      nav.camera.tab === 'events' ||
      nav.selection.kind === 'body'
    );
  }

  /** Who keeps the focus of the kit's parts on the current screen. */
  private kitScreen(): ComponentsLoader | ActivityController | PlanetRecords {
    const { tab, planetId } = cameraFields(this.nav.camera);
    if (tab === 'events') return this.activity;
    return tab === 'universe' && planetId !== null ? this.planetRecords : this.components;
  }

  private currentData() {
    const data = this.live.current(this.nav.demoMode);
    this.nav = refreshInspectedMoon(this.nav, data.index);
    this.agentsView.observe(data.snapshot.mode === 'demo', this.live.nowMs);
    if (this.nav.camera.tab !== 'agents') {
      this.agentsView.leave();
      return {
        ...data,
        index: this.openPlanet.join(
          data.index,
          cameraFields(this.nav.camera).planetId,
          this.nav.history.map(({ camera }) => cameraFields(camera).planetId),
        ),
      };
    }
    return {
      ...data,
      index: this.agentsView.project(data.index, (body) => this.worlds.identity(body)),
    };
  }

  private dispatch(action: NavAction, cx: Context): void {
    const { snapshot, index } = this.currentData();
    const prev = this.nav;
    const next = navigate(prev, action, snapshot, index);
    const isToMap = action.type === 'switch-tab' && action.tab === 'universe';
    if (next === prev) {
      if (!isToMap) return;
      this.explorer.showWhole(prev, cx);
      if (prev.selection.kind !== 'none') this.dispatch({ type: 'close-inspector' }, cx);
      cx.notify();
      return;
    }
    this.agentsView.sortCursor = null;
    this.actionNotice = null;
    this.pointer.clearOnNavAction(action.type);
    this.nav = next;
    this.systemDay.keepQuestion(chartQuestion(next.scan));
    const { planetId: leftPlanetId } = cameraFields(prev.camera);
    if (prev.camera !== next.camera) {
      this.systemDay.comeFrom(leftPlanetId);
      this.focus.leaveScreen();
    }
    if (prev.reducedMotion !== next.reducedMotion && !isChecking())
      this.backgrounds.update({ reducedMotion: next.reducedMotion }, cx);
    this.live.syncIssueSelection(prev, next, action, snapshot, index, cx);
    if (prev.demoMode !== next.demoMode) {
      this.explorer.resetData();
    }
    const restoredMap = this.explorer.restoreMap(prev, next, action, index);
    if (
      !restoredMap &&
      next.camera.tab === 'universe' &&
      prev.camera !== next.camera &&
      next.camera.scale !== 'all'
    )
      this.explorer.cards();
    else if (!restoredMap && isToMap) this.explorer.showWhole(prev, cx);
    else if (
      !restoredMap &&
      prev.camera.tab !== next.camera.tab &&
      (next.camera.tab === 'tree' || next.camera.tab === 'universe')
    ) {
      const from: SelectionTarget | undefined =
        leftPlanetId !== null
          ? { kind: 'body', bodyId: leftPlanetId }
          : prev.camera.tab === 'tree' || prev.camera.tab === 'universe'
            ? prev.selection
            : undefined;
      this.explorer.enter(next.camera.tab, from);
    }
    if (prev.camera.tab !== 'universe' && next.camera.tab === 'universe')
      this.explorer.returnToUniverse(snapshot);
    this.live.syncView(next, cx);
    if (next.laneFilter !== prev.laneFilter) this.handles.syncFilter(next.laneFilter);
    this.handles.syncScroll(prev, next, snapshot, index);
    const prevCam = cameraFields(prev.camera);
    const nextCam = cameraFields(next.camera);
    if (this.showsWorlds(next) && !this.showsWorlds(prev) && !isChecking()) this.worlds.prepare(cx);
    const wasComponents = isSection(prevCam, 'components');
    const isComponents = isSection(nextCam, 'components');
    if (wasComponents && !isComponents) this.components.leave();
    if (isComponents && !wasComponents) this.components.enter();
    if (prevCam.tab === 'events' && nextCam.tab !== 'events') this.activity.clearFocus();
    if (leftPlanetId !== nextCam.planetId) this.planetRecords.endFocus();
    if (prev.demoMode !== next.demoMode) this.activity.state.clearEvidence();
    if (isSection(prevCam, 'about') && !isSection(nextCam, 'about')) this.focus.clearAboutError();
    if (action.type === 'toggle-demo' && !next.demoMode) this.live.leaveDemo(cx);
    cx.notify();
  }

  private drawSmallMap(
    { t, snapshot, index, nav, budget }: FrameContext,
    focus: string | null,
  ): ShellProps['smallMap'] {
    const { minimap, press } = this.explorer;
    const room = smallMapRoom(budget);
    return {
      ...this.explorer.smallMap({
        t,
        snapshot,
        index,
        focus,
        selection: nav.selection,
        isFolded: room.isFolded,
        size: room.size,
        listRoom: budget.canvasHeight - 2 * railPad(budget.railWidth),
      }),
      onPress: press,
      onOutsidePress: (cx) => minimap.leave(cx),
      onNextPress: minimap.onNextPress,
    };
  }

  /** Opens what is chosen on the map; false where nothing is, or it has no view of its own. */
  private enterChosen(cx: Context): boolean {
    if (this.nav.camera.tab !== 'universe' || this.nav.selection.kind !== 'none') return false;
    const way = this.explorer.wayIn(this.currentData().index);
    if (way === null) return false;
    this.dispatch(way.action, cx);
    return true;
  }

  private setLegend(open: boolean, cx: Context): void {
    this.legendOpen = open;
    cx.notify();
  }

  /** The reading can take more lines than the words before it, and Measure may stand below it. */
  private measureMemory(cx: Context): void {
    this.loads.measure(cx);
    this.handles.settingsScroll?.scroll_to_item(DATA_LOADS_ROW);
  }

  private onRootMouseDown(event: MouseButtonEvent, cx: Context): void {
    this.pointer.handleRootMouseDown(
      event,
      cx,
      () => this.focus.onPointerDown(),
      () => this.currentData().index,
      (action, innerCx) => this.dispatch(action, innerCx),
      this.nav.camera.tab === 'tree',
    );
  }

  private watchConfirmRing(cx: Context): void {
    const { provisioning } = this.live.factorySettings;
    const isReset = this.lookForKeys();
    if (provisioning.confirm === null) {
      this.confirmLookTask?.cancel();
      this.confirmLookTask = null;
      return;
    }
    this.confirmLookTask ??= cx.timer.every(CONFIRM_LOOK_MS, (lookCx) => {
      const hasLeft = this.lookForKeys();
      const isCreateDue = provisioning.isCreateDue();
      if (isCreateDue) this.live.factorySettings.queueConfirmedSetup();
      if (hasLeft || isCreateDue) lookCx.notify();
    });
    if (isReset || (shownConfirmRing(provisioning) !== null) !== this.focus.hasKeys()) cx.notify();
  }

  /** Notes when the keys are elsewhere; Herdr does not say when they leave. */
  private lookForKeys(): boolean {
    this.cutRender.notice();
    const { provisioning } = this.live.factorySettings;
    const isOpen = provisioning.confirm !== null;
    const isAway = isOpen ? !this.focus.hasKeys() : this.focus.isAway();
    if (isWindowActive() && !isAway) {
      if (!isOpen) this.focus.settleKeys();
      return false;
    }
    this.focus.noteAway();
    return provisioning.resetRing();
  }

  private onTab(direction: 'next' | 'prev', cx: Context): void {
    const { factorySettings } = this.live;
    if (factorySettings.provisioning.confirm === null) {
      this.focus.handleTabAction(direction, cx);
      return;
    }
    cx.stop_propagation();
    if (this.focus.hasKeys()) factorySettings.moveConfirmRing();
    else this.focus.takeKeysFromPress();
    cx.notify();
  }

  private blurBoardUrl(): void {
    this.handles.boardUrlInput?.blur();
    this.focus.focusRoot();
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
    if (nextW !== this.viewportWidth || nextH !== this.viewportHeight) {
      this.viewportWidth = nextW;
      this.viewportHeight = nextH;
      cx.notify();
    }
  }

  override render(): NativeElement {
    if (this.keyboardHold) return this.keyboardHold.render();
    const moving =
      this.nav.camera.tab === 'universe' && !this.nav.reducedMotion && this.explorer.movingMap;
    const reading = this.systemDay.takeReadingMove();
    return this.cutRender.draw(() =>
      this.live.snapshots.frame(moving || reading, () => this.drawFrame()),
    );
  }

  private drawFrame(): NativeElement {
    const hudEnabled = this.meter.isFpsHudEnabled();
    const renderT0 = hudEnabled ? Date.now() : 0;

    const { snapshot, index } = this.currentData();
    const frame = buildFrameContext({
      nav: this.nav,
      snapshot,
      index,
      factoryState: this.live.factoryViewState(this.nav.demoMode),
      viewportWidth: this.viewportWidth,
      viewportHeight: this.viewportHeight,
      nowMs: this.live.nowMs,
      onMap: this.explorer.onMap,
      lens: this.lens,
    });
    const activeTab = cameraFields(this.nav.camera).tab;
    this.explorer.begin(this.nav.reducedMotion, snapshot.machines);
    this.systemDay.begin();
    this.planetRecords.begin();
    this.worlds.sync(index.bodyById);
    this.worlds.turning.begin(this.showsWorlds() && !this.nav.reducedMotion, this.showsWorlds());
    const focusPath = this.focus.buildPath(frame);
    this.focus.syncForRender(focusPath, activeTab);
    const rootHandle = this.focus.getRootHandle();

    const focusedMemberId = this.focus.focusedMemberId();
    const modalZone = renderProvisionConfirmDialog(frame.t, this.live.factorySettings, {
      hasKeys: this.focus.hasKeys(),
      takeKeys: () => this.focus.takeKeysFromPress(),
    });
    const factoryLooks = this.live.resolveFactoryLooks(this.nav.demoMode, snapshot);
    const camFields = cameraFields(this.nav.camera);
    const inFactoriesSettings =
      activeTab === 'settings' && camFields.settingsSection === 'factories';

    const canvasT0 = hudEnabled ? Date.now() : 0;
    const canvasZone = renderActiveCanvasZone(frame, {
      backgrounds: this.backgrounds,
      factorySettings: this.live.factorySettings,
      factoryLooksController: this.live.factoryLooks,
      factoryLooks,
      factorySkySlots: this.skies.slotPreviews(
        inFactoriesSettings && this.live.factoryLooks.openEditorId !== null,
      ),
      factorySkies: this.skies.previews(
        snapshot,
        showsFactoryOverview(snapshot, activeTab, null) || inFactoriesSettings,
        this.nav.demoMode ? undefined : this.live.registeredFactoryIds,
        this.backgrounds.value,
        factoryLooks,
      ),
      focusedMemberId,
      hasFocusHint: this.focus.hintLine() !== null,
      focusedAgentId: this.focus.focusedAgentId(),
      rememberedAgentId: this.focus.rememberedAgentId(),
      browseAgent: (id) => this.focus.adoptPointer('canvas:agents-roster', id),
      aboutOpenError: this.focus.getAboutError(),
      agentUsageStatus: this.live.usageStatus(),
      onToggleAgentUsage: (next) => this.live.setUsageEnabled(next),
      onRetrySaveAgentUsage: (cx) => this.live.retryUsageSave(cx),
      loads: this.loads,
      onMeasureMemory: (cx) => this.measureMemory(cx),
      handles: this.handles,
      snapshots: this.snapshots,
      explorer: this.explorer,
      life: this.life,
      agentWorlds: this.worlds,
      agentsView: this.agentsView,
      activity: this.activity,
      readActivity: (range) => this.live.activity(snapshot, range),
      components: this.components,
      systemDay: this.systemDay,
      planetRecords: this.planetRecords,
      handlers: this.handlers,
    });
    const canvasMs = hudEnabled ? Date.now() - canvasT0 : 0;

    const inspT0 = hudEnabled ? Date.now() : 0;
    const inspectorZone = renderActiveInspectorZone(frame, {
      handles: this.handles,
      snapshots: this.snapshots,
      explorer: this.explorer,
      agentsView: this.agentsView,
      issue: this.live.issueReading,
      inspectorHandlers: this.handlers.inspector,
    });
    const inspectorMs = hudEnabled ? Date.now() - inspT0 : 0;
    const buildHudOverlay = this.meter.hudOverlayBuilder(frame.t, renderT0, canvasMs, inspectorMs);

    const shellProps = buildShellProps(frame, {
      isOverlay: this.modProps.overlay !== null,
      focusedMemberId,
      factoryLooks,
      handlers: this.handlers.shell,
      mapRail: this.explorer.railOn(activeTab),
      smallMap: this.drawSmallMap(frame, focusedMemberId),
      railScroll: { handle: this.handles.railScroll, reveal: this.handles.revealInRail },
      legend: {
        open: this.legendOpen,
        onPress: (cx) =>
          this.focus.activateTarget({ kind: 'legend' }, 'pointer', cx, {
            stopId: 'shell:rail-actions',
            memberId: LEGEND_MARK_ID,
          }),
        onOutsidePress: () => {
          const wasOpen = this.legendOpen;
          this.legendOpen = false;
          return wasOpen;
        },
      },
    });
    // Without its mark the card is gone, and Esc must not wait for it.
    if (!showsLegendMark(shellProps)) this.legendOpen = false;
    return renderWorkspaceShell({
      placeSky: this.skies.present(
        this.nav.reducedMotion,
        snapshot,
        this.nav.camera.tab === 'factories'
          ? { tab: 'factories', factoryId: frame.currentFactory?.id ?? null }
          : this.nav.camera,
        this.backgrounds.value,
        this.viewportWidth,
        this.viewportHeight,
        factoryLooks,
      ),
      shellProps,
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
      focusHint: this.explorer.minimap.hint(this.focus.hintLine(), focusedMemberId),
      modalZone,
      ...(buildHudOverlay !== undefined ? { buildHudOverlay } : {}),
      onInspectorMouseDown: (e, cx) => this.onRootMouseDown(e, cx),
    })
      .id('simian-space-root')
      .key_context(FOCUS_KEY_CONTEXT)
      .tab_index(0)
      .when(rootHandle !== null, (el) => (rootHandle ? el.track_focus(rootHandle) : el))
      .on_action(ACTION_FOCUS_NEXT, (_e, cx) => this.onTab('next', cx))
      .on_action(ACTION_FOCUS_PREV, (_e, cx) => this.onTab('prev', cx))
      .on_action(ACTION_ESCAPE, (_e, cx) => {
        if (this.live.factorySettings.provisioning.confirm !== null) {
          this.live.factorySettings.cancelRepositorySetup(cx);
          return;
        }
        // What lies on top of the map closes first, in a narrow window the panel as well. Then its
        // question goes, then the choice on it.
        if (this.legendOpen) {
          this.setLegend(false, cx);
          return;
        }
        if (this.explorer.minimap.fold(cx)) {
          this.focus.settle();
          return;
        }
        // The choice itself is asked, as the last picture may be from before it.
        const asked = drawnScan(frame.modePresentation, this.nav.scan, frame.scanGaps);
        const isCovered = frame.budget.narrowWindow && this.nav.selection.kind !== 'none';
        if (this.explorer.onMap && !isCovered && lensQuestion(asked, true) !== null) {
          cx.stop_propagation();
          this.dispatch({ type: 'select-scan', scan: 'activity' }, cx);
          return;
        }
        if (
          (activeTab === 'universe' || activeTab === 'tree') &&
          this.nav.selection.kind === 'none' &&
          this.explorer.dismiss(cx)
        )
          return;
        this.focus.handleEscapeAction(cx);
      })
      .on_mouse_down('left', (e, cx) => this.onRootMouseDown(e, cx))
      .when(activeTab === 'tree', (el) =>
        this.pointer.trackTreeRelease(el, (action, cx) => this.dispatch(action, cx)),
      )
      .on_key_down((e, cx) => {
        clearClickGesture();
        const isNewActivation = this.focus.isNewActivation(e);
        if (this.live.factorySettings.provisioning.confirm !== null) {
          if (e.keystroke === ESCAPE_KEY) this.live.factorySettings.cancelRepositorySetup(cx);
          // A text field that kept the keys gets its letters only when the page lets them pass.
          else if (this.focus.hasKeys()) cx.stop_propagation();
          this.focus.takeKey(e);
          if (!isNewActivation) this.live.factorySettings.provisioning.dropCreate();
          else if (!this.focus.isUnsureKey(e) && this.focus.hasKeys())
            this.live.factorySettings.pressConfirmRing(
              shownConfirmRing(this.live.factorySettings.provisioning),
              cx,
            );
          return;
        }
        if (this.focus.isTakenKey(e)) {
          cx.stop_propagation();
          return;
        }
        this.focus.handleKeyDown(e, cx);
      })
      .on_key_up((e) => this.focus.handleKeyUp(e))
      .on_size_change((size, cx) => this.handleResize(size.width, size.height, cx));
  }
}

function isSection(cam: ReturnType<typeof cameraFields>, section: 'components' | 'about'): boolean {
  return cam.tab === 'settings' && cam.settingsSection === section;
}

import { h_flex, InputState, v_flex } from 'gpui-base';
import type { AsyncContext, Context, FocusHandle, KeyEvent, NativeElement } from 'gpui-kit';
import { div, image, View } from 'gpui-kit';
import { checking, closeOverlay, window as herdrWindow, openOverlay, props, run } from 'herdr';
import { readHerdrInput } from './io/herdr.ts';
import { buildDemoSnapshot } from './model/demo.ts';
import { defaultCollapsedPhases, firstDecisionStationId } from './model/factory.ts';
import { buildLiveSnapshot } from './model/live.ts';
import type { SnapshotIndex } from './model/select.ts';
import { activeFactory, indexSnapshot, sameLiveInput } from './model/select.ts';
import type {
  Body,
  EventFilter,
  LiveInput,
  NavSnapshot,
  ScanMode,
  SelectionTarget,
  SpacesPlusSnapshot,
  TopTab,
  UniverseScale,
} from './model/types.ts';
import { renderFactoryCanvas } from './ui/factory.ts';
import { renderInspector } from './ui/inspector.ts';
import { renderBottomBar, renderLeftRail, renderTopBar } from './ui/shell.ts';
import { renderAgentsTab, renderEventsTab } from './ui/tabs.ts';
import { ART, uiTokens } from './ui/theme.ts';
import { renderUniverseCanvas } from './ui/universe.ts';

const SKY_ASPECT = 1920 / 1080;
const EMPTY_PHASE_SET: ReadonlySet<string> = new Set();

interface ParsedProps {
  demo: boolean;
  overlay: string | null;
  initialTab: TopTab | null;
  initialScale: UniverseScale | null;
}

function readModProps(): ParsedProps {
  const raw: unknown = props();
  if (typeof raw !== 'object' || raw === null) {
    return { demo: false, overlay: null, initialTab: null, initialScale: null };
  }
  const rec = raw as Record<string, unknown>;
  const demo = rec.demo === true;
  const overlay = typeof rec.overlay === 'string' && rec.overlay.length > 0 ? rec.overlay : null;
  const tabRaw = rec.tab;
  const initialTab: TopTab | null =
    tabRaw === 'universe' || tabRaw === 'factories' || tabRaw === 'agents' || tabRaw === 'events'
      ? tabRaw
      : null;
  const scaleRaw = rec.scale;
  const initialScale: UniverseScale | null =
    scaleRaw === 'all' || scaleRaw === 'universe'
      ? 'all'
      : scaleRaw === 'galaxy' || scaleRaw === 'system' || scaleRaw === 'planet'
        ? scaleRaw
        : null;
  return { demo, overlay, initialTab, initialScale };
}

export default class SpacesPlus extends View {
  private focusHandle: FocusHandle | null = null;
  private laneSearchInput: InputState | null = null;
  private laneFilter = '';
  private demoMode = false;
  private tab: TopTab = 'universe';
  private scale: UniverseScale = 'all';
  private scan: ScanMode = 'activity';
  private machineId: string | null = null;
  private systemId: string | null = null;
  private planetId: string | null = null;
  private factoryId: string | null = null;
  private selection: SelectionTarget = { kind: 'none' };
  private familyEpicNumber: number | null = null;
  private eventFilter: EventFilter = 'all';
  private replayEventId: string | null = null;
  private reducedMotion = false;
  private collapsedPhasesByFactory = new Map<string, Set<string>>();
  private history: NavSnapshot[] = [];
  private viewportWidth = 1600;
  private viewportHeight = 960;
  private nowMs = Date.now();
  private cachedLiveInput: LiveInput | null = null;
  private cachedLiveSnapshot: SpacesPlusSnapshot | null = null;
  private cachedLiveIndex: SnapshotIndex | null = null;
  private cachedDemoSnapshot: SpacesPlusSnapshot | null = null;
  private cachedDemoIndex: SnapshotIndex | null = null;

  override init(_props: unknown, cx: AsyncContext): void {
    const parsed = readModProps();
    this.demoMode = parsed.demo;
    if (parsed.initialTab) {
      this.tab = parsed.initialTab;
    }
    if (parsed.initialScale) {
      this.scale = parsed.initialScale;
    }
    this.focusHandle = cx.focus_handle();
    if (!checking() && parsed.overlay !== null) {
      this.focusHandle.focus();
    }

    this.laneSearchInput = InputState.new({ placeholder: 'Filter cards by #, title, or wait...' });
    this.laneSearchInput.on('change', (_e, innerCx) => {
      this.laneFilter = this.laneSearchInput?.value() ?? '';
      innerCx.notify();
    });

    if (!checking()) {
      cx.timer.every(15_000, (tickCx) => {
        if (herdrWindow()?.visible === false) return;
        this.nowMs = Date.now();
        tickCx.notify();
      });
    }
  }

  private currentData(): { snapshot: SpacesPlusSnapshot; index: SnapshotIndex } {
    if (this.demoMode) {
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
    this.cachedLiveInput = input;
    this.cachedLiveSnapshot = nextLive;
    this.cachedLiveIndex = nextIndex;
    return { snapshot: nextLive, index: nextIndex };
  }

  private canRunLiveActions(): boolean {
    return !this.demoMode && this.replayEventId === null;
  }

  private switchTab(nextTab: TopTab, cx: Context): void {
    if (this.tab === nextTab) return;
    this.pushHistory();
    this.tab = nextTab;
    this.selection = { kind: 'none' };
    cx.notify();
  }

  private pushHistory(): void {
    this.history.push({
      tab: this.tab,
      scale: this.scale,
      machineId: this.machineId,
      systemId: this.systemId,
      planetId: this.planetId,
      factoryId: this.factoryId,
      selection: this.selection,
      familyEpicNumber: this.familyEpicNumber,
    });
    if (this.history.length > 40) {
      this.history.shift();
    }
  }

  private popHistory(cx: Context): void {
    const prev = this.history.pop();
    if (!prev) return;
    this.tab = prev.tab;
    this.scale = prev.scale;
    this.machineId = prev.machineId;
    this.systemId = prev.systemId;
    this.planetId = prev.planetId;
    this.factoryId = prev.factoryId;
    this.selection = prev.selection;
    this.familyEpicNumber = prev.familyEpicNumber;
    cx.notify();
  }

  private stepPeer(delta: number, index: SnapshotIndex, cx: Context): void {
    const current = this.planetId !== null ? index.bodyById.get(this.planetId) : undefined;
    if (!current) return;
    const peers =
      current.role === 'planet'
        ? (index.peersBySystem.get(current.systemId) ?? [])
        : current.parentId !== null
          ? (index.moonsByParent.get(current.parentId) ?? [])
          : [];
    if (peers.length <= 1) return;
    const idx = peers.findIndex((p) => p.id === current.id);
    if (idx < 0) return;
    const nextIdx = (idx + delta + peers.length) % peers.length;
    const next = peers[nextIdx];
    if (!next) return;
    this.planetId = next.id;
    this.selection = { kind: 'body', bodyId: next.id };
    cx.notify();
  }

  private handleKeyDown(event: KeyEvent, index: SnapshotIndex, cx: Context): void {
    if (!this.focusHandle?.is_focused()) {
      if (event.key === 'escape') {
        this.laneSearchInput?.blur();
        this.focusHandle?.focus();
        cx.stop_propagation();
      }
      return;
    }

    if (event.key === 'escape') {
      if (this.replayEventId !== null) {
        this.replayEventId = null;
        cx.notify();
        return;
      }
      if (this.selection.kind !== 'none') {
        this.selection = { kind: 'none' };
        cx.notify();
        return;
      }
      const overlayId = readModProps().overlay;
      if (overlayId) {
        closeOverlay(overlayId);
      }
      return;
    }

    if (event.key === 'backspace' && this.history.length > 0) {
      this.popHistory(cx);
      return;
    }

    if (event.key === '1') {
      this.switchTab('universe', cx);
    } else if (event.key === '2') {
      this.switchTab('factories', cx);
    } else if (event.key === '3') {
      this.switchTab('agents', cx);
    } else if (event.key === '4') {
      this.switchTab('events', cx);
    } else if (event.key === 'm') {
      this.reducedMotion = !this.reducedMotion;
      cx.notify();
    } else if (event.key === '[' && this.scale === 'planet') {
      this.stepPeer(-1, index, cx);
    } else if (event.key === ']' && this.scale === 'planet') {
      this.stepPeer(1, index, cx);
    }
  }

  private openAssistWindow(body: Body): void {
    openOverlay({
      kind: 'window',
      key: `spaces-plus-assist-${body.address}`,
      width: 780,
      height: 520,
      layout: {
        type: 'column',
        children: [
          {
            type: 'block',
            size: { px: 32 },
            content: { mod: 'peek', props: { terminal: body.address } },
          },
          {
            type: 'block',
            content: { terminal: body.address },
          },
        ],
      },
    });
  }

  override render(): NativeElement {
    const t = uiTokens();
    const parsed = readModProps();
    const { snapshot, index } = this.currentData();

    const currentFactory = activeFactory(snapshot, index, this.factoryId);
    let collapsedPhases: ReadonlySet<string> = EMPTY_PHASE_SET;
    if (currentFactory !== null) {
      let set = this.collapsedPhasesByFactory.get(currentFactory.id);
      if (set === undefined) {
        set = defaultCollapsedPhases(currentFactory);
        this.collapsedPhasesByFactory.set(currentFactory.id, set);
      }
      collapsedPhases = set;
    }

    const isReplay = this.replayEventId !== null;
    const narrowWindow = this.viewportWidth < 960;

    const skyW = Math.max(this.viewportWidth, Math.ceil(this.viewportHeight * SKY_ASPECT));
    const skyH = Math.max(this.viewportHeight, Math.ceil(this.viewportWidth / SKY_ASPECT));
    const skyLeft = Math.round((this.viewportWidth - skyW) / 2);
    const skyTop = Math.round((this.viewportHeight - skyH) / 2);

    const universeHandlers = {
      onSelectMachine: (machineId: string, cx: Context) => {
        this.machineId = machineId;
        this.selection = { kind: 'machine', machineId };
        cx.notify();
      },
      onZoomMachine: (machineId: string, cx: Context) => {
        this.pushHistory();
        this.tab = 'universe';
        this.machineId = machineId;
        this.scale = 'galaxy';
        this.selection = { kind: 'none' };
        cx.notify();
      },
      onSelectSystem: (systemId: string, cx: Context) => {
        this.systemId = systemId;
        this.selection = { kind: 'system', systemId };
        cx.notify();
      },
      onZoomSystem: (systemId: string, cx: Context) => {
        const sys = index.systemById.get(systemId);
        this.pushHistory();
        this.tab = 'universe';
        this.machineId = sys?.machineId ?? this.machineId;
        this.systemId = systemId;
        this.scale = 'system';
        this.selection = { kind: 'none' };
        cx.notify();
      },
      onSelectPlanet: (bodyId: string, cx: Context) => {
        this.selection = { kind: 'body', bodyId };
        cx.notify();
      },
      onZoomPlanet: (bodyId: string, cx: Context) => {
        const p = index.bodyById.get(bodyId);
        this.pushHistory();
        this.tab = 'universe';
        if (p) {
          this.machineId = p.machineId;
          this.systemId = p.systemId;
        }
        this.planetId = bodyId;
        this.scale = 'planet';
        this.selection = { kind: 'body', bodyId };
        cx.notify();
      },
      onSelectExchange: (exchangeId: string, cx: Context) => {
        this.selection = { kind: 'exchange', exchangeId };
        cx.notify();
      },
      onSelectWorkstation: (workstationId: string, cx: Context) => {
        this.selection = { kind: 'workstation', workstationId };
        cx.notify();
      },
      onJumpToIssue: (factoryId: string, cardNumber: number, cx: Context) => {
        const fac = index.factoryById.get(factoryId);
        const fIdx = index.factoryIndexById.get(factoryId);
        const card = fIdx?.cardByNumber.get(cardNumber);
        if (!(fac && card)) return;
        this.pushHistory();
        this.tab = 'factories';
        this.factoryId = fac.id;
        this.selection = { kind: 'card', factoryId: fac.id, cardId: card.id, fromStationId: null };
        cx.notify();
      },
    };

    const factoryHandlers = {
      onSelectStation: (factoryId: string, stationId: string, cx: Context) => {
        this.factoryId = factoryId;
        this.selection = { kind: 'station', factoryId, stationId };
        cx.notify();
      },
      onSelectUnclassified: (factoryId: string, cx: Context) => {
        this.factoryId = factoryId;
        this.selection = { kind: 'unclassified', factoryId };
        cx.notify();
      },
      onSelectIssue: (
        factoryId: string,
        cardId: string,
        fromStationId: string | null,
        cx: Context,
      ) => {
        this.pushHistory();
        this.factoryId = factoryId;
        this.selection = { kind: 'card', factoryId, cardId, fromStationId };
        cx.notify();
      },
      onTogglePhase: (phaseId: string, cx: Context) => {
        if (currentFactory === null) return;
        let set = this.collapsedPhasesByFactory.get(currentFactory.id);
        if (set === undefined) {
          set = defaultCollapsedPhases(currentFactory);
          this.collapsedPhasesByFactory.set(currentFactory.id, set);
        }
        if (set.has(phaseId)) {
          set.delete(phaseId);
        } else {
          set.add(phaseId);
        }
        cx.notify();
      },
      onClearFamily: (cx: Context) => {
        this.familyEpicNumber = null;
        cx.notify();
      },
    };

    const shellHandlers = {
      onSelectTab: (tab: TopTab, cx: Context) => this.switchTab(tab, cx),
      onSelectScan: (scan: ScanMode, cx: Context) => {
        this.scan = scan;
        cx.notify();
      },
      onBack: (cx: Context) => this.popHistory(cx),
      onCrumbUniverse: (cx: Context) => {
        this.pushHistory();
        this.scale = 'all';
        this.selection = { kind: 'none' };
        cx.notify();
      },
      onCrumbMachine: (machineId: string, cx: Context) => {
        this.pushHistory();
        this.machineId = machineId;
        this.scale = 'galaxy';
        this.selection = { kind: 'none' };
        cx.notify();
      },
      onCrumbSystem: (systemId: string, cx: Context) => {
        this.pushHistory();
        this.machineId = index.systemById.get(systemId)?.machineId ?? null;
        this.systemId = systemId;
        this.scale = 'system';
        this.selection = { kind: 'none' };
        cx.notify();
      },
      onOpenNeedsYou: (cx: Context) => {
        this.selection =
          this.selection.kind === 'attention' ? { kind: 'none' } : { kind: 'attention' };
        cx.notify();
      },
      onOpenFactoryDecisions: (cx: Context) => {
        const fac = currentFactory;
        if (!fac) return;
        const decisionStationId = firstDecisionStationId(fac);
        this.pushHistory();
        this.tab = 'factories';
        this.factoryId = fac.id;
        this.selection =
          decisionStationId !== null
            ? { kind: 'station', factoryId: fac.id, stationId: decisionStationId }
            : { kind: 'none' };
        cx.notify();
      },
      onToggleDemo: (cx: Context) => {
        this.demoMode = !this.demoMode;
        this.scale = 'all';
        this.selection = { kind: 'none' };
        this.familyEpicNumber = null;
        this.replayEventId = null;
        this.history = [];
        this.collapsedPhasesByFactory.clear();
        cx.notify();
      },
      onCloseOverlay: (_cx: Context) => {
        if (parsed.overlay) closeOverlay(parsed.overlay);
      },
      onPeerPrev: (cx: Context) => this.stepPeer(-1, index, cx),
      onPeerNext: (cx: Context) => this.stepPeer(1, index, cx),
      onSelectFactory: (factoryId: string, cx: Context) => {
        this.factoryId = factoryId;
        this.selection = { kind: 'none' };
        cx.notify();
      },
      onSelectReplayEvent: (eventId: string, cx: Context) => {
        this.replayEventId = this.replayEventId === eventId ? null : eventId;
        this.selection = { kind: 'event', eventId };
        cx.notify();
      },
      onReturnToLive: (cx: Context) => {
        this.replayEventId = null;
        cx.notify();
      },
      onToggleReducedMotion: (cx: Context) => {
        this.reducedMotion = !this.reducedMotion;
        cx.notify();
      },
    };

    const inspectorHandlers = {
      onCloseInspector: (cx: Context) => {
        this.selection = { kind: 'none' };
        cx.notify();
      },
      onZoomMachine: universeHandlers.onZoomMachine,
      onZoomSystem: universeHandlers.onZoomSystem,
      onZoomPlanet: universeHandlers.onZoomPlanet,
      onSelectPlanet: universeHandlers.onSelectPlanet,
      onSelectExchange: universeHandlers.onSelectExchange,
      onSelectWorkstation: universeHandlers.onSelectWorkstation,
      onSelectIssue: factoryHandlers.onSelectIssue,
      onSelectStation: factoryHandlers.onSelectStation,
      onJumpToIssue: universeHandlers.onJumpToIssue,
      onShowFamily: (epicNumber: number, cx: Context) => {
        this.familyEpicNumber = this.familyEpicNumber === epicNumber ? null : epicNumber;
        cx.notify();
      },
      onPeekAgent: (body: Body, _cx: Context) => {
        if (!this.canRunLiveActions()) return;
        if (parsed.overlay) closeOverlay(parsed.overlay);
        run('terminal.peek', { terminal: body.address });
      },
      onAssistAgent: (body: Body, _cx: Context) => {
        if (!this.canRunLiveActions()) return;
        if (parsed.overlay) closeOverlay(parsed.overlay);
        this.openAssistWindow(body);
      },
      onFocusAgent: (body: Body, _cx: Context) => {
        if (!this.canRunLiveActions()) return;
        if (parsed.overlay) closeOverlay(parsed.overlay);
        if (body.paneId) {
          run('agent.focus', { terminal: body.address });
        } else {
          run('terminal.peek', { terminal: body.address });
        }
      },
      onTogglePinAgent: (body: Body, cx: Context) => {
        if (!this.canRunLiveActions() || body.pinned === null) return;
        run('terminal.pin', { terminal: body.address, pinned: !body.pinned });
        cx.notify();
      },
      onOpenExternalUrl: (url: string, cx: Context) => {
        if (!this.canRunLiveActions()) return;
        cx.open_url(url);
      },
    };

    const secondaryHandlers = {
      onSelectPlanet: universeHandlers.onSelectPlanet,
      onZoomPlanet: universeHandlers.onZoomPlanet,
      onSelectEvent: (eventId: string, cx: Context) => {
        this.selection = { kind: 'event', eventId };
        cx.notify();
      },
      onFilterEventKind: (kind: EventFilter, cx: Context) => {
        this.eventFilter = kind;
        cx.notify();
      },
    };

    const shellProps = {
      t,
      snapshot,
      index,
      tab: this.tab,
      scale: this.scale,
      scan: this.scan,
      machineId: this.machineId,
      systemId: this.systemId,
      planetId: this.planetId,
      factoryId: currentFactory?.id ?? null,
      canGoBack: this.history.length > 0,
      isOverlay: parsed.overlay !== null,
      narrowWindow,
      inspectorOpen: this.selection.kind !== 'none',
      replayEventId: this.replayEventId,
      reducedMotion: this.reducedMotion,
      nowMs: this.nowMs,
      handlers: shellHandlers,
    };

    const inspectorOpen = this.selection.kind !== 'none';
    const railWidth = narrowWindow ? 196 : 232;
    const inspectorWidth = inspectorOpen && !narrowWindow ? 372 : 0;
    const canvasWidth = Math.max(320, this.viewportWidth - railWidth - inspectorWidth);
    const canvasHeight = Math.max(240, this.viewportHeight - 46 - 38);
    const isZoomedPlanet =
      this.scale === 'planet' &&
      this.selection.kind === 'body' &&
      this.selection.bodyId === this.planetId;

    const mainCanvas: NativeElement =
      this.tab === 'universe'
        ? renderUniverseCanvas({
            canvasWidth,
            canvasHeight,
            t,
            snapshot,
            index,
            scale: this.scale,
            scan: this.scan,
            machineId: this.machineId,
            systemId: this.systemId,
            planetId: this.planetId,
            selection: this.selection,
            reducedMotion: this.reducedMotion,
            nowMs: this.nowMs,
            handlers: universeHandlers,
          })
        : this.tab === 'factories'
          ? renderFactoryCanvas({
              t,
              factory: currentFactory,
              index,
              selection: this.selection,
              collapsedPhases,
              familyEpicNumber: this.familyEpicNumber,
              nowMs: this.nowMs,
              handlers: factoryHandlers,
            })
          : this.tab === 'agents'
            ? renderAgentsTab(t, index, this.selection, this.nowMs, secondaryHandlers)
            : renderEventsTab(
                t,
                index,
                this.selection,
                this.eventFilter,
                this.nowMs,
                secondaryHandlers,
              );

    const inspector =
      this.laneSearchInput !== null
        ? renderInspector({
            t,
            snapshot,
            index,
            selection: this.selection,
            isReplay,
            isZoomed: isZoomedPlanet,
            nowMs: this.nowMs,
            laneFilter: this.laneFilter,
            laneSearchInput: this.laneSearchInput,
            familyEpicNumber: this.familyEpicNumber,
            handlers: inspectorHandlers,
          })
        : null;

    return (
      div()
        .id('spaces-plus-root')
        .relative()
        .size_full()
        .overflow_hidden()
        .bg(t.canvasBg)
        .border(1)
        .border_color(t.borderStrong)
        .when(this.focusHandle !== null, (el) =>
          this.focusHandle ? el.track_focus(this.focusHandle) : el,
        )
        .on_key_down((e, cx) => this.handleKeyDown(e, index, cx))
        .on_size_change((size, cx) => {
          const nextW = Math.round(size.width);
          const nextH = Math.round(size.height);
          if (
            nextW > 0 &&
            nextH > 0 &&
            (nextW !== this.viewportWidth || nextH !== this.viewportHeight)
          ) {
            this.viewportWidth = nextW;
            this.viewportHeight = nextH;
            cx.notify();
          }
        })
        // Full-bleed dark stellar sky background scaled to cover with zero letterboxing
        .child(image(ART.sky).absolute().left(skyLeft).top(skyTop).w(skyW).h(skyH))
        // Subtle vignette tint to guarantee warm-text legibility
        .child(div().absolute().inset_0().bg('#05081255'))
        // Foreground shell: top bar, middle (left rail + canvas + right inspector), bottom timeline
        .child(
          v_flex()
            .relative()
            .size_full()
            .child(renderTopBar(shellProps))
            .child(
              h_flex()
                .w_full()
                .flex_1()
                .min_h(0)
                .items_stretch()
                .relative()
                .child(renderLeftRail(shellProps))
                .child(v_flex().flex_1().min_w(0).h_full().child(mainCanvas))
                .when(inspector !== null, (el) =>
                  inspector
                    ? el.child(
                        narrowWindow
                          ? div()
                              .absolute()
                              .top(0)
                              .bottom(0)
                              .right(0)
                              .w(372)
                              .bg(t.panelDenseBg)
                              .child(inspector)
                          : inspector,
                      )
                    : el,
                ),
            )
            .child(renderBottomBar(shellProps)),
        )
    );
  }
}

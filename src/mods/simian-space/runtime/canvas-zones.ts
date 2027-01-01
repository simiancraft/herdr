import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import type { AboutOpenError } from '../model/about.ts';
import { attentionTerminalAction, bodyActions, externalUrlAction } from '../model/actions.ts';
import type { ActivityRange } from '../model/activity/types.ts';
import { placesOf } from '../model/agent-places.ts';
import { orderedMoons } from '../model/body/moon-rings.ts';
import type { FactoryLoadState } from '../model/factory/load.ts';
import type { ResolvedFactoryLook } from '../model/factory/looks.ts';
import type { AgentUsageStatusInput } from '../model/format/usage.ts';
import { INSPECTOR_W } from '../model/geometry.ts';
import { eventsModePresentation, shellModePresentation } from '../model/mode.ts';
import { DEFAULT_SETTINGS_SECTION } from '../model/nav/settings.ts';
import type { NavState } from '../model/nav/state.ts';
import {
  cameraFields,
  canNavigateBack,
  collapsedPhasesFor,
  systemFromTree,
} from '../model/nav/state.ts';
import { isHostUnavailable } from '../model/select/availability.ts';
import { peersOf } from '../model/select/planet-steps.ts';
import { activeFactory, showsFactoryOverview } from '../model/select/selection.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { Body, Factory, SimianSpaceSnapshot } from '../model/types.ts';
import { SPACE, type UiTokens, uiTokens } from '../ui/tokens.ts';
import { renderAgentsTab } from '../views/agents/index.ts';
import { renderAgentStrip } from '../views/agents/parts/agent-strip.ts';
import { renderAgentTiles } from '../views/agents/parts/agent-tiles.ts';
import type { AgentRosterView } from '../views/agents/roster-view.ts';
import type { PlaceHandlers } from '../views/atlas/door.ts';
import { renderActivity } from '../views/events/activity/screen.ts';
import { renderEventsScreen, renderEventsTab } from '../views/events/index.ts';
import { renderFactoryCanvas } from '../views/factory/index.ts';
import { renderFactoryOverview } from '../views/factory/parts/overview.ts';
import { readout } from '../views/flow/readouts.ts';
import { renderInspector } from '../views/inspector/index.ts';
import { renderSettingsScreen } from '../views/settings/index.ts';
import { renderBackgrounds } from '../views/settings/sections/backgrounds.ts';
import { renderSettingsDataSection } from '../views/settings/sections/data.ts';
import type { renderWorkspaceShell } from '../views/shell/index.ts';
import { computeCanvasBudget, MAP_RAIL_W } from '../views/shell/layout.ts';
import { renderUniverseCanvas } from '../views/universe/index.ts';
import type { PlanetScreen } from '../views/universe/planet/types.ts';
import type { ActivityController } from './activity-controller.ts';
import type { ActivityReading } from './activity-record.ts';
import type { AgentWorlds } from './agent-worlds.ts';
import type { BackgroundSettings } from './backgrounds.ts';
import type { ComponentsLoader } from './components-loader.ts';
import type { Explorer } from './explorer.ts';
import type { FactoryLife } from './factory-life.ts';
import type { FactoryLooksController } from './factory-looks.ts';
import { createFactoryLooksRegistrationAdapter } from './factory-looks-view.ts';
import type { FactorySettings } from './factory-settings.ts';
import type { PlanetRecords } from './planet-records.ts';
import { renderRegistration } from './registration-view.ts';
import type { ScriptLoads } from './script-loads.ts';
import type { SnapshotStore } from './snapshot-store.ts';
import type { SystemDayView } from './system-day.ts';
import type { ViewHandles } from './view-handles.ts';

type ShellProps = Parameters<typeof renderWorkspaceShell>[0]['shellProps'];

interface FactoryViewState {
  readonly loadState: FactoryLoadState;
  readonly configNotice: string | null;
  readonly cacheNotice: string | null;
}

interface FrameContext {
  t: UiTokens;
  nav: NavState;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  currentFactory: Factory | null;
  factoryState: FactoryViewState;
  expandedSet: ReadonlySet<string>;
  modePresentation: ReturnType<typeof shellModePresentation>;
  eventsPresentation: ReturnType<typeof eventsModePresentation>;
  budget: ReturnType<typeof computeCanvasBudget>;
  /** The space beside the rail; the shell's 320 px planning minimum can exceed it. */
  physicalWidth: number;
  nowMs: number;
}

interface ActiveZoneHandlers {
  universe: Parameters<typeof renderUniverseCanvas>[0]['handlers'] & PlaceHandlers;
  factory: Parameters<typeof renderFactoryCanvas>[0]['handlers'];
  secondary: Parameters<typeof renderAgentsTab>[0]['handlers'] &
    Parameters<typeof renderEventsTab>[0]['handlers'];
  inspector: Parameters<typeof renderInspector>[0]['handlers'];
  shell: ShellProps['handlers'];
  settings: {
    readonly onGuide?: (
      link: import('../model/guide.ts').GuideLink,
      enabled: boolean,
      cx: import('gpui-kit').Context,
    ) => void;
    readonly onSelectSection: Parameters<typeof renderSettingsScreen>[0]['onSelectSection'];
    readonly onOpenAboutLink: Parameters<typeof renderSettingsScreen>[0]['onOpenAboutLink'];
  };
}

/** Derives the shared per-render frame context consumed by shell, canvas, and inspector zones. */
export function buildFrameContext(params: {
  nav: NavState;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  factoryState: FactoryViewState;
  viewportWidth: number;
  viewportHeight: number;
  nowMs: number;
}): FrameContext {
  const { nav, snapshot, index, factoryState, viewportWidth, viewportHeight, nowMs } = params;
  const cam = cameraFields(nav.camera);
  const budget = computeCanvasBudget(
    viewportWidth,
    viewportHeight,
    nav.selection.kind !== 'none',
    INSPECTOR_W,
    cam.tab === 'universe' || (cam.tab === 'tree' && nav.selection.kind !== 'none'),
  );
  const physicalWidth = Math.max(0, viewportWidth - budget.railWidth - budget.inspectorWidth);
  if (cam.tab === 'agents') budget.canvasWidth = physicalWidth;
  return {
    t: uiTokens(),
    nav,
    snapshot,
    index,
    currentFactory: activeFactory(snapshot, index, cam.factoryId),
    factoryState,
    expandedSet: new Set(nav.expandedLists),
    modePresentation: shellModePresentation(snapshot.mode),
    eventsPresentation: eventsModePresentation(snapshot.mode, {
      hasUnknownStatus: index.hasUnknownStatus,
    }),
    budget,
    physicalWidth,
    nowMs,
  };
}

/** Builds the shell chrome props for the active frame. */
export function buildShellProps(
  frame: FrameContext,
  options: {
    isOverlay: boolean;
    focusedMemberId: string | null;
    factoryLooks?: ReadonlyMap<string, ResolvedFactoryLook> | undefined;
    handlers: ActiveZoneHandlers['shell'];
    legend?: ShellProps['legend'];
  },
): ShellProps {
  const cam = cameraFields(frame.nav.camera);
  const inspectorOpen = frame.nav.selection.kind !== 'none';
  return {
    t: frame.t,
    snapshot: frame.snapshot,
    index: frame.index,
    tab: cam.tab,
    systemFromTree: systemFromTree(frame.nav),
    scale: cam.scale,
    scan: frame.nav.scan,
    machineId: cam.machineId,
    systemId: cam.systemId,
    planetId: cam.planetId,
    factoryId: frame.currentFactory?.id ?? null,
    factoryOpen: cam.factoryId !== null,
    ...(options.factoryLooks !== undefined ? { factoryLooks: options.factoryLooks } : {}),
    settingsSection: cam.settingsSection,
    canGoBack: canNavigateBack(frame.nav),
    isOverlay: options.isOverlay,
    narrowWindow: frame.budget.narrowWindow,
    headerRoom: frame.budget.headerRoom,
    compactMap: frame.budget.railWidth === MAP_RAIL_W,
    windowWidth: frame.budget.windowWidth,
    inspectorOpen,
    replayEventId: frame.nav.replayEventId,
    reducedMotion: frame.nav.reducedMotion,
    modePresentation: frame.modePresentation,
    focusedMemberId: options.focusedMemberId,
    nowMs: frame.nowMs,
    handlers: options.handlers,
    legend: options.legend,
  };
}

/** Dispatches the active screen canvas zone for the current top-level tab. */
export function renderActiveCanvasZone(
  frame: FrameContext,
  deps: {
    backgrounds?: BackgroundSettings;
    factorySettings?: FactorySettings;
    factoryLooksController?: FactoryLooksController;
    factoryLooks?: ReadonlyMap<string, ResolvedFactoryLook> | undefined;
    factorySkySlots?: ReadonlyMap<number, string> | undefined;
    factorySkies?: ReadonlyMap<string, string> | undefined;
    focusedMemberId?: string | null;
    focusedAgentId: string | null;
    rememberedAgentId: string | null;
    browseAgent: (id: string) => void;
    aboutOpenError?: AboutOpenError | null;
    agentUsageStatus?: AgentUsageStatusInput;
    onToggleAgentUsage?: (next: boolean) => void;
    onRetrySaveAgentUsage?: (cx: import('gpui-kit').Context) => void;
    loads: ScriptLoads;
    onMeasureMemory: (cx: import('gpui-kit').Context) => void;
    handles: ViewHandles;
    snapshots: SnapshotStore;
    explorer?: Explorer;
    life: FactoryLife;
    agentWorlds?: AgentWorlds;
    agentsView?: AgentRosterView;
    activity: ActivityController;
    readActivity: (range: ActivityRange) => ActivityReading;
    components: ComponentsLoader;
    systemDay?: SystemDayView;
    planetRecords?: PlanetRecords;
    handlers: ActiveZoneHandlers;
  },
): NativeElement {
  const { t, nav, snapshot, index, budget, nowMs } = frame;
  const cam = cameraFields(nav.camera);

  switch (cam.tab) {
    case 'tree':
    case 'universe': {
      const show = deps.explorer ? deps.explorer.render.bind(deps.explorer) : renderUniverseCanvas;
      const systemScene =
        cam.tab === 'universe' && cam.scale === 'system' && cam.systemId !== null
          ? deps.systemDay?.scene({
              snapshot,
              index,
              systemId: cam.systemId,
              selectedId: nav.selection.kind === 'body' ? nav.selection.bodyId : null,
              demo: nav.demoMode,
              nowMs,
              canvasHeight: budget.canvasHeight,
              provider: (body) => deps.agentWorlds?.identity(body).provider ?? '',
              reducedMotion: nav.reducedMotion,
            })
          : undefined;
      const band = systemScene
        ? deps.systemDay?.placeBand({
            t,
            band: systemScene.band,
            width: budget.canvasWidth,
            canvasHeight: budget.canvasHeight,
            onSelect: (bodyId, cx) => {
              deps.systemDay?.reveal(bodyId);
              deps.handlers.universe.onSelectPlanet(bodyId, cx);
            },
            onOpenData: deps.handlers.universe.onOpenDataSettings,
          })
        : undefined;
      return show({
        systemScene,
        band,
        planetScreen:
          cam.tab === 'universe' && cam.scale === 'planet'
            ? planetScreenOf(frame, deps)
            : undefined,
        terminalAction: (b: Body) =>
          bodyActions(b, snapshot.mode, nav.replayEventId !== null, isHostUnavailable(b, index))
            .terminal,
        openTerminal: deps.handlers.inspector.onOpenTerminal,
        focusAction: (b: Body) => bodyActions(b, snapshot.mode, nav.replayEventId !== null).focus,
        focusAgent: deps.handlers.inspector.onFocusAgent,
        miniFocus: deps.focusedMemberId ?? null,
        railWidth: budget.railWidth,
        layoutWidth: budget.canvasWidth + budget.inspectorWidth,
        overlayWidth: budget.narrowWindow && nav.selection.kind !== 'none' ? INSPECTOR_W : 0,
        canvasWidth: budget.canvasWidth,
        canvasHeight: budget.canvasHeight,
        expandedLists: frame.expandedSet,
        t,
        snapshot,
        index,
        scale: cam.scale,
        scan: nav.scan,
        machineId: cam.machineId,
        systemId: cam.systemId,
        planetId: cam.planetId,
        selection: nav.selection,
        reducedMotion: nav.reducedMotion,
        preferDirectoriesWhenEmpty: frame.modePresentation.preferDirectoriesWhenEmpty,
        nowMs,
        handlers: deps.handlers.universe,
        placeHandlers: deps.handlers.universe,
      });
    }
    case 'factories':
      if (
        !nav.demoMode &&
        deps.factorySettings &&
        (deps.factorySettings.registerState === 'failed' || !snapshot.factories.length)
      )
        return renderRegistration(
          t,
          deps.factorySettings,
          snapshot,
          deps.handles.boardUrlInput,
          deps.factorySkies,
          deps.handlers.shell.onToggleDemo,
          nowMs,
          (cx) => deps.handlers.settings.onSelectSection('factories', cx),
        );
      if (showsFactoryOverview(snapshot, cam.tab, null) && snapshot.factories.length > 0) {
        if (cam.factoryId !== null) return renderOpenedFactory(frame, deps, cam.factoryId);
        return renderFactoryOverview(
          t,
          snapshot.factories,
          nowMs,
          budget.canvasWidth,
          budget.canvasHeight,
          deps.focusedMemberId ?? null,
          deps.handlers.shell.onSelectFactory,
          deps.handlers.factory.onRetryFactory,
          (cx) => deps.handlers.settings.onSelectSection('factories', cx),
          deps.factorySkies,
          deps.handles.bandScroll,
          deps.factoryLooks,
        );
      }
      return renderFactoryZone(frame, deps);

    case 'agents': {
      const view = deps.agentsView;
      const renderFlow = view
        ? (body: Body, style: 'cell' | 'card') => {
            const data = view.flow(body);
            return readout(
              t,
              data,
              `flow-${style}${body.id}`,
              style,
              (range) => {
                view.range = range;
              },
              view.recordingNote,
            );
          }
        : undefined;
      const strip = {
        flow: renderFlow,
        anchorId:
          view?.layout === 'list'
            ? null
            : view?.stripAnchor(
                deps.focusedAgentId ??
                  (nav.selection.kind === 'body' ? nav.selection.bodyId : deps.rememberedAgentId),
              ),
        warningFor: view ? (body: Body) => view.flow(body).readFailure : undefined,
        motionOwner: deps.handles,
        worlds: deps.agentWorlds,
        t,
        index,
        selection: nav.selection,
        focusedBodyId: deps.focusedAgentId ?? null,
        nowMs,
        canvasWidth: budget.canvasWidth,
        canvasHeight: budget.canvasHeight,
        reducedMotion: nav.reducedMotion,
        rememberedBodyId: deps.rememberedAgentId,
        navigate: (id: string, inspect: boolean, cx: import('gpui-kit').Context) => {
          view?.followSelection();
          const row = placesOf(index).findIndex((place) => place.id === id && place.body);
          if (row < 0) return;
          deps.handles.agentsScroll?.scroll_to_item(row);
          if (inspect || nav.selection.kind === 'body') {
            deps.handlers.secondary.onClickAgentRow(id, cx);
          } else {
            deps.browseAgent(id);
            cx.notify();
          }
        },
      };
      if (view && view.layout !== 'tiles') {
        const ids = placesOf(index).map((place) => place.id);
        const selected = nav.selection.kind === 'body' ? nav.selection.bodyId : null;
        deps.handles.startAgentsList({ visit: view.visit, ids }, selected);
      }
      const { tileParts, tileScroll: tiles } = deps.handles;
      const stripZone =
        view?.layout === 'list'
          ? null
          : view?.layout === 'tiles' && tiles && renderFlow
            ? renderAgentTiles({
                ...strip,
                flow: (body, style) =>
                  tileParts.part(
                    `tile-flow-${body.id}`,
                    [t, view.flow(body), view.recordingNote],
                    () => renderFlow(body, style),
                  ),
                parts: tileParts,
                scroll: tiles,
                revision: view.revision,
                visit: view.visit,
              })
            : renderAgentStrip(strip);
      return renderAgentsTab({
        onDemo:
          snapshot.mode === 'live'
            ? (cx) => {
                deps.handlers.shell.onToggleDemo(cx);
                deps.handlers.shell.onSelectTab('agents', cx);
              }
            : undefined,
        flow: renderFlow,
        agentsView: deps.agentsView,
        focusedMemberId: deps.focusedMemberId ?? null,
        reducedMotion: nav.reducedMotion,
        worlds: deps.agentWorlds,
        stripZone,
        t,
        index,
        selection: nav.selection,
        focusedBodyId: deps.focusedAgentId,
        scrollHandle: deps.handles.agentsScroll,
        nowMs,
        handlers: deps.handlers.secondary,
        canvasWidth: budget.canvasWidth,
        canvasHeight: budget.canvasHeight,
      });
    }
    case 'settings': {
      const section = cam.settingsSection ?? DEFAULT_SETTINGS_SECTION;
      const componentsZone =
        section === 'components'
          ? deps.components.renderCanvas(
              nav.reducedMotion,
              budget.canvasWidth,
              deps.handles.settingsScroll,
            )
          : null;
      const dataZone =
        section === 'data'
          ? renderSettingsDataSection({
              scroll: deps.handles.settingsScroll,
              t,
              narrowWindow: budget.narrowWindow,
              focusedMemberId: deps.focusedMemberId ?? null,
              kitContext: deps.components.renderContext(nav.reducedMotion, budget.canvasWidth),
              snapshot,
              index,
              usageStatus: deps.agentUsageStatus ?? {
                enabled: snapshot.usage !== 'off',
                hasPolledWhenEnabled: false,
                polling: false,
                windowsMachineIds: new Set(),
              },
              onToggleEnabled: (next) => deps.onToggleAgentUsage?.(next),
              ...(deps.onRetrySaveAgentUsage !== undefined
                ? { onRetrySave: deps.onRetrySaveAgentUsage }
                : {}),
              loads: deps.loads.record,
              memory: deps.loads.memory,
              nowMs,
              onMeasureMemory: deps.onMeasureMemory,
              reveal: (focus, row) => deps.handles.revealInSettings(focus, row),
            })
          : null;
      return renderSettingsScreen({
        scroll: deps.handles.settingsScroll,
        t,
        guide:
          section === 'guide'
            ? {
                snapshot,
                nowMs,
                worlds: deps.agentWorlds,
                width: budget.canvasWidth,
                focus: deps.focusedMemberId,
                scroll: deps.handles.settingsScroll,
                reveal: (focus, row) => deps.handles.revealInSettings(focus, row),
                registered: deps.factorySettings?.guideCount,
                sky: deps.backgrounds?.value.universe,
                enabled: deps.agentUsageStatus?.enabled ?? snapshot.usage === 'on',
                flow: deps.agentsView ? (body) => deps.agentsView?.flow(body, '24h') : undefined,
                open: deps.handlers.settings.onGuide,
              }
            : undefined,
        activeSection: section,
        backgroundsZone:
          section === 'backgrounds' && deps.backgrounds
            ? renderBackgrounds(
                t,
                budget.canvasWidth,
                deps.backgrounds,
                nav.reducedMotion,
                deps.handlers.shell.onToggleReducedMotion,
                deps.handles.settingsScroll,
              )
            : null,
        canvasWidth: budget.canvasWidth,
        narrowWindow: budget.narrowWindow,
        focusedMemberId: deps.focusedMemberId ?? null,
        componentsZone,
        factoriesZone:
          section === 'factories' && deps.factorySettings
            ? renderRegistration(
                t,
                deps.factorySettings,
                snapshot,
                deps.handles.boardUrlInput,
                deps.factorySkies,
                deps.handlers.shell.onToggleDemo,
                nowMs,
                undefined,
                budget.canvasWidth,
                deps.handles.settingsScroll,
                deps.factoryLooksController && deps.factoryLooks
                  ? createFactoryLooksRegistrationAdapter({
                      mode: snapshot.mode,
                      controller: deps.factoryLooksController,
                      looks: deps.factoryLooks,
                      skySlotPaths: deps.factorySkySlots,
                      kitContext: deps.components.renderContext(
                        nav.reducedMotion,
                        budget.canvasWidth,
                      ),
                    })
                  : undefined,
              )
            : null,
        dataZone,
        aboutOpenError: deps.aboutOpenError ?? null,
        onSelectSection: deps.handlers.settings.onSelectSection,
        onOpenAboutLink: deps.handlers.settings.onOpenAboutLink,
      });
    }

    case 'events': {
      const { activity } = deps;
      const kit = activity.renderContext(nav.reducedMotion, frame.physicalWidth);
      return renderEventsScreen({
        t,
        kit,
        state: activity.state,
        refresh: activity.refresh,
        canvasHeight: budget.canvasHeight,
        latest: () =>
          renderEventsTab({
            t,
            index,
            selection: nav.selection,
            filterKind: nav.eventFilter,
            presentation: frame.eventsPresentation,
            nowMs,
            handlers: deps.handlers.secondary,
            canvasWidth: frame.physicalWidth,
          }),
        activity: (height) => renderActivityZone(frame, { ...deps, kit, height }),
      });
    }
  }
}

/** Renders the right-hand inspector zone when the lane search input is initialized. */
export function renderActiveInspectorZone(
  frame: FrameContext,
  deps: {
    handles: ViewHandles;
    snapshots: SnapshotStore;
    explorer?: Explorer;
    agentsView?: AgentRosterView;
    issue?: import('../model/factory/issue.ts').IssueReading | null;
    inspectorHandlers: ActiveZoneHandlers['inspector'];
  },
): NativeElement | null {
  if (deps.handles.laneSearchInput === null) return null;
  const { t, nav, snapshot, index, expandedSet, eventsPresentation, budget, nowMs } = frame;
  const cam = cameraFields(nav.camera);
  const isReplay = nav.replayEventId !== null;
  const isZoomedPlanet =
    cam.scale === 'planet' &&
    nav.selection.kind === 'body' &&
    nav.selection.bodyId === cam.planetId;
  const inspectorFactory: Factory | null =
    nav.selection.kind === 'station' || nav.selection.kind === 'unclassified'
      ? (index.factoryById.get(nav.selection.factoryId) ?? null)
      : null;

  const view = deps.agentsView;
  return renderInspector({
    issue: deps.issue ?? null,
    flow:
      view && !isReplay
        ? (body) =>
            readout(
              t,
              view.flow(body),
              `flow-detail-${body.id}`,
              'detail',
              (range) => {
                view.range = range;
              },
              view.recordingNote,
            )
        : undefined,
    pictures: deps.explorer?.pictures(t, 'detail', nav.selection),
    t,
    snapshot,
    index,
    selection: nav.selection,
    bodyActionsFor: (body: Body) =>
      bodyActions(body, snapshot.mode, isReplay, isHostUnavailable(body, index)),
    attentionTerminalFor: (body: Body | undefined) =>
      attentionTerminalAction(
        body !== undefined,
        snapshot.mode,
        isReplay,
        body !== undefined && isHostUnavailable(body, index),
      ),
    externalUrlActionFor: (url: string | null) => externalUrlAction(url, snapshot.mode, isReplay),
    eventsPresentation,
    isZoomed: isZoomedPlanet,
    fromTree: cam.tab === 'tree',
    nowMs,
    canvasHeight: budget.canvasHeight,
    expandedLists: expandedSet,
    laneFilter: nav.laneFilter,
    laneSearchInput: deps.handles.laneSearchInput,
    stationExitStart: nav.stationExitStart,
    inspectorScrollHandle: deps.handles.inspectorScroll,
    laneScrollHandle: deps.handles.laneScroll,
    familyKey: nav.familyKey,
    family: deps.snapshots.resolveFamily(inspectorFactory, nav.familyKey),
    handlers: deps.inspectorHandlers,
  });
}

// What a planet's own screen takes besides the snapshot; its facts carry the same actions as the
// detail column, which stays closed there.
function planetScreenOf(
  frame: FrameContext,
  deps: Pick<
    Parameters<typeof renderActiveCanvasZone>[1],
    'handlers' | 'planetRecords' | 'systemDay' | 'agentWorlds' | 'focusedMemberId'
  >,
): PlanetScreen {
  const { nav, snapshot, index, nowMs } = frame;
  const { inspector, universe } = deps.handlers;
  const { planetId } = cameraFields(nav.camera);
  const focusedId = deps.focusedMemberId ?? deps.planetRecords?.reachedPart ?? null;
  return {
    focusedId,
    scroll:
      planetId === null
        ? null
        : deps.planetRecords?.scroll.frame(planetId, focusedId, () =>
            orderedMoons(index.moonsByParent.get(planetId) ?? []).map(({ id }) => id),
          ),
    actions: (planet) =>
      bodyActions(
        planet,
        snapshot.mode,
        nav.replayEventId !== null,
        isHostUnavailable(planet, index),
      ),
    onTerminal: inspector.onOpenTerminal,
    onFocus: inspector.onFocusAgent,
    onPin: inspector.onTogglePinAgent,
    sections: (planet, width) => {
      const peers = peersOf(index, planet.id);
      const provider = (body: Body): string => deps.agentWorlds?.identity(body).provider ?? '';
      const styles = deps.systemDay?.stylesOf(peers, provider, index);
      if (deps.planetRecords === undefined || styles === undefined) return [];
      return deps.planetRecords.sections({
        planet,
        ended: !index.bodyById.has(planet.id),
        snapshot,
        index,
        demo: nav.demoMode,
        nowMs,
        width,
        peers,
        styles,
        reducedMotion: nav.reducedMotion,
        onOpenData: universe.onOpenDataSettings,
      });
    },
  };
}

/** The row of factories, and below it the opened one with its score above the stations. */
function renderOpenedFactory(
  frame: FrameContext,
  deps: Parameters<typeof renderActiveCanvasZone>[1],
  openedId: string,
): NativeElement {
  const { t, nav, snapshot, budget, nowMs } = frame;
  const life = deps.life;
  const zones = life.render({
    t,
    kit: deps.components.renderContext(nav.reducedMotion, budget.canvasWidth),
    snapshot,
    openedId,
    looks: deps.factoryLooks ?? new Map(),
    pictures: deps.factorySkies,
    rowWidth: budget.canvasWidth,
    // The station canvas keeps this much on either side.
    blockWidth: Math.max(0, budget.canvasWidth - 2 * SPACE.s20),
    nowMs,
    openFactory: deps.handlers.shell.onSelectFactory,
    openUrl: deps.handlers.inspector.onOpenExternalUrl,
  });
  const canvasHeight = Math.max(1, budget.canvasHeight - zones.rowHeight);
  return v_flex()
    .size_full()
    .min_w(SPACE.s0)
    .child(zones.rowZone)
    .child(
      div()
        .flex_1()
        .min_h(SPACE.s0)
        .child(
          renderFactoryZone(
            { ...frame, budget: { ...budget, canvasHeight } },
            { ...deps, lifeZone: zones.blockZone },
          ),
        ),
    );
}

function renderFactoryZone(
  frame: FrameContext,
  deps: {
    lifeZone?: NativeElement | null;
    factoryLooks?: ReadonlyMap<string, ResolvedFactoryLook> | undefined;
    handles: ViewHandles;
    snapshots: SnapshotStore;
    handlers: ActiveZoneHandlers;
  },
): NativeElement {
  const { t, nav, snapshot, index, currentFactory, factoryState, budget, nowMs } = frame;
  const collapsedPhases = collapsedPhasesFor(nav, currentFactory);
  const factoryLoadState: FactoryLoadState = nav.demoMode
    ? currentFactory !== null
      ? currentFactory.staleError === null
        ? {
            kind: 'ready',
            current: { factory: currentFactory, fetchedAtMs: currentFactory.refreshedAtMs },
          }
        : {
            kind: 'stale',
            failure: currentFactory.staleError,
            current: { factory: currentFactory, fetchedAtMs: currentFactory.refreshedAtMs },
          }
      : { kind: 'never-loaded' }
    : factoryState.loadState;
  const boardFactory: Factory | null =
    factoryLoadState.kind === 'ready' || factoryLoadState.kind === 'stale'
      ? factoryLoadState.current.factory
      : factoryLoadState.kind === 'loading'
        ? (factoryLoadState.previous?.factory ?? null)
        : null;
  const boardFamily = deps.snapshots.resolveFamily(boardFactory, nav.familyKey);

  return renderFactoryCanvas({
    lifeZone: deps.lifeZone ?? null,
    unavailableFor: deps.handles.unavailableFor,
    toggleUnavailable: (id, cx) => {
      deps.handles.unavailableFor = deps.handles.unavailableFor === id ? null : id;
      cx.notify();
    },
    t,
    loadState: factoryLoadState,
    registered: snapshot.registered === true,
    summaryFactory: snapshot.registered ? currentFactory : null,
    factoryLook: currentFactory ? deps.factoryLooks?.get(currentFactory.id) : undefined,
    configNotice: nav.demoMode ? null : factoryState.configNotice,
    cacheNotice: nav.demoMode ? null : factoryState.cacheNotice,
    index,
    selection: nav.selection,
    collapsedPhases,
    focusedPhaseId: nav.focusedPhaseId,
    narrowBranch: nav.narrowFactoryBranch,
    family: boardFamily,
    canvasWidth: budget.canvasWidth,
    canvasHeight: budget.canvasHeight,
    scrollHandle: deps.handles.factoryScroll,
    nowMs,
    handlers: deps.handlers.factory,
  });
}

function renderActivityZone(
  { t, nav, snapshot, index, budget, physicalWidth, nowMs }: FrameContext,
  deps: {
    readonly activity: ActivityController;
    readonly readActivity: (range: ActivityRange) => ActivityReading;
    readonly agentWorlds?: AgentWorlds;
    readonly handlers: ActiveZoneHandlers;
    readonly kit: ReturnType<ActivityController['renderContext']>;
    readonly height: number;
  },
): NativeElement {
  const { activity, handlers } = deps;
  const { inspector } = handlers;
  const { view, readFailure, saveFailure } = deps.readActivity(activity.state.range);
  const { narrowWindow, inspectorWidth } = budget;
  return renderActivity({
    t,
    kit: deps.kit,
    state: activity.state,
    view,
    readFailure,
    saveFailure,
    areRecordsOn: snapshot.usage !== 'off',
    index,
    selection: nav.selection,
    worlds: deps.agentWorlds,
    pictures: activity.pictures,
    stills: activity.stills,
    nowMs,
    width: physicalWidth,
    // In a narrow window the inspector lies over the page.
    otherWidth: narrowWindow
      ? undefined
      : physicalWidth + (inspectorWidth > 0 ? inspectorWidth : -INSPECTOR_W),
    height: deps.height,
    scroll: activity.scroll,
    scrollTop: activity.scrollTop,
    onScrollActivity: activity.onScrollActivity,
    actions: {
      refresh: activity.refresh,
      openSettings: () => activity.act((cx) => handlers.secondary.onOpenUsageSettings?.(cx)),
      openAgent: (bodyId) => activity.act((cx) => inspector.onSelectPlanet(bodyId, cx)),
      openFactory: (factoryId) =>
        activity.act((cx) => handlers.shell.onSelectFactory(factoryId, cx)),
      openUrl: (url) => activity.act((cx) => inspector.onOpenExternalUrl(url, cx)),
      pageAction: (url) => externalUrlAction(url, snapshot.mode, nav.replayEventId !== null),
    },
  });
}

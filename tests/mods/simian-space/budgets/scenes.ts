/**
 * Canonical definitions of all 37 render-budget scenes, shared between the per-domain
 * budget ledger tests and the golden tree-hash suite (`goldens.test.ts`) so both
 * always measure the exact same scenes.
 */

import { createInitialDebugState } from '../../../../src/mods/simian-space/model/body/debug-state.ts';
import {
  DEFAULT_GENERATED_BODY_SPEC,
  GENERATED_BODY_SIZES,
  GENERATED_MOON_PROFILES,
  type GeneratedBodyBundle,
  type GeneratedBodyPixelPaths,
  type GeneratedBodySizePx,
} from '../../../../src/mods/simian-space/model/body/spec.ts';
import { defaultCollapsedPhases } from '../../../../src/mods/simian-space/model/factory/routes.ts';
import { shellModePresentation } from '../../../../src/mods/simian-space/model/mode.ts';
import { makeFakeInputState } from '../kit-standin.ts';
import {
  type BudgetRow,
  demoFixture,
  evPres,
  FACTORY_HANDLERS,
  FACTORY_NOW_MS,
  generatedBody,
  LIST_HANDLERS,
  LIST_NOW_MS,
  LIST_VIEWPORT,
  LIVE_NOW_MS,
  linkedCardFixture,
  liveContextFleet,
  liveFleet,
  missingMetrics,
  noop,
  remoteHelperFleet,
  renderAboutModal,
  renderActionNoticeBar,
  renderAgentsTab,
  renderBottomBar,
  renderDebugTab,
  renderEventsTab,
  renderFactoryCanvas,
  renderInspectorScene,
  renderLeftRail,
  renderLiveWorkspace,
  renderUniverseCanvas,
  routedFactory,
  SHELL_HANDLERS,
  scaledLists,
  t,
  UNIVERSE_HANDLERS,
  v_flex,
} from './harness.ts';

const demoSys0 = demoFixture.snapshot.systems[0];
const demoEx0 = demoFixture.snapshot.exchanges[0];
const demoWs0 = demoFixture.snapshot.workstations[0];
const demoFac0 = demoFixture.snapshot.factories[0];
const demoCard0 = demoFac0?.cards[0];
const liveMach0 = liveFleet.snapshot.machines[0];
const liveSys0 = liveFleet.snapshot.systems[0];
const livePlanet0 = liveSys0?.planetIds[0];
const liveMoon0 = liveFleet.snapshot.bodies.find((b) => b.role === 'moon' && b.parentId !== null);
const remoteMach = remoteHelperFleet.snapshot.machines.find((m) => m.id === 'machine:node-b');
const scaledEvent0 = scaledLists.snapshot.events[0];
const replayEvent0 = scaledLists.snapshot.events[0];

if (
  !(
    demoSys0 &&
    demoEx0 &&
    demoWs0 &&
    demoFac0 &&
    demoCard0 &&
    liveMach0 &&
    liveSys0 &&
    livePlanet0 &&
    liveMoon0 &&
    remoteMach &&
    scaledEvent0 &&
    replayEvent0
  )
) {
  throw new Error('Budget scene fixtures missing expected baseline items');
}

export const UNIVERSE_BUDGETS: readonly BudgetRow[] = [
  {
    name: 'Live narrow Universe workspace (870x535)',
    scene:
      '4 machines, 12 systems, 48 agents (36 planets + 12 moons), full shell + Universe canvas',
    measuredElements: 256,
    ceilingElements: 271,
    measuredHostCalls: 1609,
    ceilingHostCalls: 1726,
    virtualViewport: null,
    render: () => renderLiveWorkspace('all', null),
  },
  {
    name: 'Live narrow Galaxy workspace (870x535)',
    scene: 'Local machine zoomed to system cards (system-card-*), full shell + Galaxy canvas',
    measuredElements: 200,
    ceilingElements: 209,
    measuredHostCalls: 1172,
    ceilingHostCalls: 1241,
    virtualViewport: null,
    render: () => renderLiveWorkspace('galaxy', null),
  },
  {
    name: 'Live narrow System workspace (870x535)',
    scene: '4 machines, 12 systems, 48 agents, full shell + System canvas on Space 0',
    measuredElements: 184,
    ceilingElements: 189,
    measuredHostCalls: 1267,
    ceilingHostCalls: 1344,
    virtualViewport: null,
    render: () => renderLiveWorkspace('system', liveFleet.snapshot.systems[0]?.id ?? null),
  },
  {
    name: 'System workspace under Context scan (870x535)',
    scene: 'Space 0 planets reporting contextUsed/contextCapacity under Context scan',
    measuredElements: 214,
    ceilingElements: 222,
    measuredHostCalls: 1399,
    ceilingHostCalls: 1484,
    virtualViewport: null,
    render: () =>
      renderLiveWorkspace('system', liveContextFleet.snapshot.systems[0]?.id ?? null, {
        fleet: liveContextFleet,
        scan: 'context',
        mode: 'demo',
      }),
  },
  {
    name: 'Zoomed Planet workspace (870x535)',
    scene: 'Space 0 first planet zoomed with orbiting moons + planet-scale left rail card',
    measuredElements: 140,
    ceilingElements: 140,
    measuredHostCalls: 989,
    ceilingHostCalls: 1011,
    virtualViewport: null,
    render: () =>
      renderLiveWorkspace('planet', liveFleet.snapshot.systems[0]?.id ?? null, {
        planetId: liveFleet.snapshot.systems[0]?.planetIds[0] ?? null,
      }),
  },
  {
    name: 'Zoomed Moon workspace (870x535, jump to parent)',
    scene: 'Space 0 helper moon zoomed drawing the jump-parent-planet control',
    measuredElements: 114,
    ceilingElements: 118,
    measuredHostCalls: 790,
    ceilingHostCalls: 818,
    virtualViewport: null,
    render: () =>
      renderLiveWorkspace('planet', liveFleet.snapshot.systems[0]?.id ?? null, {
        planetId: liveMoon0.id,
      }),
  },
  {
    name: 'Demo dock open (System dock + Exchange & Workstation inspectors)',
    scene: 'Demo System canvas with dock & shuttles plus Exchange and Workstation inspectors',
    measuredElements: 244,
    ceilingElements: 270,
    measuredHostCalls: 1442,
    ceilingHostCalls: 1578,
    virtualViewport: null,
    render: () =>
      v_flex()
        .child(
          renderUniverseCanvas({
            canvasWidth: 1280,
            canvasHeight: 874,
            expandedLists: new Set(),
            t,
            snapshot: demoFixture.snapshot,
            index: demoFixture.index,
            scale: 'system',
            scan: 'communication',
            machineId: demoSys0.machineId,
            systemId: demoSys0.id,
            planetId: null,
            selection: { kind: 'none' },
            reducedMotion: false,
            preferDirectoriesWhenEmpty: false,
            nowMs: LIST_NOW_MS,
            handlers: UNIVERSE_HANDLERS,
          }),
        )
        .child(renderInspectorScene(demoFixture, { kind: 'exchange', exchangeId: demoEx0.id }))
        .child(
          renderInspectorScene(demoFixture, { kind: 'workstation', workstationId: demoWs0.id }),
        ),
  },
];

export const FACTORY_AND_SHELL_BUDGETS: readonly BudgetRow[] = [
  {
    name: 'Routed Factory canvas (415 cards, wide 1368px)',
    scene: '415 synthetic board items across 15 lanes + 5 unclassified, Done collapsed, 1368x874',
    measuredElements: 344,
    ceilingElements: 379,
    measuredHostCalls: 3160,
    ceilingHostCalls: 3595,
    virtualViewport: null,
    render: () =>
      renderFactoryCanvas({
        t,
        loadState: {
          kind: 'ready',
          current: { factory: routedFactory.factory, fetchedAtMs: FACTORY_NOW_MS },
        },
        configNotice: null,
        cacheNotice: null,
        boardConfigControls: null,
        index: routedFactory.index,
        selection: { kind: 'none' },
        collapsedPhases: defaultCollapsedPhases(routedFactory.factory),
        focusedPhaseId: null,
        narrowBranch: 'delivery',
        family: null,
        canvasWidth: 1368,
        canvasHeight: 874,
        nowMs: FACTORY_NOW_MS,
        handlers: FACTORY_HANDLERS,
      }),
  },
  {
    name: 'Narrow stacked Factory canvas (415 cards, 674px)',
    scene: '415 synthetic board items stacked on Delivery branch at narrow 674x874 width',
    measuredElements: 177,
    ceilingElements: 195,
    measuredHostCalls: 1482,
    ceilingHostCalls: 1712,
    virtualViewport: null,
    render: () =>
      renderFactoryCanvas({
        t,
        loadState: {
          kind: 'ready',
          current: { factory: routedFactory.factory, fetchedAtMs: FACTORY_NOW_MS },
        },
        configNotice: null,
        cacheNotice: null,
        boardConfigControls: null,
        index: routedFactory.index,
        selection: { kind: 'none' },
        collapsedPhases: defaultCollapsedPhases(routedFactory.factory),
        focusedPhaseId: null,
        narrowBranch: 'delivery',
        family: null,
        canvasWidth: 674,
        canvasHeight: 874,
        nowMs: FACTORY_NOW_MS,
        handlers: FACTORY_HANDLERS,
      }),
  },
  {
    name: 'Factory board settings form (870x535)',
    scene: 'Board URL + machine selector configuration form in edit mode',
    measuredElements: 26,
    ceilingElements: 29,
    measuredHostCalls: 202,
    ceilingHostCalls: 250,
    virtualViewport: null,
    render: () =>
      renderFactoryCanvas({
        t,
        loadState: {
          kind: 'ready',
          current: { factory: routedFactory.factory, fetchedAtMs: FACTORY_NOW_MS },
        },
        configNotice: null,
        cacheNotice: null,
        boardConfigControls: {
          configuredUrl: 'https://github.com/orgs/example/projects/1',
          configuredMachine: null,
          editing: true,
          canCancel: true,
          urlDraft: 'https://github.com/orgs/example/projects/1',
          urlInput: makeFakeInputState(),
          machineDraft: null,
          availableMachines: ['node-b', 'node-c'],
          savingOrLoading: false,
        },
        index: routedFactory.index,
        selection: { kind: 'none' },
        collapsedPhases: defaultCollapsedPhases(routedFactory.factory),
        focusedPhaseId: null,
        narrowBranch: 'delivery',
        family: null,
        canvasWidth: 870,
        canvasHeight: 535,
        nowMs: FACTORY_NOW_MS,
        handlers: FACTORY_HANDLERS,
      }),
  },
  {
    name: 'Shell action notice bar',
    scene: 'Dismissible terminal-action failure banner rendered above bottom bar',
    measuredElements: 3,
    ceilingElements: 4,
    measuredHostCalls: 32,
    ceilingHostCalls: 36,
    virtualViewport: null,
    render: () => renderActionNoticeBar(t, 'This terminal is no longer running.', noop),
  },
  {
    name: 'Shell bottom bar while viewing history (return to live)',
    scene: 'Bottom bar inspecting a timeline event drawing the return-to-live button',
    measuredElements: 30,
    ceilingElements: 31,
    measuredHostCalls: 250,
    ceilingHostCalls: 257,
    virtualViewport: null,
    render: () =>
      renderBottomBar({
        t,
        snapshot: scaledLists.snapshot,
        index: scaledLists.index,
        tab: 'events',
        scale: 'all',
        scan: 'activity',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: null,
        canGoBack: false,
        isOverlay: false,
        narrowWindow: false,
        inspectorOpen: true,
        factoryBoardConfigured: false,
        replayEventId: replayEvent0.id,
        reducedMotion: false,
        modePresentation: shellModePresentation('live'),
        nowMs: LIST_NOW_MS,
        handlers: SHELL_HANDLERS,
      }),
  },
  {
    name: 'Shell bottom bar with About button (live)',
    scene:
      'Bottom bar in live mode drawing events strip, Motion toggle, clock, and About info button',
    measuredElements: 28,
    ceilingElements: 31,
    measuredHostCalls: 229,
    ceilingHostCalls: 252,
    virtualViewport: null,
    render: () =>
      renderBottomBar({
        t,
        snapshot: scaledLists.snapshot,
        index: scaledLists.index,
        tab: 'universe',
        scale: 'all',
        scan: 'activity',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: null,
        canGoBack: false,
        isOverlay: false,
        narrowWindow: false,
        inspectorOpen: false,
        factoryBoardConfigured: false,
        replayEventId: null,
        reducedMotion: false,
        aboutOpen: false,
        modePresentation: shellModePresentation('live'),
        nowMs: LIST_NOW_MS,
        handlers: SHELL_HANDLERS,
      }),
  },
  {
    name: 'About modal open (650x535)',
    scene: 'About Simian Space modal open over a 650x535 narrow viewport with Close focused',
    measuredElements: 42,
    ceilingElements: 47,
    measuredHostCalls: 276,
    ceilingHostCalls: 304,
    virtualViewport: null,
    render: () =>
      renderAboutModal({
        t,
        viewportWidth: 650,
        viewportHeight: 535,
        focusedMemberId: 'about-close',
        openError: null,
        onClose: noop,
        onOpenLink: noop,
      }),
  },
  {
    name: 'About modal open (1280x800)',
    scene: 'About Simian Space modal open over a 1280x800 wide viewport with Close focused',
    measuredElements: 42,
    ceilingElements: 47,
    measuredHostCalls: 276,
    ceilingHostCalls: 304,
    virtualViewport: null,
    render: () =>
      renderAboutModal({
        t,
        viewportWidth: 1280,
        viewportHeight: 800,
        focusedMemberId: 'about-close',
        openError: null,
        onClose: noop,
        onOpenLink: noop,
      }),
  },
  {
    name: 'Left rail Factory card (wide)',
    scene: 'Left navigation rail on Factories tab showing multi-board Factory Scope card',
    measuredElements: 65,
    ceilingElements: 68,
    measuredHostCalls: 343,
    ceilingHostCalls: 362,
    virtualViewport: null,
    render: () =>
      renderLeftRail({
        t,
        snapshot: demoFixture.snapshot,
        index: demoFixture.index,
        tab: 'factories',
        scale: 'all',
        scan: 'activity',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: demoFixture.snapshot.factories[0]?.id ?? null,
        canGoBack: false,
        isOverlay: false,
        narrowWindow: false,
        inspectorOpen: false,
        factoryBoardConfigured: true,
        replayEventId: null,
        reducedMotion: false,
        modePresentation: shellModePresentation('demo'),
        nowMs: LIST_NOW_MS,
        handlers: SHELL_HANDLERS,
      }),
  },
];

export const INSPECTOR_BUDGETS: readonly BudgetRow[] = [
  {
    name: 'Station inspector lane (172 cards)',
    scene:
      '172 synthetic cards in one station lane (40 discrepancies), virtualized 760px + 2 overscan',
    measuredElements: 166,
    ceilingElements: 183,
    measuredHostCalls: 979,
    ceilingHostCalls: 1153,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderInspectorScene(scaledLists, {
        kind: 'station',
        factoryId: scaledLists.factory.id,
        stationId: scaledLists.bigStationId,
      }),
  },
  {
    name: 'Station inspector lane with missing metrics (172 cards)',
    scene: '172 synthetic cards in station with partial metrics so Not reported line renders',
    measuredElements: 161,
    ceilingElements: 178,
    measuredHostCalls: 947,
    ceilingHostCalls: 1118,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderInspectorScene(missingMetrics, {
        kind: 'station',
        factoryId: missingMetrics.factory.id,
        stationId: scaledLists.bigStationId,
      }),
  },
  {
    name: 'Needs you inspector (30 queued requests)',
    scene: '30 blocked synthetic agents in Needs you inspector (default top 12 shown + Show all)',
    measuredElements: 167,
    ceilingElements: 184,
    measuredHostCalls: 1230,
    ceilingHostCalls: 1465,
    virtualViewport: null,
    render: () => renderInspectorScene(scaledLists, { kind: 'attention' }),
  },
  {
    name: 'Agent inspector (blocked planet with 3 moons)',
    scene: 'Live fleet Space 0 root planet with 3 helper moons, request, cwd, and actions',
    measuredElements: 65,
    ceilingElements: 72,
    measuredHostCalls: 453,
    ceilingHostCalls: 520,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        liveFleet,
        { kind: 'body', bodyId: livePlanet0 },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'Agent inspector (moon with parent link)',
    scene: 'Live fleet Space 0 helper moon drawing the parent planet link (insp-parent-link)',
    measuredElements: 50,
    ceilingElements: 55,
    measuredHostCalls: 336,
    ceilingHostCalls: 390,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        liveFleet,
        { kind: 'body', bodyId: liveMoon0.id },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'Machine inspector (local machine with 3 systems)',
    scene: 'Live fleet local machine listing its 3 systems, live working count, and needs-you row',
    measuredElements: 43,
    ceilingElements: 48,
    measuredHostCalls: 245,
    ceilingHostCalls: 279,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        liveFleet,
        { kind: 'machine', machineId: liveMach0.id },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'Machine inspector (remote host with hosted-elsewhere helper row)',
    scene: 'Remote machine hosting a helper moon placed under a local planet (insp-m-remote-*)',
    measuredElements: 45,
    ceilingElements: 50,
    measuredHostCalls: 260,
    ceilingHostCalls: 295,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        remoteHelperFleet,
        { kind: 'machine', machineId: remoteMach.id },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'System inspector (Space 0 with 3 planets + moons)',
    scene:
      'Live fleet Space 0 listing its folder, branch, needs-you row, and 3 planets with helper counts',
    measuredElements: 48,
    ceilingElements: 50,
    measuredHostCalls: 304,
    ceilingHostCalls: 327,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        liveFleet,
        { kind: 'system', systemId: liveSys0.id },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'Card inspector (Demo issue card)',
    scene: 'Demo Factory card with station, repository, worktree, parent/child & evidence metadata',
    measuredElements: 54,
    ceilingElements: 57,
    measuredHostCalls: 331,
    ceilingHostCalls: 351,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(demoFixture, {
        kind: 'card',
        factoryId: demoFac0.id,
        cardId: demoCard0.id,
        fromStationId: demoCard0.stationId,
      }),
  },
  {
    name: 'Card inspector (card with parent link and blocker row)',
    scene: 'Factory card drawing issue-parent-btn and issue-blocker-0 rows',
    measuredElements: 67,
    ceilingElements: 71,
    measuredHostCalls: 411,
    ceilingHostCalls: 443,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(linkedCardFixture, {
        kind: 'card',
        factoryId: linkedCardFixture.factoryId,
        cardId: linkedCardFixture.cardId,
        fromStationId: linkedCardFixture.stationId,
      }),
  },
  {
    name: 'Decisions inspector (Demo factory decisions)',
    scene: 'Demo Factory Decisions panel listing cards across decision stations',
    measuredElements: 24,
    ceilingElements: 27,
    measuredHostCalls: 147,
    ceilingHostCalls: 163,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(demoFixture, {
        kind: 'decisions',
        factoryId: demoFac0.id,
      }),
  },
  {
    name: 'Event inspector (reported event)',
    scene: 'Synthetic attention event linked to a body and system',
    measuredElements: 21,
    ceilingElements: 24,
    measuredHostCalls: 123,
    ceilingHostCalls: 141,
    virtualViewport: null,
    render: () => renderInspectorScene(scaledLists, { kind: 'event', eventId: scaledEvent0.id }),
  },
];

export const LIST_BUDGETS: readonly BudgetRow[] = [
  {
    name: 'Agents tab wide (1280px, 48 rows)',
    scene: '48 synthetic bodies (30 blocked, 18 working, 3 pinned), virtualized 760px + 2 overscan',
    measuredElements: 345,
    ceilingElements: 374,
    measuredHostCalls: 1944,
    ceilingHostCalls: 2197,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderAgentsTab({
        t,
        index: scaledLists.index,
        selection: { kind: 'none' },
        nowMs: LIST_NOW_MS,
        handlers: LIST_HANDLERS,
        canvasWidth: 1280,
        canvasHeight: 874,
      }),
  },
  {
    name: 'Agents tab compact (760px, 48 rows)',
    scene: '48 synthetic bodies at compact 760px width, virtualized 760px + 2 overscan',
    measuredElements: 126,
    ceilingElements: 134,
    measuredHostCalls: 828,
    ceilingHostCalls: 939,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderAgentsTab({
        t,
        index: scaledLists.index,
        selection: { kind: 'none' },
        nowMs: LIST_NOW_MS,
        handlers: LIST_HANDLERS,
        canvasWidth: 760,
        canvasHeight: 874,
      }),
  },
  {
    name: 'Events tab wide (1280px, 50 rows)',
    scene: '50 synthetic events at 1280px width, virtualized 760px + 2 overscan',
    measuredElements: 107,
    ceilingElements: 132,
    measuredHostCalls: 788,
    ceilingHostCalls: 965,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderEventsTab({
        t,
        index: scaledLists.index,
        selection: { kind: 'none' },
        filterKind: 'all',
        presentation: evPres,
        nowMs: LIST_NOW_MS,
        handlers: LIST_HANDLERS,
        canvasWidth: 1280,
        canvasHeight: 874,
      }),
  },
  {
    name: 'Events tab compact (650px, 50 rows)',
    scene: '50 synthetic events at compact 650px width, virtualized 760px + 2 overscan',
    measuredElements: 120,
    ceilingElements: 147,
    measuredHostCalls: 879,
    ceilingHostCalls: 1065,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderEventsTab({
        t,
        index: scaledLists.index,
        selection: { kind: 'none' },
        filterKind: 'all',
        presentation: evPres,
        nowMs: LIST_NOW_MS,
        handlers: LIST_HANDLERS,
        canvasWidth: 650,
        canvasHeight: 874,
      }),
  },
];

const debugPixelSet = (size: GeneratedBodySizePx): GeneratedBodyPixelPaths => ({
  surface: `data/simian-space/bodies/surf-verdant_s42_${size}_r1.png`,
  cumulus: `data/simian-space/bodies/cum-clouds_s42_${size}.png`,
  overcast: `data/simian-space/bodies/over-clouds_s42_${size}.png`,
  ringBack: `data/simian-space/bodies/rb-verdant_s42_${size}_r1.png`,
  ringFront: `data/simian-space/bodies/rf-verdant_s42_${size}_r1.png`,
  ringWidth: size,
  ringHeight: size,
});

const debugBundleFixture: GeneratedBodyBundle = {
  specKey: 'verdant_s42_0_r1',
  pixels: {
    16: debugPixelSet(16),
    32: debugPixelSet(32),
    96: debugPixelSet(96),
    256: debugPixelSet(256),
  },
  moons: GENERATED_MOON_PROFILES.map((profile) => ({
    id: profile.id,
    pixels: debugPixelSet(32),
  })),
  timings: GENERATED_BODY_SIZES.map((size) => ({
    size,
    surfaceMs: size * 1.2,
    cloudMs: size * 0.8,
    ringMs: size * 0.2,
    writeMs: 0.4,
    totalBytes: size * 400,
  })),
  orbitSpinSvg: 'data/simian-space/bodies/orbit-spin.svg',
};

const debugBaseState = createInitialDebugState();

export const DEBUG_BUDGETS: readonly BudgetRow[] = [
  {
    name: 'Debug screen: Bodies & Not Reported (1280px)',
    scene:
      'Debug screen controls, computed-pixel bodies at 16/32/96/256px, and 5-card Not reported row',
    measuredElements: 163,
    ceilingElements: 175,
    measuredHostCalls: 1269,
    ceilingHostCalls: 1523,
    virtualViewport: null,
    render: () =>
      renderDebugTab({
        t,
        state: {
          ...debugBaseState,
          spec: { ...DEFAULT_GENERATED_BODY_SPEC, rings: true, contextShare: 0.45 },
          section: 'bodies',
        },
        bundle: debugBundleFixture,
        stressSurfacePaths: [],
        loading: false,
        error: null,
        encoderSummary:
          'PNG encoder: host deflate · self-test Uint8Array 64B->69B (ok), Buffer 64B->69B (ok), stored 64B->75B (ok)',
        surfaceGenCount: 1,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: noop,
      }),
  },
  {
    name: 'Debug screen: Motion & Orbits (6 moons, 1280px)',
    scene:
      'Debug screen with occluded orbital ring, 6 distinct generated moons, and 3-way token-rate legend',
    measuredElements: 138,
    ceilingElements: 148,
    measuredHostCalls: 1206,
    ceilingHostCalls: 1429,
    virtualViewport: null,
    render: () =>
      renderDebugTab({
        t,
        state: {
          ...debugBaseState,
          spec: { ...DEFAULT_GENERATED_BODY_SPEC, rings: true, contextShare: 0.35, tokenRate: 80 },
          section: 'motion',
          moonCount: 6,
        },
        bundle: debugBundleFixture,
        stressSurfacePaths: [],
        loading: false,
        error: null,
        encoderSummary:
          'PNG encoder: host deflate · self-test Uint8Array 64B->69B (ok), Buffer 64B->69B (ok), stored 64B->75B (ok)',
        surfaceGenCount: 1,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: noop,
      }),
  },
  {
    name: 'Debug screen: Stress 20 bodies (1280px)',
    scene: 'Debug screen stress benchmark with 20 computed-pixel bodies and timings table',
    measuredElements: 172,
    ceilingElements: 185,
    measuredHostCalls: 1271,
    ceilingHostCalls: 1542,
    virtualViewport: null,
    render: () =>
      renderDebugTab({
        t,
        state: {
          ...debugBaseState,
          section: 'stress',
          stressCount: 20,
          showFps: false,
        },
        bundle: debugBundleFixture,
        stressSurfacePaths: [debugPixelSet(32).surface],
        loading: false,
        error: null,
        encoderSummary:
          'PNG encoder: host deflate · self-test Uint8Array 64B->69B (ok), Buffer 64B->69B (ok), stored 64B->75B (ok)',
        surfaceGenCount: 1,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: noop,
      }),
  },
  {
    name: 'Debug screen: Onion (16 frames, 3 moons, 1280px)',
    scene:
      'Debug screen Onion section with cross-fading surface/decal/cloud spheres, tilted 3-moon shell, and build timings',
    measuredElements: 151,
    ceilingElements: 167,
    measuredHostCalls: 1443,
    ceilingHostCalls: 1588,
    virtualViewport: null,
    render: () =>
      renderDebugTab({
        t,
        state: {
          ...debugBaseState,
          spec: { ...DEFAULT_GENERATED_BODY_SPEC, rings: true, contextShare: 0.45 },
          section: 'onion',
          onionSize: 96,
          onionFrameCount: 16,
          onionTickRateHz: 4,
          onionMotion: 'all',
          onionStressCount: 1,
          onionTick: 3,
          moonCount: 3,
          showFps: false,
        },
        bundle: debugBundleFixture,
        stressSurfacePaths: [],
        onionBundle: {
          key: 'onion_verdant_s42_96_n16_v2',
          size: 96,
          frameCount: 16,
          surfaceFrames: Array.from(
            { length: 16 },
            (_, i) => `data/simian-space/bodies/osurf-f${i}_v2.png`,
          ),
          decalFrames: Array.from(
            { length: 16 },
            (_, i) => `data/simian-space/bodies/odecal-f${i}_v2.png`,
          ),
          cumulusFrames: Array.from(
            { length: 16 },
            (_, i) => `data/simian-space/bodies/ocum-f${i}_v2.png`,
          ),
          overcastFrames: Array.from(
            { length: 16 },
            (_, i) => `data/simian-space/bodies/oover-f${i}_v2.png`,
          ),
          measurement: {
            key: 'onion_verdant_s42_96_n16_v2',
            size: 96,
            frameCount: 16,
            surfaceMs: 920,
            decalMs: 85,
            cloudMs: 540,
            writeMs: 24,
            totalMs: 1569,
            totalBytes: 420_000,
          },
        },
        onionStressBundle: null,
        onionMeasurements: [
          {
            key: 'onion_verdant_s42_96_n16_v2',
            size: 96,
            frameCount: 16,
            surfaceMs: 920,
            decalMs: 85,
            cloudMs: 540,
            writeMs: 24,
            totalMs: 1569,
            totalBytes: 420_000,
          },
        ],
        onionLoading: false,
        onionProgress: null,
        loading: false,
        error: null,
        encoderSummary:
          'PNG encoder: host deflate · self-test Uint8Array 64B->69B (ok), Buffer 64B->69B (ok), stored 64B->75B (ok)',
        surfaceGenCount: 1,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: noop,
      }),
  },
  {
    name: 'Gallery: generatedBody variants',
    scene:
      'Tier-2 generatedBody gallery: placeholder, 16/32/96/256px, rings, clear/full/not-reported context, not-reported model, and moon role',
    measuredElements: 18,
    ceilingElements: 20,
    measuredHostCalls: 109,
    ceilingHostCalls: 120,
    virtualViewport: null,
    render: () =>
      v_flex()
        .child(generatedBody(t, { ...DEFAULT_GENERATED_BODY_SPEC, size: 96 }, { pixels: null }))
        .child(
          generatedBody(
            t,
            { ...DEFAULT_GENERATED_BODY_SPEC, size: 16, contextShare: 0 },
            { pixels: debugPixelSet(16) },
          ),
        )
        .child(
          generatedBody(
            t,
            { ...DEFAULT_GENERATED_BODY_SPEC, size: 32, role: 'moon', contextShare: 0.55 },
            { pixels: debugPixelSet(32) },
          ),
        )
        .child(
          generatedBody(
            t,
            { ...DEFAULT_GENERATED_BODY_SPEC, size: 96, rings: true, contextShare: 1 },
            { pixels: debugPixelSet(96), animateClouds: true, pulseGlow: true },
          ),
        )
        .child(
          generatedBody(
            t,
            { ...DEFAULT_GENERATED_BODY_SPEC, size: 256, contextShare: null, modelSize: null },
            { pixels: debugPixelSet(256) },
          ),
        ),
  },
];

export const ALL_BUDGET_SCENES: readonly BudgetRow[] = [
  ...UNIVERSE_BUDGETS,
  ...FACTORY_AND_SHELL_BUDGETS,
  ...INSPECTOR_BUDGETS,
  ...LIST_BUDGETS,
  ...DEBUG_BUDGETS,
];

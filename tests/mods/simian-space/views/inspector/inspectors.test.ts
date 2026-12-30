/**
 * Behavioral UI tests for Inspectors:
 * - `inspectorFrame`: header, close button, and footer stay fixed outside `#inspector-body-scroll`
 * - `renderBodyInspector`: section order (status/now -> identity/location -> resources -> related work -> history),
 *   `Own space`, `Host machine` / `Placed system`, `Software`, Resources `"Not reported"` line,
 *   and 4-slot footer (`Peek`, `Assist`, `Focus`, `Pin`) with disabled reasons
 * - `renderCardInspector`: `Locate agent` disabled without a body, `GitHub` disabled in Demo, enabled in Live
 * - `renderStationInspector`: pinned heading + filter outside `#station-lane-rows`, independent queue scroll,
 *   `LEGAL EXITS (N)` links, unavailable exits, and wheel handler isolation
 * - `"Hosted here, shown elsewhere"` + `Open planet` in both machine inspector and machine (galaxy) scale
 */

import { describe, expect, test } from 'bun:test';
import {
  attentionAssistAction,
  bodyActions,
  externalUrlAction,
} from '../../../../../src/mods/simian-space/model/actions.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { CARD_AGENT_UNAVAILABLE_TOOLTIP } from '../../../../../src/mods/simian-space/model/format/card.ts';
import { eventsModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Body,
  Card,
  Factory,
  Machine,
  SimianSpaceSnapshot,
  Station,
  System,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeInputState,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { inspectorFrame } = await importMod<{
  inspectorFrame: (
    props: Record<string, unknown>,
    title: string,
    subtitle: string,
    body: RecordedNode[],
    footer?: RecordedNode,
  ) => RecordedNode;
}>('views/inspector/parts/inspector-header.ts');
const { renderBodyInspector } = await importMod<{
  renderBodyInspector: (props: Record<string, unknown>, body: Body) => RecordedNode;
}>('views/inspector/subjects/body.ts');
const { renderCardInspector } = await importMod<{
  renderCardInspector: (
    props: Record<string, unknown>,
    factory: Factory,
    factoryIndex: unknown,
    card: Card,
    fromStation: Station | null,
  ) => RecordedNode;
}>('views/inspector/subjects/card.ts');
const { renderStationInspector } = await importMod<{
  renderStationInspector: (
    props: Record<string, unknown>,
    factory: Factory,
    factoryIndex: unknown,
    station: Station | null,
    allLaneCards: readonly Card[],
    isUnclassified: boolean,
  ) => RecordedNode;
}>('views/inspector/subjects/station.ts');
const { renderMachineInspector } = await importMod<{
  renderMachineInspector: (props: Record<string, unknown>, machine: Machine) => RecordedNode;
}>('views/inspector/subjects/machine.ts');
const { renderGalaxyScale } = await importMod<{
  renderGalaxyScale: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/galaxy.ts');

function makeMarker(id: string, text: string): RecordedNode {
  const node = createNode('div');
  node.idName = id;
  node.texts.push(text);
  return node;
}

const NOW = 1_760_000_000_000;
const FAKE_CX = { stop_propagation: () => {} };

function makeInspectorHandlers() {
  const calls: string[] = [];
  const handlers = {
    onCloseInspector: () => calls.push('close'),
    onZoomMachine: (id: string) => calls.push(`zoom-machine:${id}`),
    onZoomSystem: (id: string) => calls.push(`zoom-system:${id}`),
    onZoomPlanet: (id: string) => calls.push(`zoom-planet:${id}`),
    onSelectPlanet: (id: string) => calls.push(`select-planet:${id}`),
    onSelectExchange: (id: string) => calls.push(`select-exchange:${id}`),
    onSelectWorkstation: (id: string) => calls.push(`select-ws:${id}`),
    onSelectIssue: (_f: string, cardId: string, fromStation: string | null) =>
      calls.push(`select-issue:${cardId}:${fromStation ?? 'none'}`),
    onFollowStationExit: (_f: string, stationId: string) => calls.push(`follow-exit:${stationId}`),
    onStepStationExits: (dir: number, step: string) => calls.push(`step-exits:${dir}:${step}`),
    onBackToStation: (_f: string, s: string, c: string) => calls.push(`back-station:${s}:${c}`),
    onJumpToIssue: (_f: string, key: string) => calls.push(`jump-issue:${key}`),
    onShowFamily: (key: string) => calls.push(`show-family:${key}`),
    onPeekAgent: (b: Body) => calls.push(`peek:${b.id}`),
    onAssistAgent: (b: Body) => calls.push(`assist:${b.id}`),
    onFocusAgent: (b: Body) => calls.push(`focus:${b.id}`),
    onTogglePinAgent: (b: Body) => calls.push(`pin:${b.id}`),
    onOpenExternalUrl: (url: string) => calls.push(`open-url:${url}`),
    onToggleExpandedList: (key: string) => calls.push(`toggle-list:${key}`),
  };
  return { calls, handlers };
}

function makeCrossHostSnapshot(): {
  snapshot: SimianSpaceSnapshot;
  localMachine: Machine;
  remoteMachine: Machine;
  system: System;
  planet: Body;
  crossHostMoon: Body;
} {
  const localMachine: Machine = {
    id: 'local:',
    machineKey: null,
    displayName: 'This computer',
    connection: 'connected',
    lastSeenMs: NOW,
    systemIds: ['sys:alpha'],
    gpuUtilization: null,
    totalAgents: 2,
    liveWorkingCount: 1,
    lastKnownWorkingCount: 0,
    attentionCount: 1,
  };
  const remoteMachine: Machine = {
    id: 'machine:node-r',
    machineKey: 'node-r',
    displayName: 'node-r',
    connection: 'connected',
    lastSeenMs: NOW,
    systemIds: [],
    gpuUtilization: null,
    totalAgents: 1,
    liveWorkingCount: 0,
    lastKnownWorkingCount: 0,
    attentionCount: 0,
  };
  const system: System = {
    id: 'sys:alpha',
    machineId: localMachine.id,
    machineName: localMachine.displayName,
    name: 'Alpha',
    named: true,
    unassigned: false,
    folder: '/work/alpha',
    branch: 'main',
    active: true,
    planetIds: ['planet:t1'],
    moonCount: 1,
    liveWorkingCount: 1,
    lastKnownWorkingCount: 0,
    attentionCount: 1,
    unavailableAttentionCount: 0,
  };
  const planet: Body = {
    id: 'planet:t1',
    address: 't1',
    label: 'Lead Agent',
    labelKind: 'name',
    role: 'planet',
    parentId: null,
    rootPlanetId: 'planet:t1',
    machineId: localMachine.id,
    machineName: localMachine.displayName,
    placedMachineId: localMachine.id,
    systemId: system.id,
    systemName: system.name,
    ownSpaceName: 'Lead Space',
    status: 'working',
    sinceMs: NOW - 60_000,
    sinceSource: 'agent',
    lastAction: 'Ran build check',
    lastActionAtMs: NOW - 15_000,
    currentTask: 'Wiring inspector tests',
    blockedKind: null,
    blockedRequest: null,
    unreadCompletion: null,
    software: 'Claude Code',
    modelName: 'sonnet-4',
    modelSource: 'reported',
    modelSizeLabel: null,
    sizeBand: 'medium',
    account: 'dev@example',
    accountInferred: false,
    contextUsed: 42_000,
    contextCapacity: 200_000,
    rateLabel: null,
    intensity: null,
    pinned: false,
    focused: true,
    paneId: 'p1',
    title: 'Lead terminal',
    cwd: '/work/alpha/ui',
    branch: 'main',
    factoryId: null,
    cardNumber: null,
    cardKey: null,
    cardTitle: null,
    workstationId: null,
    moonIds: ['moon:node-r/t2'],
    processes: [{ address: 't9', label: 'vite', cwd: '/work/alpha' }],
    history: [
      { id: 'h1', atMs: NOW - 30_000, source: 'status', summary: 'Started task', kind: 'state' },
    ],
  };
  const crossHostMoon: Body = {
    ...planet,
    id: 'moon:node-r/t2',
    address: 'node-r/t2',
    label: 'Remote Helper',
    role: 'moon',
    parentId: planet.id,
    rootPlanetId: planet.id,
    machineId: remoteMachine.id,
    machineName: remoteMachine.displayName,
    placedMachineId: localMachine.id,
    ownSpaceName: null,
    status: 'blocked',
    sinceSource: 'terminal',
    blockedKind: 'question',
    blockedRequest: 'Approve remote deploy?',
    currentTask: 'Approve remote deploy?',
    software: null,
    modelName: null,
    modelSource: null,
    account: null,
    contextUsed: null,
    contextCapacity: null,
    paneId: null,
    title: null,
    cwd: '/srv/node-r/app',
    moonIds: [],
    processes: [],
    history: [],
  };
  const snapshot: SimianSpaceSnapshot = {
    mode: 'live',
    capturedAtMs: NOW,
    machines: [localMachine, remoteMachine],
    systems: [system],
    bodies: [planet, crossHostMoon],
    workstations: [],
    exchanges: [],
    attentionQueue: [],
    factories: [],
    events: [],
  };
  return { snapshot, localMachine, remoteMachine, system, planet, crossHostMoon };
}

function makeBaseProps(
  snapshot: SimianSpaceSnapshot,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const index = indexSnapshot(snapshot);
  const mode = snapshot.mode;
  return {
    t: uiTokens(),
    snapshot,
    index,
    selection: { kind: 'none' },
    bodyActionsFor: (body: Body) => bodyActions(body, mode, false),
    attentionAssistFor: (present: boolean) => attentionAssistAction(present, mode, false),
    externalUrlActionFor: (url: string | null) => externalUrlAction(url, mode, false),
    eventsPresentation: eventsModePresentation(mode, { hasUnknownStatus: false }),
    isZoomed: false,
    nowMs: NOW,
    canvasHeight: 760,
    expandedLists: new Set<string>(),
    laneFilter: '',
    laneSearchInput: makeFakeInputState(),
    stationExitStart: 0,
    inspectorScrollHandle: null,
    laneScrollHandle: null,
    familyKey: null,
    family: null,
    handlers: makeInspectorHandlers().handlers,
    ...overrides,
  };
}

describe('Inspectors behavioral tests', () => {
  test('inspectorFrame keeps header, #inspector-close, and footer fixed outside #inspector-body-scroll', () => {
    const { snapshot } = makeCrossHostSnapshot();
    const { calls, handlers } = makeInspectorHandlers();
    const frame = inspectorFrame(
      makeBaseProps(snapshot, { handlers }),
      'Frame Title',
      'Frame Subtitle',
      [makeMarker('body-marker', 'Scrollable content')],
      makeMarker('footer-marker', 'Fixed footer'),
    );

    const bodyScroll = findById(frame, 'inspector-body-scroll') as RecordedNode;
    expect(bodyScroll).not.toBeNull();
    expect(bodyScroll.calls.some((c) => c.method === 'flex_1')).toBe(true);
    expect(bodyScroll.calls.some((c) => c.method === 'overflow_y_scrollbar')).toBe(true);
    expect(findById(bodyScroll, 'body-marker')).not.toBeNull();

    // Header, close button, and footer live on the outer frame, NOT inside #inspector-body-scroll
    expect(findById(bodyScroll, 'inspector-close')).toBeNull();
    expect(findById(bodyScroll, 'footer-marker')).toBeNull();
    expect(collectText(bodyScroll)).not.toContain('Frame Title');

    const closeBtn = findById(frame, 'inspector-close') as RecordedNode;
    expect(closeBtn).not.toBeNull();
    expect(findById(frame, 'footer-marker')).not.toBeNull();
    expect(collectText(frame)).toContain('Frame Title');

    closeBtn.onClick?.({}, FAKE_CX);
    expect(calls).toEqual(['close']);
  });

  test('renderBodyInspector preserves section order, Own space, Host machine / Placed system, Software, Resources Not reported, and 4-slot footer', () => {
    const { snapshot, planet, crossHostMoon } = makeCrossHostSnapshot();
    const { calls, handlers } = makeInspectorHandlers();

    // 1. Live planet with partial resources, ownSpaceName, related work, and history
    const planetRoot = renderBodyInspector(makeBaseProps(snapshot, { handlers }), planet);
    const bodyScroll = findById(planetRoot, 'inspector-body-scroll') as RecordedNode;
    const orderedText = collectText(bodyScroll);
    const idxNow = orderedText.findIndex((s) => s.includes('Wiring inspector tests'));
    const idxSoftware = orderedText.indexOf('Software');
    const idxOwnSpace = orderedText.indexOf('Own space');
    const idxResources = orderedText.indexOf('RESOURCES');
    const idxRelated = orderedText.indexOf('RELATED WORK');
    const idxHistory = orderedText.indexOf('HISTORY');
    expect(idxNow).toBeGreaterThanOrEqual(0);
    expect(idxSoftware).toBeGreaterThan(idxNow);
    expect(idxOwnSpace).toBeGreaterThan(idxSoftware);
    expect(idxResources).toBeGreaterThan(idxOwnSpace);
    expect(idxRelated).toBeGreaterThan(idxResources);
    expect(idxHistory).toBeGreaterThan(idxRelated);

    expect(orderedText).toContain('Claude Code');
    expect(orderedText).toContain('Lead Space');
    expect(orderedText).toContain('Not reported: token rate, model size');

    // Four-slot footer in exact order: Peek, Assist, Focus, Pin
    const peekBtn = findById(planetRoot, 'act-peek') as RecordedNode;
    const assistBtn = findById(planetRoot, 'act-assist') as RecordedNode;
    const focusBtn = findById(planetRoot, 'act-focus') as RecordedNode;
    const pinBtn = findById(planetRoot, 'act-pin') as RecordedNode;
    expect(collectText(peekBtn)).toEqual(['Peek']);
    expect(collectText(assistBtn)).toEqual(['Assist']);
    expect(collectText(focusBtn)).toEqual(['Focus']);
    expect(collectText(pinBtn)).toEqual(['Pin']);
    peekBtn.onClick?.({}, FAKE_CX);
    assistBtn.onClick?.({}, FAKE_CX);
    focusBtn.onClick?.({}, FAKE_CX);
    pinBtn.onClick?.({}, FAKE_CX);
    expect(calls).toEqual([
      'peek:planet:t1',
      'assist:planet:t1',
      'focus:planet:t1',
      'pin:planet:t1',
    ]);

    // 2. Cross-host moon: Host machine + Placed system, no Own space, Unknown Software,
    //    all-unreported Resources line, and Focus disabled with reason (no paneId)
    const moonRoot = renderBodyInspector(makeBaseProps(snapshot, { handlers }), crossHostMoon);
    const moonText = collectText(moonRoot);
    expect(moonText).toContain('Host machine');
    expect(moonText).toContain('node-r · node-r/t2');
    expect(moonText).toContain('Placed system');
    expect(moonText).toContain('This computer / Alpha');
    expect(moonText).not.toContain('Own space');
    expect(moonText).toContain('Software');
    expect(moonText).toContain('Unknown');
    expect(moonText).toContain('Not reported: account, context, token rate, model size');

    const moonFocus = findById(moonRoot, 'act-focus') as RecordedNode;
    expect(moonFocus.onClick).toBeNull();
    expect(moonFocus.tooltipText).toContain('pane');

    // 3. Demo mode disables all 4 footer buttons with explanatory reasons
    const demoSnap: SimianSpaceSnapshot = { ...snapshot, mode: 'demo' };
    const demoRoot = renderBodyInspector(makeBaseProps(demoSnap, { handlers }), planet);
    for (const id of ['act-peek', 'act-assist', 'act-focus', 'act-pin']) {
      const btn = findById(demoRoot, id) as RecordedNode;
      expect(btn.onClick).toBeNull();
      expect(btn.tooltipText?.toLowerCase()).toContain('demo');
    }
  });

  test('renderCardInspector disables Locate agent without a body and disables GitHub in Demo (enabled in Live)', () => {
    const demoSnap = buildDemoSnapshot(NOW);
    const demoIdx = indexSnapshot(demoSnap);
    const fac = demoSnap.factories[0] as Factory;
    const fIdx = demoIdx.factoryIndexById.get(fac.id);
    const cardWithBody = fac.cards.find((c) => c.bodyId !== null && c.url !== null) as Card;
    const cardWithoutBody: Card = { ...cardWithBody, id: 'c-no-body', bodyId: null };
    const station = fac.stations.find((s) => s.id === cardWithBody.stationId) ?? null;

    // 1. Demo mode: GitHub disabled with Demo tooltip; Locate agent enabled when bodyId present
    const { calls: demoCalls, handlers: demoHandlers } = makeInspectorHandlers();
    const demoRoot = renderCardInspector(
      makeBaseProps(demoSnap, { handlers: demoHandlers }),
      fac,
      fIdx,
      cardWithBody,
      station,
    );
    const demoGh = findById(demoRoot, 'iss-open-gh') as RecordedNode;
    const demoLocate = findById(demoRoot, 'iss-locate-agent') as RecordedNode;
    expect(demoGh.onClick).toBeNull();
    expect(demoGh.tooltipText?.toLowerCase()).toContain('demo');
    expect(demoLocate.onClick).not.toBeNull();
    demoLocate.onClick?.({}, FAKE_CX);
    expect(demoCalls).toEqual([`zoom-planet:${cardWithBody.bodyId}`]);

    // 2. Card without body in Live mode: Locate agent disabled with tooltip; GitHub enabled and opens URL
    const liveSnap: SimianSpaceSnapshot = { ...demoSnap, mode: 'live' };
    const { calls: liveCalls, handlers: liveHandlers } = makeInspectorHandlers();
    const liveRoot = renderCardInspector(
      makeBaseProps(liveSnap, { handlers: liveHandlers }),
      fac,
      fIdx,
      cardWithoutBody,
      station,
    );
    const noBodyLocate = findById(liveRoot, 'iss-locate-agent') as RecordedNode;
    const liveGh = findById(liveRoot, 'iss-open-gh') as RecordedNode;
    expect(noBodyLocate.onClick).toBeNull();
    expect(noBodyLocate.tooltipText).toBe(CARD_AGENT_UNAVAILABLE_TOOLTIP);
    expect(liveGh.onClick).not.toBeNull();
    liveGh.onClick?.({}, FAKE_CX);
    expect(liveCalls).toEqual([`open-url:${cardWithoutBody.url}`]);
  });

  test('renderStationInspector pins heading and filter outside #station-lane-rows, tracks independent laneScrollHandle, and wires exits', () => {
    const demoSnap = buildDemoSnapshot(NOW);
    const demoIdx = indexSnapshot(demoSnap);
    const fac = demoSnap.factories[0] as Factory;
    const fIdx = demoIdx.factoryIndexById.get(fac.id);
    const station = fac.stations.find(
      (s) => s.exits.length >= 2 && (fIdx?.cardsByStation.get(s.id)?.length ?? 0) >= 1,
    ) as Station;
    const laneCards = fIdx?.cardsByStation.get(station.id) ?? [];

    const fakeLaneHandle = { tag: 'lane-scroll-handle' };
    const { calls, handlers } = makeInspectorHandlers();
    const root = renderStationInspector(
      makeBaseProps(demoSnap, {
        handlers,
        laneScrollHandle: fakeLaneHandle,
        canvasHeight: 540,
      }),
      fac,
      fIdx,
      station,
      laneCards,
      false,
    );

    // No outer #inspector-body-scroll; queue uses dedicated #station-lane-rows tracking laneScrollHandle
    expect(findById(root, 'inspector-body-scroll')).toBeNull();
    const laneList = findById(root, 'station-lane-rows') as RecordedNode;
    expect(laneList).not.toBeNull();
    expect(lastCallArg(laneList, 'track_scroll')).toBe(fakeLaneHandle);

    // Header and Station Queue filter sit outside #station-lane-rows
    const rootText = collectText(root);
    expect(rootText).toContain(`${station.code} · ${station.label}`);
    expect(rootText).toContain('STATION QUEUE');
    expect(collectText(laneList)).not.toContain('STATION QUEUE');
    expect(findById(laneList, 'inspector-close')).toBeNull();

    // Clicking a card in the virtualized lane invokes onSelectIssue with stationId
    const firstCard = laneCards[0] as Card;
    laneList.onItemClick?.(firstCard.id, FAKE_CX);

    // Legal exits heading and clickable exit row
    expect(rootText).toContain(`LEGAL EXITS (${station.exits.length})`);
    const firstExit = findById(root, `exit-link-${station.id}-0`) as RecordedNode;
    expect(firstExit).not.toBeNull();
    firstExit.onClick?.({}, FAKE_CX);

    expect(calls[0]).toBe(`select-issue:${firstCard.id}:${station.id}`);
    expect(calls[1]?.startsWith('follow-exit:')).toBe(true);
  });

  test('"Hosted here, shown elsewhere" and Open planet appear and zoom planet in both machine inspector and galaxy scale', () => {
    const { snapshot, remoteMachine, planet, crossHostMoon } = makeCrossHostSnapshot();
    const index = indexSnapshot(snapshot);

    // 1. Machine inspector
    const { calls: inspCalls, handlers: inspHandlers } = makeInspectorHandlers();
    const inspRoot = renderMachineInspector(
      makeBaseProps(snapshot, { handlers: inspHandlers }),
      remoteMachine,
    );
    const inspText = collectText(inspRoot);
    expect(inspText).toContain('HOSTED HERE, SHOWN ELSEWHERE');
    expect(inspText).toContain('Open planet');
    const inspRow = findById(inspRoot, `insp-m-remote-${crossHostMoon.id}`) as RecordedNode;
    expect(inspRow).not.toBeNull();
    inspRow.onClick?.({}, FAKE_CX);
    expect(inspCalls).toEqual([`zoom-planet:${planet.id}`]);

    // 2. Machine (galaxy) scale canvas
    const galaxyCalls: string[] = [];
    const galaxyRoot = renderGalaxyScale({
      t: uiTokens(),
      snapshot,
      index,
      scale: 'machine',
      scan: 'status',
      machineId: remoteMachine.id,
      systemId: null,
      planetId: null,
      selection: { kind: 'none' },
      reducedMotion: false,
      preferDirectoriesWhenEmpty: true,
      nowMs: NOW,
      canvasWidth: 1280,
      canvasHeight: 760,
      expandedLists: new Set<string>(),
      handlers: {
        onClickMachine: () => {},
        onZoomMachine: () => {},
        onClickSystem: () => {},
        onZoomSystem: () => {},
        onClickPlanet: () => {},
        onSelectPlanet: () => {},
        onZoomPlanet: (id: string) => galaxyCalls.push(`zoom-planet:${id}`),
        onSelectExchange: () => {},
        onSelectWorkstation: () => {},
        onJumpToIssue: () => {},
        onToggleExpandedList: () => {},
      },
    });
    const remoteCard = findById(galaxyRoot, 'galaxy-remote-helpers') as RecordedNode;
    expect(remoteCard).not.toBeNull();
    const remoteCardText = collectText(remoteCard);
    expect(remoteCardText).toContain('Hosted here, shown elsewhere');
    expect(remoteCardText).toContain('Open planet');
    const galaxyRow = findById(galaxyRoot, `galaxy-remote-${crossHostMoon.id}`) as RecordedNode;
    expect(galaxyRow).not.toBeNull();
    galaxyRow.onClick?.({}, FAKE_CX);
    expect(galaxyCalls).toEqual([`zoom-planet:${planet.id}`]);
  });
});

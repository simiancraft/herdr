import { describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { eventsModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Body,
  ExchangeItem,
  SelectionTarget,
  WorkstationItem,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  collectTooltips,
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
const { demoDockLayout } = await importMod<{
  demoDockLayout: (zones: {
    exchangesZone: RecordedNode;
    assignmentsZone: RecordedNode;
    workstationsZone: RecordedNode;
  }) => RecordedNode;
}>('views/demo/layout.ts');
const { renderSystemDemoDock, renderShuttleLink } = await importMod<{
  renderSystemDemoDock: (props: Record<string, unknown>) => RecordedNode;
  renderShuttleLink: (props: Record<string, unknown>) => RecordedNode;
}>('views/demo/dock.ts');
const { renderExchangeInspector } = await importMod<{
  renderExchangeInspector: (props: Record<string, unknown>, ex: ExchangeItem) => RecordedNode;
}>('views/demo/exchange.ts');
const { renderWorkstationInspector } = await importMod<{
  renderWorkstationInspector: (props: Record<string, unknown>, ws: WorkstationItem) => RecordedNode;
}>('views/demo/workstation.ts');

const NOW = 1_760_000_000_000;

function makeTrackingCx(): { cx: { stop_propagation: () => void }; stopped: () => number } {
  let stopCount = 0;
  return {
    cx: {
      stop_propagation: () => {
        stopCount += 1;
      },
    },
    stopped: () => stopCount,
  };
}

function makeDockHandlers() {
  const calls = {
    exchanges: [] as string[],
    workstations: [] as string[],
    jumps: [] as Array<{ factoryId: string; cardKey: string }>,
    toggledLists: [] as string[],
  };
  return {
    calls,
    handlers: {
      onSelectExchange: (id: string) => {
        calls.exchanges.push(id);
      },
      onSelectWorkstation: (id: string) => {
        calls.workstations.push(id);
      },
      onJumpToIssue: (factoryId: string, cardKey: string) => {
        calls.jumps.push({ factoryId, cardKey });
      },
      onToggleExpandedList: (key: string) => {
        calls.toggledLists.push(key);
      },
    },
  };
}

function makeInspectorProps(selection: SelectionTarget) {
  const snapshot = buildDemoSnapshot(NOW);
  const index = indexSnapshot(snapshot);
  const t = uiTokens();
  const selectedPlanets: string[] = [];
  let closed = 0;

  return {
    snapshot,
    index,
    selectedPlanets,
    closedCount: () => closed,
    props: {
      t,
      snapshot,
      index,
      selection,
      bodyActionsFor: () => ({
        peek: { enabled: true, reason: null },
        assist: { enabled: true, reason: null },
        focus: { enabled: true, reason: null },
        pin: { enabled: true, reason: null },
      }),
      attentionAssistFor: () => ({ enabled: true, reason: null }),
      externalUrlActionFor: () => ({ enabled: true, reason: null }),
      eventsPresentation: eventsModePresentation('demo'),
      nowMs: NOW,
      canvasHeight: 600,
      expandedLists: new Set<string>(),
      laneFilter: '',
      laneSearchInput: makeFakeInputState({ placeholder: 'Filter' }),
      familyKey: null,
      family: null,
      handlers: {
        onCloseInspector: () => {
          closed += 1;
        },
        onZoomMachine: () => {},
        onZoomSystem: () => {},
        onZoomPlanet: () => {},
        onSelectPlanet: (bodyId: string) => {
          selectedPlanets.push(bodyId);
        },
        onSelectExchange: () => {},
        onSelectWorkstation: () => {},
        onSelectIssue: () => {},
        onFollowStationExit: () => {},
        onStepStationExits: () => {},
        onBackToStation: () => {},
        onJumpToIssue: () => {},
        onShowFamily: () => {},
        onPeekAgent: () => {},
        onAssistAgent: () => {},
        onFocusAgent: () => {},
        onTogglePinAgent: () => {},
        onOpenExternalUrl: () => {},
        onToggleExpandedList: () => {},
      },
    },
  };
}

function hasStartEllipsisDescendant(root: RecordedNode, expectedText: string): boolean {
  const hasCall = root.calls.some((call) => call.method === 'text_ellipsis_start');
  if (hasCall && root.texts.includes(expectedText)) {
    return true;
  }
  return root.childNodes.some((child) => hasStartEllipsisDescendant(child, expectedText));
}

describe('views/demo layout and dock', () => {
  test('demoDockLayout arranges exchanges, assignments, and workstations zones side by side', () => {
    const exchangesZone = createNode('v_flex');
    exchangesZone.idName = 'zone-ex';
    const assignmentsZone = createNode('v_flex');
    assignmentsZone.idName = 'zone-asgn';
    const workstationsZone = createNode('v_flex');
    workstationsZone.idName = 'zone-ws';

    const layout = demoDockLayout({ exchangesZone, assignmentsZone, workstationsZone });
    expect(layout.kind).toBe('h_flex');
    expect(layout.childNodes.map((child) => child.idName)).toEqual([
      'zone-ex',
      'zone-asgn',
      'zone-ws',
    ]);
  });

  test('renderSystemDemoDock shows empty-state cards when all three lists are empty', () => {
    const { handlers } = makeDockHandlers();
    const root = renderSystemDemoDock({
      t: uiTokens(),
      sysExchanges: [],
      assignedPeers: [],
      sysWorkstations: [],
      expandedLists: new Set<string>(),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers,
    });

    const text = collectText(root);
    expect(text).toContain('No observed exchanges yet');
    expect(text).toContain('No linked factory assignments');
    expect(text).toContain('No checkout data reported');
    expect(findById(root, 'dock-ex-toggle')).toBeNull();
    expect(findById(root, 'dock-asgn-toggle')).toBeNull();
    expect(findById(root, 'dock-ws-toggle')).toBeNull();
  });

  test('renderSystemDemoDock truncates long lists, expands and collapses via disclosure toggles, and stops propagation', () => {
    const snapshot = buildDemoSnapshot(NOW);
    const baseBody = snapshot.bodies[0];
    const baseWs = snapshot.workstations[0];
    expect(baseBody).toBeDefined();
    expect(baseWs).toBeDefined();
    if (!(baseBody && baseWs)) return;

    const exchanges: ExchangeItem[] = Array.from({ length: 5 }, (_, i) => ({
      id: `ex-${i + 1}`,
      atMs: NOW - (i + 1) * 60_000,
      fromId: 'planet-arch',
      fromLabel: 'Architect',
      toId: 'planet-design',
      toLabel: 'Designer',
      systemId: 'sys-nav',
      summary: `Exchange summary ${i + 1}`,
      body: null,
    }));
    const peers: Body[] = Array.from({ length: 8 }, (_, i) => ({
      ...baseBody,
      id: `peer-${i + 1}`,
      label: `Agent ${i + 1}`,
      factoryId: 'fac-nebula',
      cardKey: `example/nebula-factory#${200 + i}`,
      cardNumber: 200 + i,
      cardTitle: `Card title ${i + 1}`,
    }));
    const workstations: WorkstationItem[] = Array.from({ length: 7 }, (_, i) => ({
      ...baseWs,
      id: `ws-${i + 1}`,
      repository: `example/repo-${i + 1}`,
      path: `~/work/deep/nested/checkout-${i + 1}`,
    }));

    const { handlers, calls } = makeDockHandlers();
    const collapsed = renderSystemDemoDock({
      t: uiTokens(),
      sysExchanges: exchanges,
      assignedPeers: peers,
      sysWorkstations: workstations,
      expandedLists: new Set<string>(),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers,
    });

    expect(findById(collapsed, 'dock-ex-ex-3')).not.toBeNull();
    expect(findById(collapsed, 'dock-ex-ex-4')).toBeNull();
    expect(findById(collapsed, 'dock-asgn-peer-6')).not.toBeNull();
    expect(findById(collapsed, 'dock-asgn-peer-7')).toBeNull();
    expect(findById(collapsed, 'dock-ws-ws-6')).not.toBeNull();
    expect(findById(collapsed, 'dock-ws-ws-7')).toBeNull();

    const exToggle = findById(collapsed, 'dock-ex-toggle');
    const asgnToggle = findById(collapsed, 'dock-asgn-toggle');
    const wsToggle = findById(collapsed, 'dock-ws-toggle');
    expect(exToggle && collectText(exToggle).join(' ')).toContain('+2 more · Show all 5');
    expect(asgnToggle && collectText(asgnToggle).join(' ')).toContain('+2 more · Show all 8');
    expect(wsToggle && collectText(wsToggle).join(' ')).toContain('+1 more · Show all 7');

    const { cx, stopped } = makeTrackingCx();
    exToggle?.onClick?.({}, cx);
    asgnToggle?.onClick?.({}, cx);
    wsToggle?.onClick?.({}, cx);
    expect(calls.toggledLists).toEqual(['dock-exchanges', 'dock-assignments', 'dock-workstations']);
    expect(stopped()).toBe(3);

    const expanded = renderSystemDemoDock({
      t: uiTokens(),
      sysExchanges: exchanges,
      assignedPeers: peers,
      sysWorkstations: workstations,
      expandedLists: new Set(['dock-exchanges', 'dock-assignments', 'dock-workstations']),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers,
    });
    expect(findById(expanded, 'dock-ex-ex-5')).not.toBeNull();
    expect(findById(expanded, 'dock-asgn-peer-8')).not.toBeNull();
    expect(findById(expanded, 'dock-ws-ws-7')).not.toBeNull();
    expect(collectText(findById(expanded, 'dock-ex-toggle') as RecordedNode).join(' ')).toContain(
      'Show top 3',
    );
    expect(collectText(findById(expanded, 'dock-asgn-toggle') as RecordedNode).join(' ')).toContain(
      'Show top 6',
    );
    expect(collectText(findById(expanded, 'dock-ws-toggle') as RecordedNode).join(' ')).toContain(
      'Show top 6',
    );
  });

  test('renderSystemDemoDock wires selection clicks with stop-propagation and renders start-ellipsis workstation paths', () => {
    const snapshot = buildDemoSnapshot(NOW);
    const t = uiTokens();
    const ex = snapshot.exchanges[0];
    const peer = snapshot.bodies[0];
    const baseWs = snapshot.workstations[0];
    expect(ex && peer && baseWs).toBeTruthy();
    if (!(ex && peer && baseWs)) return;

    const longPath = '/srv/builds/workspaces/organizations/nebula/deep/checkout/worktree';
    const ws: WorkstationItem = {
      ...baseWs,
      id: 'ws-long',
      repository: 'example/very-long-organization/nebula-core-service',
      path: longPath,
    };

    const { handlers, calls } = makeDockHandlers();
    const root = renderSystemDemoDock({
      t,
      sysExchanges: [ex],
      assignedPeers: [peer],
      sysWorkstations: [ws],
      expandedLists: new Set<string>(),
      selection: { kind: 'exchange', exchangeId: ex.id },
      nowMs: NOW,
      handlers,
    });

    const exCard = findById(root, `dock-ex-${ex.id}`);
    const asgnCard = findById(root, `dock-asgn-${peer.id}`);
    const wsCard = findById(root, 'dock-ws-ws-long');
    expect(exCard).not.toBeNull();
    expect(asgnCard).not.toBeNull();
    expect(wsCard).not.toBeNull();
    if (!(exCard && asgnCard && wsCard)) return;

    expect(lastCallArg(exCard, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(wsCard, 'border_color')).toBe(t.hairline);
    expect(hasStartEllipsisDescendant(wsCard, longPath)).toBe(true);
    expect(hasStartEllipsisDescendant(wsCard, ws.repository)).toBe(true);
    expect(wsCard.tooltipText).toBe(longPath);

    const { cx, stopped } = makeTrackingCx();
    exCard.onClick?.({}, cx);
    asgnCard.onClick?.({}, cx);
    wsCard.onClick?.({}, cx);
    expect(calls.exchanges).toEqual([ex.id]);
    expect(calls.jumps).toEqual([{ factoryId: peer.factoryId ?? '', cardKey: peer.cardKey ?? '' }]);
    expect(calls.workstations).toEqual(['ws-long']);
    expect(stopped()).toBe(3);
  });

  test('renderShuttleLink renders strip, forward inline, and reverse inline variants with stop-propagation', () => {
    const snapshot = buildDemoSnapshot(NOW);
    const t = uiTokens();
    const ex = snapshot.exchanges[0];
    expect(ex).toBeDefined();
    if (!ex) return;

    const { handlers, calls } = makeDockHandlers();
    const strip = renderShuttleLink({
      t,
      exchange: ex,
      selected: true,
      emphasized: false,
      nowMs: NOW,
      handlers,
      variant: 'strip',
    });
    expect(collectText(strip)).toContain(`${ex.fromLabel} -> ${ex.toLabel}`);
    expect(lastCallArg(strip, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(strip, 'border_color')).toBe(t.cyan);

    const inlineForward = renderShuttleLink({
      t,
      exchange: ex,
      selected: false,
      emphasized: false,
      nowMs: NOW,
      handlers,
      variant: 'inline',
      direction: 'forward',
    });
    expect(collectText(inlineForward)).toContain('· · ▷');
    expect(lastCallArg(inlineForward, 'bg')).toBe(t.panelBg);

    const inlineReverse = renderShuttleLink({
      t,
      exchange: ex,
      selected: false,
      emphasized: true,
      nowMs: NOW,
      handlers,
      variant: 'inline',
      direction: 'reverse',
    });
    expect(collectText(inlineReverse)).toContain('◁ · ·');
    expect(lastCallArg(inlineReverse, 'bg')).toBe(t.cyanFill);
    expect(inlineReverse.tooltipText).toBe(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`);

    const { cx, stopped } = makeTrackingCx();
    strip.onClick?.({}, cx);
    inlineForward.onClick?.({}, cx);
    inlineReverse.onClick?.({}, cx);
    expect(calls.exchanges).toEqual([ex.id, ex.id, ex.id]);
    expect(stopped()).toBe(3);
  });
});

describe('views/demo inspectors', () => {
  test('renderExchangeInspector displays metadata, payload fallback, and Sender/Recipient navigation actions', () => {
    const { snapshot, props, selectedPlanets } = makeInspectorProps({
      kind: 'exchange',
      exchangeId: 'ex-1',
    });
    const ex = snapshot.exchanges[0];
    expect(ex).toBeDefined();
    if (!ex) return;

    const withBody = renderExchangeInspector(props, ex);
    const bodyText = collectText(withBody);
    expect(bodyText).toContain('Observed Shuttle');
    expect(bodyText).toContain(ex.summary);
    expect(bodyText).toContain(ex.body ?? '');

    const fromBtn = findById(withBody, 'ex-goto-from');
    const toBtn = findById(withBody, 'ex-goto-to');
    expect(fromBtn).not.toBeNull();
    expect(toBtn).not.toBeNull();

    const { cx, stopped } = makeTrackingCx();
    fromBtn?.onClick?.({}, cx);
    toBtn?.onClick?.({}, cx);
    expect(selectedPlanets).toEqual([ex.fromId, ex.toId]);
    expect(stopped()).toBe(2);

    const withoutBody = renderExchangeInspector(props, { ...ex, body: null });
    expect(collectText(withoutBody)).toContain(
      'Message body not retained under current recording policy.',
    );
  });

  test('renderWorkstationInspector renders start-ellipsis paths, process empty state, and clickable associated agents', () => {
    const { snapshot, props, selectedPlanets } = makeInspectorProps({
      kind: 'workstation',
      workstationId: 'ws-nav-main',
    });
    const baseWs = snapshot.workstations[0];
    expect(baseWs).toBeDefined();
    if (!baseWs) return;

    const longPath = '/workspace/clients/nebula/subsystems/navigation/core-checkout';
    const ws: WorkstationItem = {
      ...baseWs,
      path: longPath,
      activeProcesses: [],
      branch: null,
      hasConflicts: null,
      changedFiles: null,
    };

    const root = renderWorkstationInspector(props, ws);
    const text = collectText(root);
    const tooltips = collectTooltips(root);

    expect(text).toContain('Workstation · detached');
    expect(text).toContain('No background build processes observed');
    expect(text).toContain('Unknown');
    expect(tooltips).toContain(longPath);

    const pathRow = findById(root, `insp-ws-path-${ws.id}`);
    const repoRow = findById(root, `insp-ws-repo-${ws.id}`);
    expect(pathRow).not.toBeNull();
    expect(repoRow).not.toBeNull();
    if (pathRow && repoRow) {
      expect(hasStartEllipsisDescendant(pathRow, longPath)).toBe(true);
      expect(hasStartEllipsisDescendant(repoRow, ws.repository)).toBe(true);
    }

    const firstBodyId = ws.bodyIds[0];
    expect(firstBodyId).toBeDefined();
    if (!firstBodyId) return;
    const agentRow = findById(root, `ws-agent-${firstBodyId}`);
    expect(agentRow).not.toBeNull();

    const { cx, stopped } = makeTrackingCx();
    agentRow?.onClick?.({}, cx);
    expect(selectedPlanets).toEqual([firstBodyId]);
    expect(stopped()).toBe(1);
  });
});

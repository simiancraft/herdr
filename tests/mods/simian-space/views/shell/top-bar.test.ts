/**
 * Behavioral UI tests for the Simian Space top header strip (`ui/shell/top-bar.ts`):
 * - All crumb and full `All / Machine / System / Planet` breadcrumb path with real names
 * - 640px narrow-mode preservation and breadcrumb-first shortening
 * - Fixed pill widths across count and load-state changes
 * - Scan selector (Live vs Demo, narrow cycling, click handler)
 * - Needs you, Decisions, Live/Demo toggle (`DEMO` badge), and overlay Close
 */

import { describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import { shellModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  RawTerminal,
  SimianSpaceSnapshot,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
  signsOf,
} from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderTopBar } = await importMod<{
  renderTopBar: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/top-bar.ts');

const NOW = 1_760_000_000_000;
const FAKE_CX = { stop_propagation: () => {} };

function makeTerminal(
  overrides: Partial<RawTerminal> & { address: string; name: string },
): RawTerminal {
  return {
    state: 'live',
    template: null,
    title: overrides.name,
    parent: null,
    cwd: '/work/repo',
    foregroundCwd: '/work/repo',
    status: 'working',
    app: 'claude',
    statusMessage: null,
    blockedKind: null,
    statusMs: NOW - 10_000,
    programName: 'claude',
    spaceLabel: 'sp-1',
    argv: ['claude'],
    foregroundArgv: ['claude'],
    ...overrides,
  };
}

function makeTrackingHandlers() {
  const calls: string[] = [];
  const handlers = {
    onBack: () => calls.push('back'),
    onCrumbUniverse: () => calls.push('crumb:all'),
    onCrumbMachine: (id: string) => calls.push(`crumb:machine:${id}`),
    onCrumbSystem: (id: string) => calls.push(`crumb:system:${id}`),
    onSelectScan: (scan: string) => calls.push(`scan:${scan}`),
    onOpenNeedsYou: () => calls.push('needs-you'),
    onOpenFactoryDecisions: () => calls.push('decisions'),
    onToggleDemo: () => calls.push('toggle-demo'),
    onCloseOverlay: () => calls.push('close-overlay'),
    onSelectTab: () => {},
    onAddFactory: () => {},
    onSelectFactory: () => {},
    onStepPeer: () => {},
    onOpenSystem: () => {},
    onSelectEvent: () => {},
    onReturnToLive: () => {},
    onToggleReducedMotion: () => {},
  };
  return { calls, handlers };
}

test('questions and failed helpers share the header but keep distinct counts', () => {
  const snap = buildDemoSnapshot(NOW);
  const source = snap.bodies.find((b) => b.role === 'moon');
  if (!source) throw new Error('missing moon');
  const agent = { ...source, id: 'another-helper', address: 'another' };
  snap.bodies.push(agent);

  agent.status = 'error';
  const summary = indexSnapshot(snap).attention;
  expect(summary.failed).toEqual([agent]);
  expect(summary.byMachine.get(agent.placedMachineId)).toBe(1);
  expect(summary.bySystem.get(agent.systemId)).toBe(1);
  const label = (narrowWindow = false) => signsOf(renderTopBar(makeProps(snap, { narrowWindow })));
  expect(label()).toContain(`Needs you ${summary.questions} · 1 failed`);
  expect(label(true)).toContain(`[attention] [failed] ${summary.questions} 1`);
  snap.attentionQueue = [];
  expect(label()).toContain('1 failed');
  expect(label()).not.toContain('Needs you 0');
  expect(label(true)).toContain('[failed]');
  expect(label(true)).not.toContain('[attention] [failed]');
  agent.status = 'working';
  expect(label()).not.toContain('1 failed');
});

function makeProps(
  snap: SimianSpaceSnapshot,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const mode = snap.mode;
  return {
    t: uiTokens(),
    snapshot: snap,
    index: indexSnapshot(snap),
    tab: 'universe',
    scale: 'all',
    scan: 'activity',
    machineId: snap.machines[0]?.id ?? null,
    systemId: snap.systems[0]?.id ?? null,
    planetId: snap.bodies[0]?.id ?? null,
    factoryId: snap.factories[0]?.id ?? null,
    canGoBack: true,
    isOverlay: false,
    narrowWindow: false,
    inspectorOpen: false,
    replayEventId: null,
    reducedMotion: true,
    modePresentation: shellModePresentation(mode),
    nowMs: NOW,
    handlers: makeTrackingHandlers().handlers,
    ...overrides,
  };
}

function oneMachine(): SimianSpaceSnapshot {
  return buildLiveSnapshot(
    {
      machines: [{ name: 'atlas-node', layout: 'ready' }],
      spaces: [],
      agents: [],
      panes: [],
      terminals: [makeTerminal({ address: 'atlas-node/t1', name: 'scout' })],
    },
    NOW,
  );
}

describe('Top bar behavioral tests', () => {
  test('renders All crumb at universe scale and full All / Machine / System / Planet path with real names and clickable crumbs', () => {
    const snap = buildLiveSnapshot(
      {
        machines: [{ name: 'atlas-node', layout: 'ready' }],
        spaces: [
          {
            id: 'atlas-node/sp-1',
            name: 'Telemetry',
            named: true,
            folder: '/work/telemetry',
            machine: 'atlas-node',
            branch: 'main',
            active: true,
          },
        ],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({
            address: 'atlas-node/t1',
            name: 'Helios',
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const machine = snap.machines.find((m) => m.id === 'machine:atlas-node');
    const sys = snap.systems.find((s) => s.id === 'sys:atlas-node/sp-1');
    const planet = snap.bodies.find((b) => b.address === 'atlas-node/t1');
    expect(machine && sys && planet).toBeTruthy();
    if (!(machine && sys && planet)) return;

    // 1. Scale 'all': shows 'All' crumb and omits machine/system crumbs
    const allRoot = renderTopBar(
      makeProps(snap, {
        scale: 'all',
        machineId: machine.id,
        systemId: sys.id,
        planetId: planet.id,
      }),
    );
    expect(collectText(findById(allRoot, 'crumb-universe') as RecordedNode)).toEqual(['All']);
    expect(findById(allRoot, 'crumb-machine')).toBeNull();
    expect(findById(allRoot, 'crumb-system')).toBeNull();

    // 2. Scale 'planet': shows All / atlas-node / Telemetry / Helios and wires crumb clicks
    const { calls, handlers } = makeTrackingHandlers();
    const planetRoot = renderTopBar(
      makeProps(snap, {
        scale: 'planet',
        machineId: machine.id,
        systemId: sys.id,
        planetId: planet.id,
        handlers,
      }),
    );
    const crumbAll = findById(planetRoot, 'crumb-universe') as RecordedNode;
    const crumbMach = findById(planetRoot, 'crumb-machine') as RecordedNode;
    const crumbSys = findById(planetRoot, 'crumb-system') as RecordedNode;
    expect(collectText(crumbAll)).toEqual(['All']);
    expect(collectText(crumbMach)).toEqual(['atlas-node']);
    expect(collectText(crumbSys)).toEqual(['Telemetry']);
    expect(collectText(planetRoot)).toContain('Helios');

    crumbAll.onClick?.({}, FAKE_CX);
    crumbMach.onClick?.({}, FAKE_CX);
    crumbSys.onClick?.({}, FAKE_CX);
    expect(calls).toEqual(['crumb:all', `crumb:machine:${machine.id}`, `crumb:system:${sys.id}`]);
  });

  test('at 640px (narrowWindow), preserves Back, view title, scan control, Needs you, Decisions, and mode switch while shortening breadcrumb first', () => {
    const demoSnap = buildDemoSnapshot(NOW);
    const sys0 = demoSnap.systems[0];
    const planet0 = demoSnap.bodies.find((b) => b.id === sys0?.planetIds[0]);
    expect(sys0 && planet0).toBeTruthy();
    if (!(sys0 && planet0)) return;

    const narrowRoot = renderTopBar(
      makeProps(demoSnap, {
        scale: 'system',
        machineId: sys0.machineId,
        systemId: sys0.id,
        planetId: planet0.id,
        narrowWindow: true,
        canGoBack: true,
      }),
    );

    // Essential controls preserved
    const backBtn = findById(narrowRoot, 'top-back') as RecordedNode;
    const scanCluster = findById(narrowRoot, 'top-scan-cluster') as RecordedNode;
    const needsBtn = findById(narrowRoot, 'top-needs-you') as RecordedNode;
    const decBtn = findById(narrowRoot, 'top-factory-decisions') as RecordedNode;
    const modeBtn = findById(narrowRoot, 'top-demo-toggle') as RecordedNode;
    expect(backBtn).not.toBeNull();
    expect(scanCluster).not.toBeNull();
    expect(needsBtn).not.toBeNull();
    expect(decBtn).not.toBeNull();
    expect(modeBtn).not.toBeNull();
    expect(collectText(needsBtn)).toEqual([String(demoSnap.attentionQueue.length)]);
    expect(collectText(decBtn)).toEqual([String(demoSnap.factories[0]?.decisionCount ?? 0)]);
    const title = findById(narrowRoot, 'view-title');
    expect(title && lastCallArg(title, 'accessibility_label')).toBe('SYSTEM');

    // Breadcrumb shortened: multi-crumb bar replaced by single truncating context text inside flexing left cluster
    expect(findById(narrowRoot, 'crumb-universe')).toBeNull();
    const leftCluster = narrowRoot.childNodes[0] as RecordedNode;
    expect(leftCluster.calls.some((c) => c.method === 'flex_1')).toBe(true);
    expect(leftCluster.calls.some((c) => c.method === 'overflow_hidden')).toBe(true);
    const contextNode = leftCluster.childNodes.find((n) =>
      collectText(n).join(' ').includes(`${sys0.machineName} / ${sys0.name}`),
    );
    expect(contextNode).toBeDefined();
    expect(contextNode?.calls.some((c) => c.method === 'truncate')).toBe(true);
  });

  test('a planet’s own screen keeps its name and both steps, and drops its title among many scans', () => {
    const snap = buildDemoSnapshot(NOW);
    const system = snap.systems.find(({ planetIds }) => planetIds.length > 1);
    const planet = snap.bodies.find(({ id }) => id === system?.planetIds[0]);
    if (!(system && planet)) throw new Error('missing a system with two planets');
    const place = { scale: 'planet', systemId: system.id, planetId: planet.id };
    for (const narrowWindow of [false, true]) {
      const root = renderTopBar(makeProps(snap, { ...place, narrowWindow }));
      expect(findById(root, 'planet-prev')).not.toBeNull();
      expect(findById(root, 'planet-next')).not.toBeNull();
      expect(collectText(root)).toContain(planet.label);
      // In a narrow window one scan stands for all, so the title has room again.
      expect(findById(root, 'view-title') === null).toBe(!narrowWindow);
    }
  });

  test('keeps fixed pill widths across count changes and distinguishes Live vs Demo scans, DEMO badge, and handlers', () => {
    const demoSnap = buildDemoSnapshot(NOW);
    const liveSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [
          {
            id: 'sp-1',
            name: 'Core',
            named: true,
            folder: null,
            machine: null,
            branch: null,
            active: true,
          },
        ],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'BlockedOne',
            status: 'blocked',
            blockedKind: 'permission',
            statusMessage: 'Allow?',
          }),
        ],
      },
      NOW,
    );

    const { calls: liveCalls, handlers: liveHandlers } = makeTrackingHandlers();
    const liveRoot = renderTopBar(
      makeProps(liveSnap, {
        isOverlay: true,
        canGoBack: true,
        handlers: liveHandlers,
      }),
    );

    // Live has no messages and no accounts to ask about.
    expect(findById(liveRoot, 'scan-activity')).not.toBeNull();
    expect(findById(liveRoot, 'scan-attention')).not.toBeNull();
    expect(findById(liveRoot, 'scan-communication')).toBeNull();
    expect(findById(liveRoot, 'scan-ownership')).toBeNull();
    expect(collectText(findById(liveRoot, 'top-demo-toggle') as RecordedNode)).toEqual(['LIVE']);
    expect(collectText(findById(liveRoot, 'top-needs-you') as RecordedNode)).toEqual([
      'Needs you 1',
    ]);
    expect(lastCallArg(findById(liveRoot, 'top-needs-you') as RecordedNode, 'w')).toBe(122);
    expect(lastCallArg(findById(liveRoot, 'top-demo-toggle') as RecordedNode, 'w')).toBe(66);

    // Clicking Back, scan, Needs you, Demo toggle, Close fires expected handlers
    findById(liveRoot, 'top-back')?.onClick?.({}, FAKE_CX);
    findById(liveRoot, 'scan-attention')?.onClick?.({}, FAKE_CX);
    findById(liveRoot, 'top-needs-you')?.onClick?.({}, FAKE_CX);
    findById(liveRoot, 'top-demo-toggle')?.onClick?.({}, FAKE_CX);
    findById(liveRoot, 'top-close-overlay')?.onClick?.({}, FAKE_CX);
    expect(liveCalls).toEqual([
      'back',
      'scan:attention',
      'needs-you',
      'toggle-demo',
      'close-overlay',
    ]);

    // Demo wide: exposes all 6 scans, DEMO badge, Decisions pill with fixed width 118
    const { calls: demoCalls, handlers: demoHandlers } = makeTrackingHandlers();
    const demoWide = renderTopBar(makeProps(demoSnap, { handlers: demoHandlers }));
    for (const scanId of [
      'scan-activity',
      'scan-attention',
      'scan-communication',
      'scan-consumption',
      'scan-context',
      'scan-ownership',
    ]) {
      expect(findById(demoWide, scanId), scanId).not.toBeNull();
    }
    expect(collectText(findById(demoWide, 'top-demo-toggle') as RecordedNode)).toEqual(['DEMO']);
    const demoDec = findById(demoWide, 'top-factory-decisions') as RecordedNode;
    expect(demoDec).not.toBeNull();
    expect(lastCallArg(demoDec, 'w')).toBe(118);
    expect(collectText(demoDec)).toEqual([
      `Decisions ${demoSnap.factories[0]?.decisionCount ?? 0}`,
    ]);
    demoDec.onClick?.({}, FAKE_CX);
    expect(demoCalls).toEqual(['decisions']);

    // Demo narrow: cycles scan on click (Activity -> Attention)
    const { calls: narrowDemoCalls, handlers: narrowDemoHandlers } = makeTrackingHandlers();
    const demoNarrow = renderTopBar(
      makeProps(demoSnap, { narrowWindow: true, scan: 'activity', handlers: narrowDemoHandlers }),
    );
    const cycleChip = findById(demoNarrow, 'scan-activity') as RecordedNode;
    expect(cycleChip).not.toBeNull();
    expect(findById(demoNarrow, 'scan-attention')).toBeNull();
    cycleChip.onClick?.({}, FAKE_CX);
    expect(narrowDemoCalls).toEqual(['scan:attention']);
  });

  test('a short header drops the names of scans side by side, a tight one every name and every empty place', () => {
    const live = oneMachine();
    const demo = buildDemoSnapshot(NOW);
    const drawn = (snapshot: SimianSpaceSnapshot, headerRoom: string) =>
      renderTopBar(
        makeProps(snapshot, {
          narrowWindow: true,
          isOverlay: true,
          headerRoom,
          // All machines of Live have two scans, a system of the demo six.
          modePresentation: shellModePresentation(
            snapshot.mode,
            snapshot.mode === 'live' ? 'all' : 'system',
          ),
        }),
      );
    const scans = (root: RecordedNode) =>
      collectText(findById(root, 'top-scan-cluster') as RecordedNode);

    expect(scans(drawn(live, 'middle'))).toEqual(['Activity', 'Attention']);
    expect(scans(drawn(live, 'short'))).toEqual([]);
    expect(scans(drawn(live, 'tight'))).toEqual([]);
    expect(scans(drawn(demo, 'short'))).toEqual(['Activity']);
    expect(scans(drawn(demo, 'tight'))).toEqual([]);

    const mark = findById(drawn(live, 'short'), 'scan-attention') as RecordedNode;
    expect(lastCallArg(mark, 'accessibility_label')).toBe('Attention');
    expect(mark.tooltipText).toStartWith('Attention · ');

    // Every control stays; without a decision the tight header keeps no place for one.
    for (const headerRoom of ['wide', 'middle', 'short', 'tight']) {
      for (const snapshot of [live, demo]) {
        const root = drawn(snapshot, headerRoom);
        for (const id of ['top-back', 'top-needs-you', 'top-demo-toggle', 'top-close-overlay'])
          expect(findById(root, id), `${id} ${headerRoom}`).not.toBeNull();
      }
    }
    const controls = (headerRoom: string) => drawn(live, headerRoom).childNodes.at(-1)?.childNodes;
    expect(controls('short')).toHaveLength(4);
    expect(controls('tight')).toHaveLength(3);
  });

  test('six scans side by side lose their names below the widest header, two keep them', () => {
    const shown = (
      snapshot: SimianSpaceSnapshot,
      headerRoom: string,
      place: 'all' | 'system' = 'system',
    ) => {
      const modePresentation = shellModePresentation(snapshot.mode, place);
      const root = renderTopBar(makeProps(snapshot, { headerRoom, modePresentation }));
      return collectText(findById(root, 'top-scan-cluster') as RecordedNode);
    };
    const demo = buildDemoSnapshot(NOW);
    expect(shown(demo, 'wide')).toHaveLength(6);
    expect(shown(demo, 'middle')).toEqual([]);
    expect(shown(oneMachine(), 'middle', 'all')).toEqual(['Activity', 'Attention']);
  });

  test('a scan without a number stands there disabled and says what is missing, and a press leads past it', () => {
    const scanGaps = new Map([['consumption', 'Nothing read yet.']]);
    const live = oneMachine();
    for (const headerRoom of ['wide', 'middle']) {
      const { calls, handlers } = makeTrackingHandlers();
      const root = renderTopBar(makeProps(live, { headerRoom, scanGaps, handlers }));
      const chip = findById(root, 'scan-consumption');
      expect(chip?.onClick, headerRoom).toBeNull();
      expect(chip?.tooltipText, headerRoom).toEndWith('Nothing read yet.');
      findById(root, 'scan-context')?.onClick?.({}, FAKE_CX);
      expect(calls, headerRoom).toEqual(['scan:context']);
    }
    const { calls, handlers } = makeTrackingHandlers();
    const narrow = renderTopBar(
      makeProps(live, { narrowWindow: true, scan: 'attention', scanGaps, handlers }),
    );
    const chip = findById(narrow, 'scan-attention');
    expect(chip?.tooltipText).toBe('Next scan · Context\nNothing read yet.');
    chip?.onClick?.({}, FAKE_CX);
    expect(calls).toEqual(['scan:context']);
  });

  test('in a tight header the scans give way, never the controls at the right end', () => {
    const root = renderTopBar(
      makeProps(buildDemoSnapshot(NOW), { isOverlay: true, headerRoom: 'tight' }),
    );
    const methods = (node: RecordedNode | null | undefined) =>
      node?.calls.map((call) => call.method);
    expect(methods(findById(root, 'top-scan-cluster'))).toContain('overflow_hidden');
    expect(methods(findById(root, 'top-scan-cluster'))).not.toContain('flex_none');
    expect(methods(root.childNodes.at(-1))).toContain('flex_none');
    expect(findById(root.childNodes.at(-1) as RecordedNode, 'top-close-overlay')).not.toBeNull();
  });
});

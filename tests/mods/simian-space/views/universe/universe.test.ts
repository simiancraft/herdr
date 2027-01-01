import { describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  areMoonsClearOfEachOther,
  computeHelperPillRect,
  computeSystemRowLayout,
  isMoonClearOfPill,
  MOON_DIAMETER_CARD,
  MOON_DIAMETER_ZOOM,
} from '../../../../../src/mods/simian-space/model/geometry.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  AgentStatus,
  LiveInput,
  RawSpace,
  RawTerminal,
  SimianSpaceSnapshot,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  signsOf,
} from '../../kit-standin.ts';

/** A filled disc with this icon and nothing else. */
function isDisc(icon: string): (node: RecordedNode) => boolean {
  return (node) => signsOf(node) === `[${icon}]` && lastCallArg(node, 'bg') !== undefined;
}

function findNodes(
  node: RecordedNode,
  pred: (n: RecordedNode) => boolean,
  out: RecordedNode[] = [],
): RecordedNode[] {
  if (pred(node)) out.push(node);
  for (const child of node.childNodes) {
    findNodes(child, pred, out);
  }
  return out;
}

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderGalaxyScale, renderUniverseScale } = await importMod<{
  renderUniverseScale: (props: Record<string, unknown>) => RecordedNode;
  renderGalaxyScale: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/galaxy.ts');
const { renderSystemScale } = await importMod<{
  renderSystemScale: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/system.ts');
const { renderPlanetScale } = await importMod<{
  renderPlanetScale: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/planet.ts');

const NOW = 1_760_000_000_000;

const NOOP_HANDLERS = {
  onClickMachine: () => {},
  onZoomMachine: () => {},
  onClickSystem: () => {},
  onZoomSystem: () => {},
  onClickPlanet: () => {},
  onSelectPlanet: () => {},
  onZoomPlanet: () => {},
  onSelectExchange: () => {},
  onSelectWorkstation: () => {},
  onJumpToIssue: () => {},
  onToggleExpandedList: () => {},
};

function makeSpace(overrides: Partial<RawSpace> & { id: string; name: string }): RawSpace {
  return {
    named: true,
    folder: '/work/repo',
    machine: null,
    branch: 'main',
    active: false,
    ...overrides,
  };
}

function makeTerminal(overrides: Partial<RawTerminal> & { address: string }): RawTerminal {
  return {
    state: 'live',
    name: null,
    template: null,
    title: null,
    parent: null,
    cwd: '/work/repo',
    foregroundCwd: null,
    status: 'working',
    app: 'claude',
    statusMessage: null,
    blockedKind: null,
    statusMs: NOW - 10_000,
    programName: 'claude',
    spaceLabel: null,
    argv: [],
    foregroundArgv: [],
    ...overrides,
  };
}

function makeUniverseProps(
  snapshot: SimianSpaceSnapshot,
  overrides?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    t: uiTokens(),
    snapshot,
    index: indexSnapshot(snapshot),
    scale: 'all',
    machineId: null,
    systemId: null,
    planetId: null,
    selection: { kind: 'none' },
    scan: 'activity',
    reducedMotion: true,
    nowMs: NOW,
    canvasWidth: 1280,
    canvasHeight: 720,
    expandedLists: new Set<string>(),
    handlers: NOOP_HANDLERS,
    ...overrides,
  };
}

describe('Universe views', () => {
  for (const [questions, failures] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    test(`universe shows ${questions} requests and ${failures} failures separately`, () => {
      const snap = buildLiveSnapshot(
        {
          machines: [{ name: null, layout: 'ready' }],
          spaces: [
            ...['Ash', 'Beech', 'Elm'].map((name) => makeSpace({ id: name, name })),
            makeSpace({ id: 'sp-one', name: 'Forest', machine: null }),
          ],
          agents: [],
          panes: [],
          terminals: [
            makeTerminal({
              address: 't1',
              spaceLabel: 'sp-one',
              status: questions ? 'blocked' : 'working',
              blockedKind: questions ? 'question' : null,
            }),
            makeTerminal({
              address: 't2',
              spaceLabel: 'sp-one',
              status: failures ? 'error' : 'working',
            }),
          ],
        },
        NOW,
      );
      const root = renderUniverseScale(makeUniverseProps(snap, { scan: 'attention' }));
      const card = findById(root, 'machine-card-local:');
      if (!card) throw new Error('No local card');
      const text = collectText(card).join(' ');
      const signs = signsOf(card);
      expect(lastCallArg(card, 'opacity') === undefined).toBe(Boolean(questions || failures));
      expect(text.match(/1 failed/g)?.length ?? 0).toBe(failures * 2);
      expect(signs.match(/\[attention\] 1/g)?.length ?? 0).toBe(questions * 2);
      expect(signs).not.toContain('[attention] 0');
    });
  }
  test('machine attention badge renders in every connection state (connected, unavailable, loading, unknown)', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
        { name: 'loom', layout: 'loading' },
      ],
      spaces: [
        makeSpace({ id: 'sp-local', name: 'LocalSys', machine: null, active: true }),
        makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' }),
        makeSpace({ id: 'loom/sp-loom', name: 'LoomSys', machine: 'loom' }),
        makeSpace({ id: 'mist/sp-mist', name: 'MistSys', machine: 'mist' }),
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'LocalBlocked',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Local question?',
          spaceLabel: 'sp-local',
        }),
        makeTerminal({
          address: 'ash/t1',
          name: 'AshBlocked',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Ash question?',
          spaceLabel: 'sp-ash',
        }),
        makeTerminal({
          address: 'loom/t1',
          name: 'LoomBlocked',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Loom question?',
          spaceLabel: 'sp-loom',
        }),
        makeTerminal({
          address: 'mist/t1',
          name: 'MistBlocked',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Mist question?',
          spaceLabel: 'sp-mist',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderUniverseScale(makeUniverseProps(snap));

    for (const [id, expected] of [
      ['machine-card-local:', '[attention] 1 needs you'],
      ['machine-card-machine:ash', '[attention] 1 needs you · Last known'],
      ['machine-card-machine:loom', '[attention] 1 needs you'],
      ['machine-card-machine:mist', '[attention] 1 needs you'],
    ] as const) {
      const card = findById(root, id);
      expect(card).not.toBeNull();
      expect(signsOf(card as RecordedNode)).toContain(expected);
    }
  });

  test('machine attention badge renders "1 needs you · Last known" when all counted requests are unavailable-hosted', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'sp-local', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-local' }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableMoon',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Run build?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderUniverseScale(makeUniverseProps(snap));
    const localCard = findById(root, 'machine-card-local:');
    expect(localCard).not.toBeNull();
    expect(signsOf(localCard as RecordedNode)).toContain('[attention] 1 needs you · Last known');
  });

  test('system card attention badge renders "1 needs you · Last known" when all counted requests are unavailable-hosted', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'sp-local', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-local' }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableMoon',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Run build?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderGalaxyScale(
      makeUniverseProps(snap, { scale: 'galaxy', machineId: 'local:' }),
    );
    const sysCard = findById(root, 'system-card-sys:sp-local');
    expect(sysCard).not.toBeNull();
    expect(signsOf(sysCard as RecordedNode)).toContain('[attention] 1 needs you · Last known');
  });

  test('system planet card helper pill counts every descendant moon at depth 2+', () => {
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't2', name: 'Relay', parent: 't1', status: 'working' }),
        makeTerminal({
          address: 't3',
          name: 'Scout',
          parent: 't2',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Confirm?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
      }),
    );
    const pill = findById(root, 'moon-request-planet:t1');
    expect(pill).not.toBeNull();
    expect(collectText(pill as RecordedNode)).toContain('2 moons');
    expect(signsOf(pill as RecordedNode)).toContain('[attention] 1');
    expect(pill?.tooltipText).toBe('2 moons total · 1 direct · 1 needs you');
  });

  test('zoomed planet view helper pill counts every descendant moon at depth 2+', () => {
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't2', name: 'Relay', parent: 't1', status: 'working' }),
        makeTerminal({
          address: 't3',
          name: 'Scout',
          parent: 't2',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Confirm?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderPlanetScale(
      makeUniverseProps(snap, {
        scale: 'planet',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        planetId: 'planet:t1',
      }),
    );
    const pill = findById(root, 'moon-request-planet:t1');
    expect(pill).not.toBeNull();
    expect(collectText(pill as RecordedNode)).toContain('2 moons');
    expect(signsOf(pill as RecordedNode)).toContain('[attention] 1');
    expect(pill?.tooltipText).toBe('2 moons total · 1 direct · 1 needs you');
  });

  test('zoomed planet offers Terminal and Focus beside Inspect', () => {
    const snap = buildDemoSnapshot(NOW);
    const planet = snap.bodies.find((b) => b.parentId === null);
    const sys = snap.systems.find((s) => s.id === planet?.systemId);
    const calls: string[] = [];
    const root = renderPlanetScale(
      makeUniverseProps(snap, {
        scale: 'planet',
        machineId: sys?.machineId ?? null,
        systemId: sys?.id ?? null,
        planetId: planet?.id ?? null,
        openTerminal: (body: { id: string }) => calls.push(`terminal:${body.id}`),
        terminalAction: () => ({ available: true, tooltip: 'Open' }),
        focusAgent: (body: { id: string }) => calls.push(`focus:${body.id}`),
        focusAction: () => ({ available: false, reason: 'No pane' }),
      }),
    );
    const click = { click_count: 1 };
    findById(root, `system-terminal-${planet?.id}`)?.onClick?.(click, {
      stop_propagation: () => {},
    });
    expect(calls).toEqual([`terminal:${planet?.id}`]);
    expect(findById(root, `system-focus-${planet?.id}`)?.tooltipText).toBe('No pane');
    expect(findById(root, 'planet-details')).not.toBeNull();
  });

  test('zoomed planet header location uses placed system machine and separates differing host', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'vps', layout: 'ready' },
      ],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 'vps/t8', name: 'Runner', parent: 't1', status: 'working' }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const runner = snap.bodies.find((b) => b.address === 'vps/t8');
    expect(runner).toBeDefined();
    const root = renderPlanetScale(
      makeUniverseProps(snap, {
        scale: 'planet',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        planetId: runner?.id ?? null,
      }),
    );
    const texts = collectText(root);
    expect(texts).toContain('This computer / Alpha · host: vps · vps/t8');
    expect(texts).not.toContain('vps / Alpha / vps/t8');
  });

  test('system planet waiting mark and intermediate moon badge turn on for a blocked grandchild moon', () => {
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't2', name: 'Relay', parent: 't1', status: 'working' }),
        makeTerminal({
          address: 't3',
          name: 'Scout',
          parent: 't2',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Proceed?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const t = uiTokens();
    const root = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        scan: 'attention',
      }),
    );

    const peerCol = findById(root, 'peer-col-planet:t1');
    expect(peerCol).not.toBeNull();
    expect(lastCallArg(peerCol as RecordedNode, 'border_color')).toBe(t.blocked);
    expect(lastCallArg(peerCol as RecordedNode, 'opacity')).toBe(1);

    const cardText = collectText(peerCol as RecordedNode);
    expect(cardText).toContain('Lead');
    expect(signsOf(peerCol as RecordedNode)).toContain('Scout needs you');
    const relay = snap.bodies.find((b) => b.address === 't2');
    expect(relay).toBeDefined();
    const directMoonSatellite = findById(root, `satellite-planet:t1-${relay?.id ?? ''}`);
    expect(directMoonSatellite).not.toBeNull();
    expect(signsOf(directMoonSatellite as RecordedNode)).toContain('[attention]');
  });

  test('system planet card helper pill marks unavailable-only blocked helpers as Last known', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableMoon',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Allow write?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
      }),
    );
    const pill = findById(root, 'moon-request-planet:t1');
    expect(pill).not.toBeNull();
    expect(signsOf(pill as RecordedNode)).toContain('[attention] 1 · Last known');
    expect(pill?.tooltipText).toBe('1 moon total · 1 direct · 1 needs you · Last known');
  });

  test('zoomed planet view helper pill marks unavailable-only blocked helpers as Last known', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableMoon',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Allow write?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderPlanetScale(
      makeUniverseProps(snap, {
        scale: 'planet',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        planetId: 'planet:t1',
      }),
    );
    const pill = findById(root, 'moon-request-planet:t1');
    expect(pill).not.toBeNull();
    expect(signsOf(pill as RecordedNode)).toContain('[attention] 1 · Last known');
    expect(pill?.tooltipText).toBe('1 moon total · 1 direct · 1 needs you · Last known');
  });

  test('galaxy system card working pill renders Last known secondary line for unavailable-only workers and excludes unavailable from mixed live count', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [
        makeSpace({ id: 'sp-local', name: 'LocalSys', machine: null, active: true }),
        makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' }),
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'LiveLead',
          status: 'working',
          spaceLabel: 'sp-local',
        }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableHelper',
          parent: 't1',
          status: 'working',
        }),
        makeTerminal({
          address: 'ash/t3',
          name: 'AshWorker',
          status: 'working',
          spaceLabel: 'sp-ash',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);

    const ashGalaxy = renderGalaxyScale(
      makeUniverseProps(snap, { scale: 'galaxy', machineId: 'machine:ash' }),
    );
    const ashCard = findById(ashGalaxy, 'system-card-sys:ash/sp-ash');
    expect(ashCard).not.toBeNull();
    const ashTexts = collectText(ashCard as RecordedNode);
    expect(ashTexts).toContain('1');
    expect(ashTexts).toContain('working');
    expect(ashTexts).toContain('Last known');

    const localGalaxy = renderGalaxyScale(
      makeUniverseProps(snap, { scale: 'galaxy', machineId: 'local:' }),
    );
    const localCard = findById(localGalaxy, 'system-card-sys:sp-local');
    expect(localCard).not.toBeNull();
    const localTexts = collectText(localCard as RecordedNode);
    expect(localTexts).toContain('1');
    expect(localTexts).toContain('working');
    expect(localTexts).not.toContain('2');
    expect(localTexts).not.toContain('Last known');
  });

  test('zoomed planet direct moon badges show Last known for unavailable host and deep waiting marks for blocked grandchildren', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableRelay',
          parent: 't1',
          status: 'working',
        }),
        makeTerminal({
          address: 't3',
          name: 'BlockedScout',
          parent: 'ash/t2',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Continue?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const relay = snap.bodies.find((b) => b.address === 'ash/t2');
    expect(relay).toBeDefined();
    const relayId = relay?.id ?? '';
    const t = uiTokens();
    const root = renderPlanetScale(
      makeUniverseProps(snap, {
        scale: 'planet',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        planetId: 'planet:t1',
      }),
    );

    const orbitChip = findById(root, `orbit-moon-${relayId}`);
    expect(orbitChip).not.toBeNull();
    expect(collectText(orbitChip as RecordedNode)).toContain('Last known');
    expect(
      lastCallArg((orbitChip as RecordedNode).childNodes[0] as RecordedNode, 'border_color'),
    ).toBe(t.blocked);

    const satellite = findById(root, `satellite-planet:t1-${relayId}`);
    expect(satellite).not.toBeNull();
    expect(signsOf(satellite as RecordedNode)).toContain('[attention]');
  });

  test('Universe machine card miniature systemRow renders "1 · Last known" for unavailable-only requests', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'sp-local', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-local' }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableMoon',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Allow?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderUniverseScale(makeUniverseProps(snap));
    const miniRow = findById(root, 'm-sys-sys:sp-local');
    expect(miniRow).not.toBeNull();
    expect(signsOf(miniRow as RecordedNode)).toContain('[attention] 1 · Last known');
  });

  test('galaxy remote helpers card marks unavailable-hosted helper status badge as Last known', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'sp-local', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-local' }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableHelper',
          parent: 't1',
          status: 'working',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const helper = snap.bodies.find((b) => b.address === 'ash/t2');
    expect(helper).toBeDefined();
    const root = renderGalaxyScale(
      makeUniverseProps(snap, { scale: 'galaxy', machineId: 'machine:ash' }),
    );
    const row = findById(root, `galaxy-remote-${helper?.id ?? ''}`);
    expect(row).not.toBeNull();
    expect(collectText(row as RecordedNode)).toContain('Last known');
  });

  test('system planet card shows Last known for unavailable host, cleans non-request bold preview, and keeps blocked requests verbatim', () => {
    const rawRequest = '**Approve** write to src/**/a.ts and src/**/b.ts?';
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [
        makeSpace({ id: 'sp-local', name: 'Alpha', machine: null, active: true }),
        makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' }),
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Worker',
          status: 'working',
          statusMessage: '**Guard false positives.** Run `bun test`',
          spaceLabel: 'sp-local',
        }),
        makeTerminal({
          address: 't2',
          name: 'Blocked',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: rawRequest,
          spaceLabel: 'sp-local',
        }),
        makeTerminal({
          address: 'ash/t3',
          name: 'UnavailableWorker',
          status: 'working',
          statusMessage: 'Building package',
          spaceLabel: 'sp-ash',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);

    const localRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-local',
      }),
    );
    const workerCol = findById(localRoot, 'peer-col-planet:t1');
    const blockedCol = findById(localRoot, 'peer-col-planet:t2');
    expect(workerCol).not.toBeNull();
    expect(blockedCol).not.toBeNull();
    expect(collectText(workerCol as RecordedNode)).toContain(
      'Guard false positives. Run `bun test`',
    );
    expect(collectText(workerCol as RecordedNode)).not.toContain(
      '**Guard false positives.** Run `bun test`',
    );
    expect(collectText(blockedCol as RecordedNode)).toContain(rawRequest);

    const ashRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: 'machine:ash',
        systemId: 'sys:ash/sp-ash',
      }),
    );
    const ashCol = findById(ashRoot, 'peer-col-planet:ash/t3');
    expect(ashCol).not.toBeNull();
    expect(collectText(ashCol as RecordedNode)).toContain('Last known · ~10s (est.)');
  });

  test('galaxy orbit dot, and the arrow and the mark of a system row, tell of blocked grandchildren via hasWaitingInSubtree', () => {
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'P1', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't2', name: 'P2', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't3', name: 'P3', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't4', name: 'P4', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't5', name: 'P5', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't6', name: 'Relay', parent: 't5', status: 'working' }),
        makeTerminal({
          address: 't7',
          name: 'BlockedScout',
          parent: 't6',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Go?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const t = uiTokens();

    // Galaxy system card orbit dot has t.blocked border when a planet's grandchild moon is blocked
    const hasBorderColor = (node: RecordedNode, color: string): boolean =>
      lastCallArg(node, 'border_color') === color ||
      node.childNodes.some((c) => hasBorderColor(c, color));
    const galaxyRoot = renderGalaxyScale(
      makeUniverseProps(snap, { scale: 'galaxy', machineId: 'local:' }),
    );
    const sysCard = findById(galaxyRoot, 'system-card-sys:sp-1');
    expect(sysCard).not.toBeNull();
    expect(hasBorderColor(sysCard as RecordedNode, t.blocked ?? '')).toBe(true);

    // Narrow system view wraps planets; the wrapped jump chip for the planet with a blocked grandchild gets t.blocked border
    // Put the waiting planet into the wrapped tail by making earlier planets directly blocked (higher sort priority)
    const wrappedInput: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'A1',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: '1?',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't2',
          name: 'A2',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: '2?',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't3',
          name: 'A3',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: '3?',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({ address: 't4', name: 'A4', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't5', name: 'Relay', parent: 't4', status: 'working' }),
        makeTerminal({
          address: 't6',
          name: 'DeepBlocked',
          parent: 't5',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Deep?',
        }),
      ],
    };
    const wrappedSnap = buildLiveSnapshot(wrappedInput, NOW);
    const narrowSysRoot = renderSystemScale(
      makeUniverseProps(wrappedSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 650,
        canvasHeight: 535,
      }),
    );
    // Its card stands outside the view: its mark and the arrow on its side tell of it.
    expect(findById(narrowSysRoot, 'system-row-mark-planet:t4')?.tooltipText).toBe('A4, needs you');
    expect(findById(narrowSysRoot, 'system-row-next')?.tooltipText).toBe(
      'Show more planets. Needs you: A3, A4',
    );
    // An inspector over the right part of the canvas ends the row where it begins.
    const besideInspector = renderSystemScale(
      makeUniverseProps(wrappedSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 650,
        canvasHeight: 535,
        overlayWidth: 372,
      }),
    );
    const stage = findById(besideInspector, 'system-row')?.childNodes[0] as RecordedNode;
    expect(lastCallArg(stage, 'w')).toBe(650 - 16 - 372);
    expect(collectText(besideInspector)).toContain('1 of 4');
  });

  test('the mark and the arrow of a planet show the failed sign while nobody waits below it', () => {
    const planet = (address: string, name: string, status: AgentStatus) =>
      makeTerminal({ address, name, status, spaceLabel: 'sp-1' });
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        planet('t1', 'A1', 'blocked'),
        planet('t2', 'A2', 'blocked'),
        planet('t3', 'A3', 'error'),
        planet('t4', 'A4', 'working'),
        makeTerminal({ address: 't5', name: 'Broken', parent: 't4', status: 'error' }),
        planet('t6', 'A6', 'error'),
        makeTerminal({ address: 't7', name: 'Asks', parent: 't6', status: 'blocked' }),
        planet('t8', 'A8', 'idle'),
      ],
    };
    const t = uiTokens();
    const root = renderSystemScale(
      makeUniverseProps(buildLiveSnapshot(input, NOW), {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 650,
        canvasHeight: 535,
      }),
    );
    const mark = (address: string) => {
      const node = findById(root, `system-row-mark-planet:${address}`);
      if (node === null) throw new Error(`Missing mark of ${address}`);
      const icon = findNodes(node, (n) => n.srcPath !== null)[0];
      return [node.tooltipText, signsOf(node), icon && lastCallArg(icon, 'text_color')];
    };
    expect(mark('t1')).toEqual(['A1, needs you', '[attention]', t.blocked]);
    expect(mark('t3')).toEqual(['A3, failed', '[failed]', t.error]);
    expect(mark('t4')).toEqual(['A4, failed', '[failed]', t.error]);
    expect(mark('t6')).toEqual(['A6, needs you', '[attention]', t.blocked]);
    expect(mark('t8')[0]).toBe('A8');

    const next = findById(root, 'system-row-next') as RecordedNode;
    expect(next.tooltipText).toContain('Failed: A3');
    expect(signsOf(next)).toContain('[failed]');
  });

  test('drawn orbital moons clear the helper pill at 650 on both system cards and zoom, and priority-cap 10 moons while keeping full counts and Direct moons list', () => {
    // 1. System card at 650x535 (canvasWidth = 454, canvasHeight = 449, 2 planets -> frameSize = 140) with 3 direct moons
    const sysInput: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't2', name: 'Peer2', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't3', name: 'Moon1', parent: 't1', status: 'working' }),
        makeTerminal({
          address: 't4',
          name: 'Moon2',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Confirm?',
        }),
        makeTerminal({ address: 't5', name: 'Moon3', parent: 't1', status: 'working' }),
      ],
    };
    const sysSnap = buildLiveSnapshot(sysInput, NOW);
    const sysRoot = renderSystemScale(
      makeUniverseProps(sysSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 454,
        canvasHeight: 449,
      }),
    );
    const { frameSize } = computeSystemRowLayout({
      canvasWidth: 454,
      canvasHeight: 449,
      peerCount: 2,
    });
    const cardPill = computeHelperPillRect(frameSize);
    const cardCoords = ['t3', 't4', 't5'].map((addr) => {
      const m = sysSnap.bodies.find((b) => b.address === addr);
      const sat = findById(sysRoot, `satellite-planet:t1-${m?.id ?? ''}`);
      expect(sat).not.toBeNull();
      const left = lastCallArg(sat as RecordedNode, 'left') as number;
      const top = lastCallArg(sat as RecordedNode, 'top') as number;
      expect(isMoonClearOfPill({ left, top }, MOON_DIAMETER_CARD, cardPill)).toBe(true);
      return { left, top };
    });
    for (let i = 0; i < cardCoords.length; i += 1) {
      for (let j = i + 1; j < cardCoords.length; j += 1) {
        const a = cardCoords[i];
        const b = cardCoords[j];
        expect(a && b ? areMoonsClearOfEachOther(a, b, MOON_DIAMETER_CARD) : false).toBe(true);
      }
    }

    // 2. Zoomed planet at 650x535 (frameSize = 239) with 10 direct moons:
    // caps orbital satellites to 8, preserves blocked (#9) and selected (#10), keeps full pill and Direct moons (10)
    const tenTerminals: RawTerminal[] = [
      makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
    ];
    for (let i = 1; i <= 10; i += 1) {
      tenTerminals.push(
        makeTerminal({
          address: `t${i + 1}`,
          name: `Moon${i}`,
          parent: 't1',
          status: i === 9 ? 'blocked' : 'working',
          blockedKind: i === 9 ? 'question' : null,
          statusMessage: i === 9 ? 'Wait?' : null,
        }),
      );
    }
    const tenSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
        agents: [],
        panes: [],
        terminals: tenTerminals,
      },
      NOW,
    );
    const moon9 = tenSnap.bodies.find((b) => b.address === 't10');
    const moon10 = tenSnap.bodies.find((b) => b.address === 't11');
    expect(moon9).toBeDefined();
    expect(moon10).toBeDefined();

    const zoomRoot = renderPlanetScale(
      makeUniverseProps(tenSnap, {
        scale: 'planet',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        planetId: 'planet:t1',
        selection: { kind: 'body', bodyId: moon10?.id ?? '' },
        canvasWidth: 454,
        canvasHeight: 449,
      }),
    );
    const zoomPill = computeHelperPillRect(239);
    const drawnSats: Array<{ id: string; left: number; top: number }> = [];
    for (let i = 1; i <= 10; i += 1) {
      const m = tenSnap.bodies.find((b) => b.address === `t${i + 1}`);
      const sat = findById(zoomRoot, `satellite-planet:t1-${m?.id ?? ''}`);
      if (sat !== null) {
        const left = lastCallArg(sat, 'left') as number;
        const top = lastCallArg(sat, 'top') as number;
        expect(isMoonClearOfPill({ left, top }, MOON_DIAMETER_ZOOM, zoomPill)).toBe(true);
        drawnSats.push({ id: m?.id ?? '', left, top });
      }
    }
    expect(drawnSats).toHaveLength(8);
    expect(drawnSats.some((s) => s.id === moon9?.id)).toBe(true);
    expect(drawnSats.some((s) => s.id === moon10?.id)).toBe(true);

    const pill = findById(zoomRoot, 'moon-request-planet:t1');
    expect(collectText(pill as RecordedNode)).toContain('10 moons');
    expect(collectText(zoomRoot)).toContain('Direct moons (10)');

    // 3. System card at 650x535 (2 planets -> frameSize = 140, cap = 7) with 10 working
    // direct moons keeps the selected moon (#10) among the 7 drawn orbital satellites.
    const cardTenTerminals: RawTerminal[] = [
      makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
      makeTerminal({ address: 't2', name: 'Peer2', status: 'working', spaceLabel: 'sp-1' }),
    ];
    for (let i = 1; i <= 10; i += 1) {
      cardTenTerminals.push(
        makeTerminal({
          address: `t${i + 2}`,
          name: `Moon${i}`,
          parent: 't1',
          status: 'working',
        }),
      );
    }
    const cardTenSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
        agents: [],
        panes: [],
        terminals: cardTenTerminals,
      },
      NOW,
    );
    const cardMoon10 = cardTenSnap.bodies.find((b) => b.address === 't12');
    expect(cardMoon10).toBeDefined();

    const cardTenRoot = renderSystemScale(
      makeUniverseProps(cardTenSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        selection: { kind: 'body', bodyId: cardMoon10?.id ?? '' },
        canvasWidth: 454,
        canvasHeight: 449,
      }),
    );
    const drawnCardSatIds: string[] = [];
    for (let i = 1; i <= 10; i += 1) {
      const m = cardTenSnap.bodies.find((b) => b.address === `t${i + 2}`);
      if (m && findById(cardTenRoot, `satellite-planet:t1-${m.id}`) !== null) {
        drawnCardSatIds.push(m.id);
      }
    }
    // The row never draws a planet smaller than 230 px for height, so eight fit on the rings.
    expect(drawnCardSatIds).toHaveLength(8);
    expect(drawnCardSatIds).toContain(cardMoon10?.id ?? '');
  });

  test('Galaxy system folder subline, System working directories, and Demo workstation dock hand full paths to text_ellipsis_start with full-path tooltips', () => {
    const hasStartEllipsis = (node: RecordedNode): boolean =>
      node.calls.some((c) => c.method === 'text_ellipsis_start') &&
      node.calls.some((c) => c.method === 'overflow_hidden') &&
      node.calls.some((c) => c.method === 'whitespace_nowrap') &&
      node.calls.some((c) => c.method === 'min_w' && c.args[0] === 0);
    const findStartEllipsisWithText = (node: RecordedNode, text: string): boolean =>
      (hasStartEllipsis(node) && collectText(node).includes(text)) ||
      node.childNodes.some((c) => findStartEllipsisWithText(c, text));

    const longPath = '/home/me/workspace/organization/service-alpha';
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [
        makeSpace({
          id: 'sp-1',
          name: 'Alpha',
          folder: longPath,
          branch: null,
          machine: null,
          active: true,
        }),
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Lead',
          cwd: longPath,
          status: 'working',
          spaceLabel: 'sp-1',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);

    const galaxyRoot = renderGalaxyScale(
      makeUniverseProps(snap, { scale: 'galaxy', machineId: 'local:' }),
    );
    const folderSub = findById(galaxyRoot, 'sys-folder-sub-sys:sp-1');
    expect(folderSub).not.toBeNull();
    expect(collectText(folderSub as RecordedNode)).toEqual([longPath]);
    expect(hasStartEllipsis(folderSub as RecordedNode)).toBe(true);
    expect(folderSub?.tooltipText).toBe(longPath);

    const sysRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        preferDirectoriesWhenEmpty: true,
      }),
    );
    const dirCard = findById(sysRoot, 'directory-planet:t1');
    expect(dirCard).not.toBeNull();
    expect(findStartEllipsisWithText(dirCard as RecordedNode, longPath)).toBe(true);
    expect(dirCard?.tooltipText).toBe(longPath);

    // Narrow 2-column Working directories still hands the full path to GPUI's native start ellipsis
    const narrowDirRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 540,
        preferDirectoriesWhenEmpty: true,
      }),
    );
    const narrowDirCard = findById(narrowDirRoot, 'directory-planet:t1');
    expect(narrowDirCard).not.toBeNull();
    expect(findStartEllipsisWithText(narrowDirCard as RecordedNode, longPath)).toBe(true);
    expect(narrowDirCard?.tooltipText).toBe(longPath);

    // Demo workstation dock hands the full Windows path to text_ellipsis_start at both 650 and 1600,
    // with changed count on its own line and the full path in the tooltip.
    const winWorktree = 'R:\\Projects\\Navigation\\shared\\worktrees\\review-ledger-build-2026';
    const dockSnap: SimianSpaceSnapshot = {
      ...snap,
      workstations: [
        {
          id: 'ws-p1',
          machineName: 'This computer',
          repository: 'example-org/example-repo',
          path: winWorktree,
          branch: 'main',
          revision: 'abc1234',
          changedFiles: 2,
          hasConflicts: false,
          activeProcesses: [],
          bodyIds: ['planet:t1'],
        },
      ],
    };
    const compactDockRoot = renderSystemScale(
      makeUniverseProps(dockSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 454,
        canvasHeight: 449,
      }),
    );
    const compactWsCard = findById(compactDockRoot, 'dock-ws-ws-p1');
    expect(compactWsCard).not.toBeNull();
    expect(findStartEllipsisWithText(compactWsCard as RecordedNode, winWorktree)).toBe(true);
    expect(collectText(compactWsCard as RecordedNode)).toContain('2 changed');
    expect(compactWsCard?.tooltipText).toBe(winWorktree);

    const wideDockRoot = renderSystemScale(
      makeUniverseProps(dockSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 1368,
        canvasHeight: 874,
      }),
    );
    const wideWsCard = findById(wideDockRoot, 'dock-ws-ws-p1');
    expect(wideWsCard).not.toBeNull();
    expect(findStartEllipsisWithText(wideWsCard as RecordedNode, winWorktree)).toBe(true);
    expect(wideWsCard?.tooltipText).toBe(winWorktree);
  });

  test('mixed systems reserve aligned model-slot height (centering age on model-less cards), all-unknown systems stay compact, ownership keeps account line, and blank waiting cards read "No message reported"', () => {
    const mixedInput: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        // Working planet with no reported task and unknown model
        makeTerminal({
          address: 't1',
          name: 'QuietWorker',
          status: 'working',
          statusMessage: null,
          spaceLabel: 'sp-1',
        }),
        // Working planet with real task and known model (via launch argv)
        makeTerminal({
          address: 't2',
          name: 'NamedWorker',
          status: 'working',
          statusMessage: 'Checking **build** output',
          argv: ['claude', '--model', 'claude-sonnet-4'],
          spaceLabel: 'sp-1',
        }),
        // Blocked planet with blank request/task/lastAction and unknown model
        makeTerminal({
          address: 't3',
          name: 'SilentWaiter',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: null,
          spaceLabel: 'sp-1',
        }),
      ],
    };
    const mixedSnap = buildLiveSnapshot(mixedInput, NOW);
    const t = uiTokens();

    // 1. Mixed system at wide (1600x960 -> canvas 1368x874): every card gets matched #planet-plate-header (h=44, justify_center),
    // model-less cards omit #planet-model and never draw "Model unknown"
    const mixedWideRoot = renderSystemScale(
      makeUniverseProps(mixedSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 1368,
        canvasHeight: 874,
      }),
    );
    expect(collectText(mixedWideRoot)).not.toContain('Model unknown');
    expect(findById(mixedWideRoot, 'planet-model-planet:t1')).toBeNull();
    const knownModelWide = findById(mixedWideRoot, 'planet-model-planet:t2');
    expect(knownModelWide).not.toBeNull();
    expect(collectText(knownModelWide as RecordedNode)).toEqual(['claude-sonnet-4 (launch)']);

    const hdr1Wide = findById(mixedWideRoot, 'planet-plate-header-planet:t1');
    const hdr2Wide = findById(mixedWideRoot, 'planet-plate-header-planet:t2');
    const hdr3Wide = findById(mixedWideRoot, 'planet-plate-header-planet:t3');
    expect(hdr1Wide).not.toBeNull();
    expect(hdr2Wide).not.toBeNull();
    expect(hdr3Wide).not.toBeNull();
    expect(lastCallArg(hdr1Wide as RecordedNode, 'h')).toBe(44);
    expect(lastCallArg(hdr2Wide as RecordedNode, 'h')).toBe(44);
    expect(lastCallArg(hdr3Wide as RecordedNode, 'h')).toBe(44);
    expect((hdr1Wide as RecordedNode).calls.some((c) => c.method === 'justify_center')).toBe(true);

    // Non-blocked empty task reads quiet "No task reported"; blocked empty card reads quiet "No message reported"
    const emptyTask = findById(mixedWideRoot, 'planet-task-planet:t1');
    expect(emptyTask).not.toBeNull();
    expect(collectText(emptyTask as RecordedNode)).toEqual(['No task reported']);
    expect(lastCallArg(emptyTask as RecordedNode, 'text_color')).toBe(t.textDim);

    const realTask = findById(mixedWideRoot, 'planet-task-planet:t2');
    expect(realTask).not.toBeNull();
    expect(collectText(realTask as RecordedNode)).toEqual(['Checking build output']);
    expect(lastCallArg(realTask as RecordedNode, 'text_color')).toBe(t.text);

    const waitingBlankTask = findById(mixedWideRoot, 'planet-task-planet:t3');
    expect(waitingBlankTask).not.toBeNull();
    expect(collectText(waitingBlankTask as RecordedNode)).toEqual(['No message reported']);
    expect(lastCallArg(waitingBlankTask as RecordedNode, 'text_color')).toBe(t.textDim);

    // 2. Mixed system with compact cards (canvas 572x449): matched compact plate header height (h=42)
    const mixedCompactRoot = renderSystemScale(
      makeUniverseProps(mixedSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 572,
        canvasHeight: 449,
      }),
    );
    const hdr1Compact = findById(mixedCompactRoot, 'planet-plate-header-planet:t1');
    const hdr2Compact = findById(mixedCompactRoot, 'planet-plate-header-planet:t2');
    expect(lastCallArg(hdr1Compact as RecordedNode, 'h')).toBe(42);
    expect(lastCallArg(hdr2Compact as RecordedNode, 'h')).toBe(42);
    expect(findById(mixedCompactRoot, 'planet-model-planet:t1')).toBeNull();

    // 3. All-unknown system (no visible peer has a model): keeps compact layout (no reserved header wrapper or model row)
    const allUnknownSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({ address: 't1', name: 'One', status: 'working', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't2', name: 'Two', status: 'working', spaceLabel: 'sp-1' }),
        ],
      },
      NOW,
    );
    const allUnknownRoot = renderSystemScale(
      makeUniverseProps(allUnknownSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        canvasWidth: 1368,
        canvasHeight: 874,
      }),
    );
    expect(findById(allUnknownRoot, 'planet-plate-header-planet:t1')).toBeNull();
    expect(findById(allUnknownRoot, 'planet-plate-header-planet:t2')).toBeNull();
    expect(findById(allUnknownRoot, 'planet-model-planet:t1')).toBeNull();
    expect(collectText(allUnknownRoot)).not.toContain('Model unknown');

    // 4. Ownership scan on all-unknown system: reserves header and renders account unknown on every card
    const ownershipRoot = renderSystemScale(
      makeUniverseProps(allUnknownSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        scan: 'ownership',
      }),
    );
    expect(findById(ownershipRoot, 'planet-plate-header-planet:t1')).not.toBeNull();
    const ownerRow = findById(ownershipRoot, 'planet-model-planet:t1');
    expect(ownerRow).not.toBeNull();
    expect(collectText(ownerRow as RecordedNode)).toEqual(['account unknown']);
  });

  test('three-deep blocked grandchild marks system planet card, moon summary pill, direct moon satellite, and galaxy remote helper row; quiet planet with no moons stays unmarked', () => {
    const t = uiTokens();
    const sysInput: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'ready' },
      ],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 'ash/t2', name: 'RemoteRelay', parent: 't1', status: 'working' }),
        makeTerminal({
          address: 'ash/t3',
          name: 'DeepBlocked',
          parent: 'ash/t2',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Proceed?',
        }),
        makeTerminal({ address: 't4', name: 'QuietSolo', status: 'working', spaceLabel: 'sp-1' }),
      ],
    };
    const snap = buildLiveSnapshot(sysInput, NOW);
    const relay = snap.bodies.find((b) => b.address === 'ash/t2');
    expect(relay).toBeDefined();

    // System map: working planet with blocked grandchild gets t.blocked card border, ! 1 helper pill, and marked relay satellite
    const sysRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
      }),
    );
    const leadCol = findById(sysRoot, 'peer-col-planet:t1');
    expect(leadCol).not.toBeNull();
    expect(lastCallArg(leadCol as RecordedNode, 'border_color')).toBe(t.blocked);

    const pill = findById(sysRoot, 'moon-request-planet:t1');
    expect(pill).not.toBeNull();
    expect(collectText(pill as RecordedNode)).toContain('2 moons');
    expect(signsOf(pill as RecordedNode)).toContain('[attention] 1');

    const relaySat = findById(sysRoot, `satellite-planet:t1-${relay?.id ?? ''}`);
    expect(relaySat).not.toBeNull();
    expect(
      lastCallArg((relaySat as RecordedNode).childNodes[0] as RecordedNode, 'border_color'),
    ).toBe(t.blocked);
    expect(signsOf(relaySat as RecordedNode)).toContain('[attention]');

    // Quiet planet with no moons stays unmarked with no helper pill
    const soloCol = findById(sysRoot, 'peer-col-planet:t4');
    expect(soloCol).not.toBeNull();
    expect(lastCallArg(soloCol as RecordedNode, 'border_color')).not.toBe(t.blocked);
    expect(findById(sysRoot, 'moon-request-planet:t4')).toBeNull();

    // Galaxy remote helper card: working remote helper with blocked child gets t.blocked border via hasWaitingInSubtree
    const ashGalaxyRoot = renderGalaxyScale(
      makeUniverseProps(snap, { scale: 'galaxy', machineId: 'machine:ash' }),
    );
    const remoteRow = findById(ashGalaxyRoot, `galaxy-remote-${relay?.id ?? ''}`);
    expect(remoteRow).not.toBeNull();
    expect(lastCallArg(remoteRow as RecordedNode, 'border_color')).toBe(t.blocked);
  });

  test('a System card pairs Terminal with Focus and gives the reason when Focus cannot run', () => {
    const snapshot = buildDemoSnapshot(NOW);
    const planet = snapshot.bodies.find((b) => b.role === 'planet');
    if (!planet) throw new Error('Missing planet');
    const focused: string[] = [];
    const draw = (available: boolean) =>
      renderSystemScale(
        makeUniverseProps(snapshot, {
          scale: 'system',
          machineId: planet.machineId,
          systemId: planet.systemId,
          openTerminal: () => {},
          terminalAction: () => ({ available: true, tooltip: 'Open terminal' }),
          focusAgent: (body: { id: string }) => focused.push(body.id),
          focusAction: () =>
            available
              ? { available: true, tooltip: 'Focus this agent in its workspace' }
              : { available: false, reason: 'Agent has no pane; use Terminal' },
        }),
      );
    const root = draw(true);
    const focus = findById(root, `system-focus-${planet.id}`);
    expect(findById(root, `system-terminal-${planet.id}`)).not.toBeNull();
    expect(focus?.tooltipText).toBe('Show this terminal in the terminal area');
    focus?.onClick?.({ click_count: 1 }, makeFakeContext());
    expect(focused).toEqual([planet.id]);
    expect(findById(draw(false), `system-focus-${planet.id}`)?.tooltipText).toBe(
      'Agent has no pane; use Terminal',
    );
  });

  test('a System card says what its agent does under the name, and has its actions in one row', () => {
    const snapshot = buildDemoSnapshot(NOW);
    const planet = snapshot.bodies.find((b) => b.role === 'planet');
    if (!planet) throw new Error('Missing planet');
    const task = `${'Compare the survey '.repeat(8)}and report`;
    const bodies = snapshot.bodies.map((body) =>
      body.id === planet.id
        ? {
            ...body,
            status: 'working' as const,
            blockedRequest: null,
            currentTask: task,
            sinceMs: NOW - 69 * 60_000,
            sinceSource: 'agent' as const,
          }
        : body,
    );
    const column = (canvasWidth: number): RecordedNode => {
      const root = renderSystemScale(
        makeUniverseProps(
          { ...snapshot, bodies },
          {
            scale: 'system',
            machineId: planet.machineId,
            systemId: planet.systemId,
            canvasWidth,
            openTerminal: () => {},
            terminalAction: () => ({ available: true, tooltip: 'Open terminal' }),
            focusAgent: () => {},
            focusAction: () => ({ available: true, tooltip: 'Focus' }),
          },
        ),
      );
      return findById(root, `peer-col-${planet.id}`) as RecordedNode;
    };
    for (const [canvasWidth, state, rate, words] of [
      [1900, 'Working · 1h 9m', /^Read .* · Written .* \/ min$/, ['Terminal', 'Focus', 'Zoom']],
      [560, 'Working · 1h', /^Read .* · Written /, ['Terminal', 'Focus']],
    ] as const) {
      const card = column(canvasWidth);
      const text = collectText(card);
      expect(text.indexOf(state)).toBeGreaterThan(text.indexOf(planet.label));
      expect(text.indexOf(state)).toBeLessThan(text.indexOf('CTX'));
      // The time stands once, beside the state that it measures.
      expect(text.filter((part) => part.includes('1h'))).toEqual([state]);
      expect(text[text.indexOf('CTX') - 1]).toMatch(rate);
      const row = card.childNodes.at(-1) as RecordedNode;
      expect(findById(row, `system-terminal-${planet.id}`)).not.toBeNull();
      expect(findById(row, `zoom-planet-${planet.id}`)?.tooltipText).toBe('Zoom to this planet');
      expect(collectText(row)).toEqual([...words]);
      const cut = text.find((part) => part.startsWith('Compare the survey'));
      expect(cut?.endsWith('…')).toBe(true);
    }
  });

  test('unavailable machine card dims its galaxy image (opacity 0.32 vs 1) and hides its working pill', () => {
    const findFirstImage = (node: RecordedNode): RecordedNode | null => {
      if (node.kind === 'image') return node;
      for (const child of node.childNodes) {
        const found = findFirstImage(child);
        if (found !== null) return found;
      }
      return null;
    };

    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [
        makeSpace({ id: 'sp-local', name: 'LocalSys', machine: null, active: true }),
        makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' }),
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'LocalWorker',
          status: 'working',
          spaceLabel: 'sp-local',
        }),
        makeTerminal({
          address: 'ash/t1',
          name: 'AshWorker',
          status: 'working',
          spaceLabel: 'sp-ash',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderUniverseScale(makeUniverseProps(snap));

    const connectedCard = findById(root, 'machine-card-local:');
    const unavailableCard = findById(root, 'machine-card-machine:ash');
    expect(connectedCard).not.toBeNull();
    expect(unavailableCard).not.toBeNull();

    const connectedImg = findFirstImage(connectedCard as RecordedNode);
    const unavailableImg = findFirstImage(unavailableCard as RecordedNode);
    expect(connectedImg).not.toBeNull();
    expect(unavailableImg).not.toBeNull();

    expect(lastCallArg(connectedImg as RecordedNode, 'opacity')).toBe(1);
    expect(lastCallArg(unavailableImg as RecordedNode, 'opacity')).toBe(0.32);

    const connectedTexts = collectText(connectedCard as RecordedNode);
    const unavailableTexts = collectText(unavailableCard as RecordedNode);
    expect(connectedTexts).toContain('Connected');
    const workingIdx = connectedTexts.indexOf('working');
    expect(workingIdx).toBeGreaterThan(0);
    expect(connectedTexts[workingIdx - 1]).toBe('1');
    expect(unavailableTexts).toContain('Unavailable');
    expect(unavailableTexts).not.toContain('working');
  });

  test('planet visual features the nearest-level blocked helper first (BFS order [B, A1] and three-level [L2A2, L2B1, L3A1a])', () => {
    // 1. Two-level case: P -> [A (working), B (blocked)], A -> [A1 (blocked)] -> featured helper is B, not A1
    const twoLevelSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', active: true })],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({ address: 't-p', name: 'P', status: 'working', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't-a', name: 'A', parent: 't-p', status: 'working' }),
          makeTerminal({
            address: 't-b',
            name: 'B',
            parent: 't-p',
            status: 'blocked',
            blockedKind: 'question',
            statusMessage: 'Direct confirm?',
          }),
          makeTerminal({
            address: 't-a1',
            name: 'A1',
            parent: 't-a',
            status: 'blocked',
            blockedKind: 'permission',
            statusMessage: 'Nested confirm?',
          }),
        ],
      },
      NOW,
    );
    const selectedFromTwoLevel: string[] = [];
    const twoLevelRoot = renderSystemScale(
      makeUniverseProps(twoLevelSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        handlers: {
          ...NOOP_HANDLERS,
          onSelectPlanet: (bodyId: string) => selectedFromTwoLevel.push(bodyId),
        },
      }),
    );
    const twoLevelPill = findById(twoLevelRoot, 'moon-request-planet:t-p');
    expect(twoLevelPill).not.toBeNull();
    twoLevelPill?.onClick?.({ click_count: 1 }, { stop_propagation: () => {} });
    expect(selectedFromTwoLevel).toEqual(['planet:t-b']);

    // 2. Three-level case: P -> [A, B], A -> [A1 (working), A2 (blocked)], A1 -> [A1a (blocked)], B -> [B1 (blocked)]
    // Featured helper is level-2 A2, NOT deeper level-3 A1a
    const threeLevelSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', active: true })],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({ address: 't-p', name: 'P', status: 'working', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't-a', name: 'A', parent: 't-p', status: 'working' }),
          makeTerminal({ address: 't-b', name: 'B', parent: 't-p', status: 'working' }),
          makeTerminal({ address: 't-a1', name: 'A1', parent: 't-a', status: 'working' }),
          makeTerminal({
            address: 't-a1a',
            name: 'A1a',
            parent: 't-a1',
            status: 'blocked',
            blockedKind: 'permission',
          }),
          makeTerminal({
            address: 't-a2',
            name: 'A2',
            parent: 't-a',
            status: 'blocked',
            blockedKind: 'question',
          }),
          makeTerminal({
            address: 't-b1',
            name: 'B1',
            parent: 't-b',
            status: 'blocked',
            blockedKind: 'question',
          }),
        ],
      },
      NOW,
    );
    const selectedFromThreeLevel: string[] = [];
    const threeLevelRoot = renderSystemScale(
      makeUniverseProps(threeLevelSnap, {
        scale: 'system',
        machineId: 'local:',
        systemId: 'sys:sp-1',
        handlers: {
          ...NOOP_HANDLERS,
          onSelectPlanet: (bodyId: string) => selectedFromThreeLevel.push(bodyId),
        },
      }),
    );
    const threeLevelPill = findById(threeLevelRoot, 'moon-request-planet:t-p');
    expect(threeLevelPill).not.toBeNull();
    threeLevelPill?.onClick?.({ click_count: 1 }, { stop_propagation: () => {} });
    expect(selectedFromThreeLevel).toEqual(['planet:t-a2']);
  });

  test('the inline shuttle writes "from -> to" at narrow widths and reverses arrow when pointing at peer, and galaxy machine cards size from canvasWidth', () => {
    const demoSnap = buildDemoSnapshot(NOW);
    const sys0 = demoSnap.systems[0];
    expect(sys0).toBeDefined();
    if (!sys0) return;

    const sys0Peers = indexSnapshot(demoSnap).peersBySystem.get(sys0.id) ?? [];
    const peer0 = sys0Peers[0];
    const peer1 = sys0Peers[1];
    expect(peer0).toBeDefined();
    expect(peer1).toBeDefined();
    if (!(peer0 && peer1)) return;

    const makeDirectedSnap = (
      fromId: string,
      fromLabel: string,
      toId: string,
      toLabel: string,
    ) => ({
      ...demoSnap,
      exchanges: [
        {
          id: 'ex-dir',
          atMs: NOW - 15_000,
          fromId,
          fromLabel,
          toId,
          toLabel,
          systemId: sys0.id,
          summary: 'Direction pin handoff',
          body: null,
        },
      ],
    });

    const forwardSnap = makeDirectedSnap(peer0.id, peer0.label, peer1.id, peer1.label);
    const reverseSnap = makeDirectedSnap(peer1.id, peer1.label, peer0.id, peer0.label);

    // 1. A narrow row scrolls sideways, so the shuttle stays between its planets
    const narrowReverse = renderSystemScale(
      makeUniverseProps(reverseSnap, {
        scale: 'system',
        machineId: sys0.machineId,
        systemId: sys0.id,
        canvasWidth: 650,
        canvasHeight: 535,
      }),
    );
    expect(findById(narrowReverse, 'shuttle-ex-dir')?.tooltipText).toBe(
      `${peer1.label} -> ${peer0.label}: Direction pin handoff`,
    );

    // 2. Inline variant (wide canvas): forward draws '· · ▷' and reverse (pointing at peer0) draws '◁ · ·'
    const wideForward = renderSystemScale(
      makeUniverseProps(forwardSnap, {
        scale: 'system',
        machineId: sys0.machineId,
        systemId: sys0.id,
        canvasWidth: 1400,
        canvasHeight: 860,
      }),
    );
    const forwardInline = findById(wideForward, 'shuttle-ex-dir');
    expect(forwardInline).not.toBeNull();
    expect(collectText(forwardInline as RecordedNode)).toContain('· · ▷');
    expect(collectText(forwardInline as RecordedNode)).not.toContain('◁ · ·');

    const wideReverse = renderSystemScale(
      makeUniverseProps(reverseSnap, {
        scale: 'system',
        machineId: sys0.machineId,
        systemId: sys0.id,
        canvasWidth: 1400,
        canvasHeight: 860,
      }),
    );
    expect(findById(wideReverse, 'system-shuttle-strip')).toBeNull();
    const reverseInline = findById(wideReverse, 'shuttle-ex-dir');
    expect(reverseInline).not.toBeNull();
    expect(collectText(reverseInline as RecordedNode)).toContain('◁ · ·');
    expect(collectText(reverseInline as RecordedNode)).not.toContain('· · ▷');

    // 3. Galaxy machine card width follows canvasWidth (two widths inside [176, 350], two sizes)
    const twoMachSnap = buildLiveSnapshot(
      {
        machines: [
          { name: null, layout: 'ready' },
          { name: 'ash', layout: 'ready' },
        ],
        spaces: [
          makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true }),
          makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' }),
        ],
        agents: [],
        panes: [],
        terminals: [],
      },
      NOW,
    );
    const rootNarrow = renderUniverseScale(
      makeUniverseProps(twoMachSnap, { canvasWidth: 560, canvasHeight: 720 }),
    );
    const rootWide = renderUniverseScale(
      makeUniverseProps(twoMachSnap, { canvasWidth: 800, canvasHeight: 720 }),
    );
    const cardNarrow = findById(rootNarrow, 'machine-card-local:');
    const cardWide = findById(rootWide, 'machine-card-local:');
    expect(cardNarrow).not.toBeNull();
    expect(cardWide).not.toBeNull();
    const narrowW = lastCallArg(cardNarrow as RecordedNode, 'w') as number;
    const wideW = lastCallArg(cardWide as RecordedNode, 'w') as number;
    // columns = 2: 560 -> side 205 -> w 243; 800 -> side 325 -> w 363
    expect(narrowW).toBe(243);
    expect(wideW).toBe(363);
    expect(narrowW).toBeLessThan(wideW);
  });

  test('system planet columns map scanEmphasis levels to exact UI opacity values (1, 0.55, 0.5, 0.34)', () => {
    const demoSnap = buildDemoSnapshot(NOW);
    const sys0 = demoSnap.systems[0];
    expect(sys0).toBeDefined();
    if (!sys0) return;

    const basePeers = indexSnapshot(demoSnap).peersBySystem.get(sys0.id) ?? [];
    const template = basePeers[0];
    expect(template).toBeDefined();
    if (!template) return;

    const peerQuiet = {
      ...template,
      id: 'p-quiet',
      address: 'tq',
      status: 'working' as const,
      contextUsed: 50,
      contextCapacity: 100,
    };
    const peerBlocked = {
      ...template,
      id: 'p-blocked',
      address: 'tb',
      status: 'blocked' as const,
      contextUsed: 80,
      contextCapacity: 100,
    };
    const peerUnknownCtx = {
      ...template,
      id: 'p-unknown',
      address: 'tu',
      status: 'idle' as const,
      contextUsed: null,
      contextCapacity: null,
    };
    const snap = {
      ...demoSnap,
      systems: [
        { ...sys0, planetIds: [peerQuiet.id, peerBlocked.id, peerUnknownCtx.id], moonCount: 0 },
      ],
      bodies: [peerQuiet, peerBlocked, peerUnknownCtx],
      exchanges: [],
    };

    // Attention scan: blocked -> 1 (normal), quiet working -> 0.34 (quiet)
    const attentionRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        scan: 'attention',
        machineId: sys0.machineId,
        systemId: sys0.id,
      }),
    );
    expect(
      lastCallArg(findById(attentionRoot, 'peer-col-p-blocked') as RecordedNode, 'opacity'),
    ).toBe(1);
    expect(
      lastCallArg(findById(attentionRoot, 'peer-col-p-quiet') as RecordedNode, 'opacity'),
    ).toBe(0.34);

    // Context scan: >= 0.7 -> 1 (normal), < 0.7 -> 0.5 (low), unknown -> 0.55 (unknown)
    const contextRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        scan: 'context',
        machineId: sys0.machineId,
        systemId: sys0.id,
      }),
    );
    expect(
      lastCallArg(findById(contextRoot, 'peer-col-p-blocked') as RecordedNode, 'opacity'),
    ).toBe(1);
    expect(lastCallArg(findById(contextRoot, 'peer-col-p-quiet') as RecordedNode, 'opacity')).toBe(
      0.5,
    );
    expect(
      lastCallArg(findById(contextRoot, 'peer-col-p-unknown') as RecordedNode, 'opacity'),
    ).toBe(0.55);
  });

  test('selected blocked and working moons keep their status ring inside an outer cyan selection rim at system and planet scale, and zoomed bodies show both without shifting', () => {
    const t = uiTokens();
    const snap = buildLiveSnapshot(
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
            name: 'Lead',
            status: 'working',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't2',
            name: 'BlockedHelper',
            parent: 't1',
            status: 'blocked',
            statusMessage: 'Approve write?',
            blockedKind: 'permission',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't4',
            name: 'WorkingHelper',
            parent: 't1',
            status: 'working',
            statusMessage: 'Running checks',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't3',
            name: 'BlockedLead',
            status: 'blocked',
            statusMessage: 'Need decision',
            blockedKind: 'question',
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const parent = snap.bodies.find((b) => b.address === 't1');
    const blockedMoon = snap.bodies.find((b) => b.address === 't2');
    const workingMoon = snap.bodies.find((b) => b.address === 't4');
    const blockedLead = snap.bodies.find((b) => b.address === 't3');
    const sys = snap.systems[0];
    expect(parent && blockedMoon && workingMoon && blockedLead && sys).toBeTruthy();
    if (!(parent && blockedMoon && workingMoon && blockedLead && sys)) return;

    // 1. System scale: unselected vs selected blocked moon (outer cyan rim + inner blocked ring + ! badge, same footprint)
    const sysUnselRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: sys.machineId,
        systemId: sys.id,
        selection: { kind: 'none' },
      }),
    );
    const sysUnselBlockedSat = findById(
      sysUnselRoot,
      `satellite-${parent.id}-${blockedMoon.id}`,
    ) as RecordedNode;
    expect(lastCallArg(sysUnselBlockedSat, 'border_color')).toBe(t.transparent);

    const sysBlockedSelRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: sys.machineId,
        systemId: sys.id,
        selection: { kind: 'body', bodyId: blockedMoon.id },
      }),
    );
    const sysBlockedSat = findById(
      sysBlockedSelRoot,
      `satellite-${parent.id}-${blockedMoon.id}`,
    ) as RecordedNode;
    expect(sysBlockedSat).not.toBeNull();
    // Same position and reserved size (zero shift on selection)
    expect(lastCallArg(sysBlockedSat, 'left')).toBe(lastCallArg(sysUnselBlockedSat, 'left'));
    expect(lastCallArg(sysBlockedSat, 'top')).toBe(lastCallArg(sysUnselBlockedSat, 'top'));
    expect(lastCallArg(sysBlockedSat, 'size')).toBe(lastCallArg(sysUnselBlockedSat, 'size'));
    // Outer cyan rim + inner blocked status ring + blocked attention disc
    expect(lastCallArg(sysBlockedSat, 'border_color')).toBe(t.cyan);
    const sysBlockedInner = sysBlockedSat.childNodes[0] as RecordedNode;
    expect(lastCallArg(sysBlockedInner, 'border_color')).toBe(t.blocked);
    expect(lastCallArg(sysBlockedInner, 'size')).toBeLessThan(
      lastCallArg(sysBlockedSat, 'size') as number,
    );
    const sysSatBadge = findNodes(sysBlockedSat, isDisc('attention'))[0];
    expect(sysSatBadge).toBeDefined();
    expect(lastCallArg(sysSatBadge as RecordedNode, 'bg')).toBe(t.blocked);

    // System scale: selected WORKING moon keeps working status ring inside outer cyan rim
    const sysWorkingSelRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: sys.machineId,
        systemId: sys.id,
        selection: { kind: 'body', bodyId: workingMoon.id },
      }),
    );
    const sysWorkingSat = findById(
      sysWorkingSelRoot,
      `satellite-${parent.id}-${workingMoon.id}`,
    ) as RecordedNode;
    expect(lastCallArg(sysWorkingSat, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(sysWorkingSat.childNodes[0] as RecordedNode, 'border_color')).toBe(
      t.working,
    );

    // 2. Planet scale (zoomed on parent): both satellite and direct moon chip keep status ring inside outer cyan rim
    const planetBlockedSelRoot = renderPlanetScale(
      makeUniverseProps(snap, {
        scale: 'planet',
        machineId: sys.machineId,
        systemId: sys.id,
        planetId: parent.id,
        selection: { kind: 'body', bodyId: blockedMoon.id },
      }),
    );
    const zoomBlockedSat = findById(
      planetBlockedSelRoot,
      `satellite-${parent.id}-${blockedMoon.id}`,
    ) as RecordedNode;
    expect(lastCallArg(zoomBlockedSat, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(zoomBlockedSat.childNodes[0] as RecordedNode, 'border_color')).toBe(
      t.blocked,
    );
    const zoomSatBadge = findNodes(zoomBlockedSat, isDisc('attention'))[0];
    expect(zoomSatBadge).toBeDefined();
    expect(lastCallArg(zoomSatBadge as RecordedNode, 'bg')).toBe(t.blocked);

    const blockedChip = findById(
      planetBlockedSelRoot,
      `orbit-moon-${blockedMoon.id}`,
    ) as RecordedNode;
    expect(lastCallArg(blockedChip, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(blockedChip.childNodes[0] as RecordedNode, 'border_color')).toBe(t.blocked);
    expect(lastCallArg(blockedChip.childNodes[0] as RecordedNode, 'bg')).toBe(t.cyanFill);
    expect(collectText(blockedChip).join(' ')).toContain('Needs you');

    const planetWorkingSelRoot = renderPlanetScale(
      makeUniverseProps(snap, {
        scale: 'planet',
        machineId: sys.machineId,
        systemId: sys.id,
        planetId: parent.id,
        selection: { kind: 'body', bodyId: workingMoon.id },
      }),
    );
    const zoomWorkingSat = findById(
      planetWorkingSelRoot,
      `satellite-${parent.id}-${workingMoon.id}`,
    ) as RecordedNode;
    expect(lastCallArg(zoomWorkingSat, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(zoomWorkingSat.childNodes[0] as RecordedNode, 'border_color')).toBe(
      t.working,
    );
    const workingChip = findById(
      planetWorkingSelRoot,
      `orbit-moon-${workingMoon.id}`,
    ) as RecordedNode;
    expect(lastCallArg(workingChip, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(workingChip.childNodes[0] as RecordedNode, 'border_color')).toBe(t.working);
    expect(collectText(workingChip).join(' ')).toContain('Working');

    // 3. Planet scale zoomed directly on a blocked body AND a working body:
    // status/alert orbit keeps its own color; outer cyan selection rim sits OUTSIDE it
    const zoomedBlockedRoot = renderPlanetScale(
      makeUniverseProps(snap, {
        scale: 'planet',
        machineId: sys.machineId,
        systemId: sys.id,
        planetId: blockedLead.id,
        selection: { kind: 'body', bodyId: blockedLead.id },
      }),
    );
    const blockedOrbitSvg = findNodes(
      zoomedBlockedRoot,
      // The orbit ring, not a button's icon.
      (n) => n.kind === 'svg' && Number(lastCallArg(n, 'size') ?? 0) > 40,
    )[0] as RecordedNode;
    expect(blockedOrbitSvg).toBeDefined();
    expect(lastCallArg(blockedOrbitSvg, 'text_color')).toBe(t.blocked);
    const blockedOrbitSize = lastCallArg(blockedOrbitSvg, 'size') as number;
    const blockedCyanRim = findNodes(
      zoomedBlockedRoot,
      (n) =>
        lastCallArg(n, 'border_color') === t.cyan && typeof lastCallArg(n, 'size') === 'number',
    )[0];
    expect(blockedCyanRim).toBeDefined();
    expect(lastCallArg(blockedCyanRim as RecordedNode, 'size') as number).toBeGreaterThan(
      blockedOrbitSize,
    );
    const zoomedAlertBadge = findNodes(zoomedBlockedRoot, isDisc('attention'))[0];
    expect(zoomedAlertBadge).toBeDefined();
    expect(lastCallArg(zoomedAlertBadge as RecordedNode, 'bg')).toBe(t.blocked);

    const zoomedWorkingRoot = renderPlanetScale(
      makeUniverseProps(snap, {
        scale: 'planet',
        machineId: sys.machineId,
        systemId: sys.id,
        planetId: parent.id,
        selection: { kind: 'body', bodyId: parent.id },
      }),
    );
    const workingOrbitSvg = findNodes(
      zoomedWorkingRoot,
      // The orbit ring, not a button's icon.
      (n) => n.kind === 'svg' && Number(lastCallArg(n, 'size') ?? 0) > 40,
    )[0] as RecordedNode;
    expect(lastCallArg(workingOrbitSvg, 'text_color')).toBe(t.working);
    const workingOrbitSize = lastCallArg(workingOrbitSvg, 'size') as number;
    const workingCyanRim = findNodes(
      zoomedWorkingRoot,
      (n) =>
        lastCallArg(n, 'border_color') === t.cyan && typeof lastCallArg(n, 'size') === 'number',
    )[0];
    expect(workingCyanRim).toBeDefined();
    expect(lastCallArg(workingCyanRim as RecordedNode, 'size') as number).toBeGreaterThan(
      workingOrbitSize,
    );
  });

  test('mixed unavailable/live request marks explain the split on hover across Machine card, System row, and System card', () => {
    const snap = buildLiveSnapshot(
      {
        machines: [
          { name: null, layout: 'ready' },
          { name: 'remote-off', layout: 'unavailable' },
        ],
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
            name: 'LocalBlocked',
            status: 'blocked',
            statusMessage: 'Local request',
            blockedKind: 'permission',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 'remote-off/t2',
            name: 'RemoteHelperBlocked',
            parent: 't1',
            status: 'blocked',
            statusMessage: 'Remote request',
            blockedKind: 'question',
          }),
        ],
      },
      NOW,
    );
    const localMachine = snap.machines.find((m) => m.id === 'local:');
    const sys = snap.systems.find((s) => s.id === 'sys:sp-1');
    expect(localMachine && sys).toBeTruthy();
    if (!(localMachine && sys)) return;
    const expectedTip = '1 of 2 requests from unavailable hosts';

    const universeRoot = renderUniverseScale(makeUniverseProps(snap, { scale: 'all' }));
    const machineReq = findById(universeRoot, `machine-req-${localMachine.id}`);
    expect(machineReq).not.toBeNull();
    expect(machineReq?.tooltipText).toBe(expectedTip);

    const sysRowReq = findById(universeRoot, `m-sys-req-${sys.id}`);
    expect(sysRowReq).not.toBeNull();
    expect(sysRowReq?.tooltipText).toBe(expectedTip);

    const galaxyRoot = renderGalaxyScale(
      makeUniverseProps(snap, { scale: 'galaxy', machineId: localMachine.id }),
    );
    const sysCardReq = findById(galaxyRoot, `sys-req-${sys.id}`);
    expect(sysCardReq).not.toBeNull();
    expect(sysCardReq?.tooltipText).toBe(expectedTip);
  });

  test('empty system says "system" not "working group" and Demo dock says "Assigned card" and "Unknown"', async () => {
    const { renderSystemDemoDock } = await importMod<{
      renderSystemDemoDock: (props: Record<string, unknown>) => RecordedNode;
    }>('views/universe/dock/index.ts');

    const emptySnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [
          {
            id: 'sp-empty',
            name: 'Quiet',
            named: true,
            folder: null,
            machine: null,
            branch: null,
            active: false,
          },
        ],
        agents: [],
        panes: [],
        terminals: [],
      },
      NOW,
    );
    const emptySys = emptySnap.systems[0];
    expect(emptySys).toBeDefined();
    if (!emptySys) return;
    const emptyRoot = renderSystemScale(
      makeUniverseProps(emptySnap, {
        scale: 'system',
        machineId: emptySys.machineId,
        systemId: emptySys.id,
      }),
    );
    const emptyText = collectText(emptyRoot).join(' ');
    expect(emptyText).toContain('No active agents in this system.');
    expect(emptyText).not.toContain('working group');

    const demoSnap = buildDemoSnapshot(NOW);
    const sys0 = demoSnap.systems[0];
    const peer0 = demoSnap.bodies.find((b) => b.id === sys0?.planetIds[0]);
    const ex0 = demoSnap.exchanges[0];
    expect(sys0 && peer0 && ex0).toBeTruthy();
    if (!(sys0 && peer0 && ex0)) return;
    const customDemo = {
      ...demoSnap,
      bodies: demoSnap.bodies.map((b) =>
        b.id === peer0.id ? { ...b, cardNumber: 42, cardTitle: null } : b,
      ),
      exchanges: [{ ...ex0, atMs: Number.NaN }],
    };
    const dockRoot = renderSystemDemoDock({
      t: uiTokens(),
      sysExchanges: customDemo.exchanges,
      assignedPeers: customDemo.bodies.filter(
        (b) => sys0.planetIds.includes(b.id) && b.cardNumber !== null,
      ),
      sysWorkstations: customDemo.workstations,
      expandedLists: new Set<string>(),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_HANDLERS,
    });
    const dockTexts = collectText(dockRoot);
    expect(dockTexts).toContain('Assigned card');
    expect(dockTexts.join(' ')).not.toContain('work order');
    expect(dockTexts).toContain('Unknown');
    expect(dockTexts).not.toContain('unknown');
  });

  test('error uses dashed orbit SVG at >=80px and failed disc (solid rim below 80px), blocked keeps solid orbit + attention disc, and failed parent keeps blocked-descendant count separate', async () => {
    const { planetVisual } = await importMod<{
      planetVisual: (
        tokens: Record<string, string>,
        planet: Record<string, unknown>,
        opts: Record<string, unknown>,
      ) => RecordedNode;
    }>('bodies/planet-visual.ts');
    const t = uiTokens();
    const snap = buildLiveSnapshot(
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
            name: 'FailedLead',
            status: 'error',
            statusMessage: 'Crash in runner',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't2',
            name: 'BlockedMoon',
            parent: 't1',
            status: 'blocked',
            statusMessage: 'Approve?',
            blockedKind: 'permission',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't3',
            name: 'ErrorMoon',
            parent: 't1',
            status: 'error',
            statusMessage: 'Helper failed',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't4',
            name: 'BlockedLead',
            status: 'blocked',
            statusMessage: 'Need input',
            blockedKind: 'question',
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const failedLead = snap.bodies.find((b) => b.address === 't1');
    const blockedMoon = snap.bodies.find((b) => b.address === 't2');
    const errorMoon = snap.bodies.find((b) => b.address === 't3');
    const blockedLead = snap.bodies.find((b) => b.address === 't4');
    const sys = snap.systems[0];
    expect(failedLead && blockedMoon && errorMoon && blockedLead && sys).toBeTruthy();
    if (!(failedLead && blockedMoon && errorMoon && blockedLead && sys)) return;

    const sysRoot = renderSystemScale(
      makeUniverseProps(snap, {
        scale: 'system',
        machineId: sys.machineId,
        systemId: sys.id,
      }),
    );

    // 1. Failed parent (>= 80px): dashed error orbit SVG + red failed disc + Error status text + separate helper pill
    const failedCol = findById(sysRoot, `peer-col-${failedLead.id}`) as RecordedNode;
    // The state badge above the planet has an icon of its own.
    const orbitOf = (column: RecordedNode): RecordedNode =>
      findNodes(
        column,
        (n) => n.kind === 'svg' && n.srcPath?.includes('/orbit') === true,
      )[0] as RecordedNode;
    const failedOrbit = orbitOf(failedCol);
    expect(failedOrbit.srcPath).toBe('mods/simian-space/orbit-dashed.svg');
    expect(lastCallArg(failedOrbit, 'text_color')).toBe(t.error);
    const failedBadge = findNodes(failedCol, isDisc('failed'))[0];
    expect(failedBadge).toBeDefined();
    expect(lastCallArg(failedBadge as RecordedNode, 'bg')).toBe(t.error);
    expect(collectText(failedCol).join(' ')).toContain('Failed');

    const helperPill = findById(failedCol, `moon-request-${failedLead.id}`) as RecordedNode;
    expect(helperPill).not.toBeNull();
    expect(signsOf(helperPill)).toContain('[attention] 1');

    // 2. Blocked planet: solid orbit SVG + amber attention disc
    const blockedCol = findById(sysRoot, `peer-col-${blockedLead.id}`) as RecordedNode;
    const blockedOrbit = orbitOf(blockedCol);
    expect(blockedOrbit.srcPath).toBe('mods/simian-space/orbit.svg');
    const blockedBadge = findNodes(blockedCol, isDisc('attention'))[0];
    expect(blockedBadge).toBeDefined();
    expect(lastCallArg(blockedBadge as RecordedNode, 'bg')).toBe(t.blocked);

    // 3. Satellites (< 80px): error moon uses solid red rim + failed disc; blocked moon uses solid amber rim + attention disc
    const errSat = findById(sysRoot, `satellite-${failedLead.id}-${errorMoon.id}`) as RecordedNode;
    expect(lastCallArg(errSat.childNodes[0] as RecordedNode, 'border_color')).toBe(t.error);
    const errSatBadge = findNodes(errSat, isDisc('failed'))[0];
    expect(errSatBadge).toBeDefined();
    expect(lastCallArg(errSatBadge as RecordedNode, 'bg')).toBe(t.error);

    const blkSat = findById(
      sysRoot,
      `satellite-${failedLead.id}-${blockedMoon.id}`,
    ) as RecordedNode;
    expect(lastCallArg(blkSat.childNodes[0] as RecordedNode, 'border_color')).toBe(t.blocked);
    const blkSatBadge = findNodes(blkSat, isDisc('attention'))[0];
    expect(blkSatBadge).toBeDefined();
    expect(lastCallArg(blkSatBadge as RecordedNode, 'bg')).toBe(t.blocked);

    // 4. Small planetVisual (< 80px track): uses solid orbit.svg + failed disc
    const smallErr = planetVisual(t, failedLead as unknown as Record<string, unknown>, {
      scale: 'card',
      frameSize: 60,
      selected: false,
      reducedMotion: true,
      blockedMoons: [],
      isMoonWaiting: () => false,
      totalMoons: 0,
    });
    const smallOrbit = findNodes(smallErr, (n) => n.kind === 'svg')[0] as RecordedNode;
    expect(smallOrbit.srcPath).toBe('mods/simian-space/orbit.svg');
    const smallBadge = findNodes(smallErr, isDisc('failed'))[0];
    expect(smallBadge).toBeDefined();
  });

  test('failed moon with waiting descendants keeps the failed disc, preserves the ancestor count, and names both in satellite tooltip and direct chip detail', () => {
    const t = uiTokens();
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [
        {
          id: 'sp-1',
          name: 'Alpha',
          named: true,
          folder: '/work/alpha',
          machine: null,
          branch: 'main',
          active: true,
        },
      ],
      panes: [],
      agents: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'RootLead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't2', name: 'FailedMoon', parent: 't1', status: 'error' }),
        makeTerminal({
          address: 't3',
          name: 'WaitingSub1',
          parent: 't2',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Approve patch?',
        }),
        makeTerminal({
          address: 't4',
          name: 'WaitingSub2',
          parent: 't2',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Run migration?',
        }),
      ],
    };

    // Case 1: 1 waiting descendant below failed moon
    const singleSnap = buildLiveSnapshot({ ...input, terminals: input.terminals.slice(0, 3) }, NOW);
    const root1 = singleSnap.bodies.find((b) => b.address === 't1');
    const failed1 = singleSnap.bodies.find((b) => b.address === 't2');
    const sys1 = singleSnap.systems[0];
    expect(root1 && failed1 && sys1).toBeTruthy();
    if (!(root1 && failed1 && sys1)) return;

    // System scale: satellite keeps × & error rim, tooltip names both, ancestor pill keeps its count
    const sysView = renderSystemScale(
      makeUniverseProps(singleSnap, {
        scale: 'system',
        machineId: sys1.machineId,
        systemId: sys1.id,
      }),
    );
    const satSys = findById(sysView, `satellite-${root1.id}-${failed1.id}`) as RecordedNode;
    expect(satSys).not.toBeNull();
    expect(lastCallArg(satSys.childNodes[0] as RecordedNode, 'border_color')).toBe(t.error);
    expect(signsOf(satSys)).toContain('[failed]');
    expect(signsOf(satSys)).not.toContain('[attention]');
    expect(satSys.tooltipText).toBe('FailedMoon · Failed · 1 helper needs you');

    const pillSys = findById(sysView, `moon-request-${root1.id}`) as RecordedNode;
    expect(pillSys).not.toBeNull();
    expect(signsOf(pillSys)).toContain('[attention] 1');

    // Planet zoom scale: satellite tooltip + direct chip detail both name "Failed · 1 helper needs you",
    // direct chip inner border stays error (not blocked), and ancestor pill keeps its count
    const planetView1 = renderPlanetScale(
      makeUniverseProps(singleSnap, {
        scale: 'planet',
        machineId: sys1.machineId,
        systemId: sys1.id,
        planetId: root1.id,
      }),
    );
    const satZoom1 = findById(planetView1, `satellite-${root1.id}-${failed1.id}`) as RecordedNode;
    expect(satZoom1.tooltipText).toBe('FailedMoon · Failed · 1 helper needs you');
    expect(signsOf(satZoom1)).toContain('[failed]');

    const chipZoom1 = findById(planetView1, `orbit-moon-${failed1.id}`) as RecordedNode;
    expect(chipZoom1).not.toBeNull();
    expect(lastCallArg(chipZoom1.childNodes[0] as RecordedNode, 'border_color')).toBe(t.error);
    expect(signsOf(chipZoom1)).toContain('[failed]');
    expect(collectText(chipZoom1)).toContain('Failed · 1 helper needs you');

    const pillZoom1 = findById(planetView1, `moon-request-${root1.id}`) as RecordedNode;
    expect(signsOf(pillZoom1)).toContain('[attention] 1');

    // Case 2: 2 waiting descendants -> plural "Failed · 2 helpers need you" and an ancestor count of 2
    const multiSnap = buildLiveSnapshot(input, NOW);
    const root2 = multiSnap.bodies.find((b) => b.address === 't1');
    const failed2 = multiSnap.bodies.find((b) => b.address === 't2');
    const sys2 = multiSnap.systems[0];
    expect(root2 && failed2 && sys2).toBeTruthy();
    if (!(root2 && failed2 && sys2)) return;

    const planetView2 = renderPlanetScale(
      makeUniverseProps(multiSnap, {
        scale: 'planet',
        machineId: sys2.machineId,
        systemId: sys2.id,
        planetId: root2.id,
      }),
    );
    const satZoom2 = findById(planetView2, `satellite-${root2.id}-${failed2.id}`) as RecordedNode;
    expect(satZoom2.tooltipText).toBe('FailedMoon · Failed · 2 helpers need you');
    const chipZoom2 = findById(planetView2, `orbit-moon-${failed2.id}`) as RecordedNode;
    expect(collectText(chipZoom2)).toContain('Failed · 2 helpers need you');
    const pillZoom2 = findById(planetView2, `moon-request-${root2.id}`) as RecordedNode;
    expect(signsOf(pillZoom2)).toContain('[attention] 2');
  });
});

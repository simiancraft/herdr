import { describe, expect, test } from 'bun:test';
import { buildLiveSnapshot } from '../../../src/mods/spaces-plus/model/live.ts';
import { indexSnapshot } from '../../../src/mods/spaces-plus/model/select.ts';
import type {
  LiveInput,
  RawSpace,
  RawTerminal,
  SpacesPlusSnapshot,
} from '../../../src/mods/spaces-plus/model/types.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from './kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/theme.ts');
const { renderGalaxyScale, renderUniverseScale } = await importMod<{
  renderUniverseScale: (props: Record<string, unknown>) => RecordedNode;
  renderGalaxyScale: (props: Record<string, unknown>) => RecordedNode;
}>('ui/universe/galaxy.ts');
const { renderSystemScale } = await importMod<{
  renderSystemScale: (props: Record<string, unknown>) => RecordedNode;
}>('ui/universe/system.ts');
const { renderPlanetScale } = await importMod<{
  renderPlanetScale: (props: Record<string, unknown>) => RecordedNode;
}>('ui/universe/planet.ts');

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
    tabLabel: null,
    argv: [],
    foregroundArgv: [],
    ...overrides,
  };
}

function makeUniverseProps(
  snapshot: SpacesPlusSnapshot,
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
    handlers: NOOP_HANDLERS,
    ...overrides,
  };
}

describe('Universe views call-site pins (Review 9 step 6)', () => {
  test('U1: machine attention badge renders in every connection state (connected, offline, loading, unknown)', () => {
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
      ['machine-card-machine:local', '! 1 needs you'],
      ['machine-card-machine:ash', '! 1 · Last known'],
      ['machine-card-machine:loom', '! 1 needs you'],
      ['machine-card-machine:mist', '! 1 needs you'],
    ] as const) {
      const card = findById(root, id);
      expect(card).not.toBeNull();
      expect(collectText(card as RecordedNode)).toContain(expected);
    }
  });

  test('U2: machine attention badge renders "! 1 · Last known" when all counted requests are offline-hosted', () => {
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
          name: 'OfflineMoon',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Run build?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderUniverseScale(makeUniverseProps(snap));
    const localCard = findById(root, 'machine-card-machine:local');
    expect(localCard).not.toBeNull();
    expect(collectText(localCard as RecordedNode)).toContain('! 1 · Last known');
    expect(collectText(localCard as RecordedNode)).not.toContain('! 1 needs you');
  });

  test('U3: system card attention badge renders "! 1 · Last known" when all counted requests are offline-hosted', () => {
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
          name: 'OfflineMoon',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Run build?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderGalaxyScale(
      makeUniverseProps(snap, { scale: 'galaxy', machineId: 'machine:local' }),
    );
    const sysCard = findById(root, 'system-card-sys:sp-local');
    expect(sysCard).not.toBeNull();
    expect(collectText(sysCard as RecordedNode)).toContain('! 1 · Last known');
    expect(collectText(sysCard as RecordedNode)).not.toContain('! 1 needs you');
  });

  test('U6: system planet card helper pill counts every descendant moon at depth 2+', () => {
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
        machineId: 'machine:local',
        systemId: 'sys:sp-1',
      }),
    );
    const pill = findById(root, 'moon-request-planet:t1');
    expect(pill).not.toBeNull();
    expect(collectText(pill as RecordedNode)).toContain('2 moons');
    expect(collectText(pill as RecordedNode)).toContain('! 1');
    expect(pill?.tooltipText).toBe('2 moons total · 1 direct · 1 needs you');
  });

  test('U6b: zoomed planet view helper pill counts every descendant moon at depth 2+', () => {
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
        machineId: 'machine:local',
        systemId: 'sys:sp-1',
        planetId: 'planet:t1',
      }),
    );
    const pill = findById(root, 'moon-request-planet:t1');
    expect(pill).not.toBeNull();
    expect(collectText(pill as RecordedNode)).toContain('2 moons');
    expect(collectText(pill as RecordedNode)).toContain('! 1');
    expect(pill?.tooltipText).toBe('2 moons total · 1 direct · 1 needs you');
  });

  test('U14: zoomed planet header location uses placed system machine and separates differing host', () => {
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
        machineId: 'machine:local',
        systemId: 'sys:sp-1',
        planetId: runner?.id ?? null,
      }),
    );
    const texts = collectText(root);
    expect(texts).toContain('This computer / Alpha · host: vps · vps/t8');
    expect(texts).not.toContain('vps / Alpha / vps/t8');
  });

  test('U19: system planet waiting mark and intermediate moon badge turn on for a blocked grandchild moon', () => {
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
        machineId: 'machine:local',
        systemId: 'sys:sp-1',
        scan: 'attention',
      }),
    );

    const peerCol = findById(root, 'peer-col-planet:t1');
    expect(peerCol).not.toBeNull();
    expect(lastCallArg(peerCol as RecordedNode, 'border_color')).toBe(t.blocked);
    expect(lastCallArg(peerCol as RecordedNode, 'opacity')).toBe(1);

    const relay = snap.bodies.find((b) => b.address === 't2');
    expect(relay).toBeDefined();
    const directMoonSatellite = findById(root, `satellite-planet:t1-${relay?.id ?? ''}`);
    expect(directMoonSatellite).not.toBeNull();
    expect(collectText(directMoonSatellite as RecordedNode)).toContain('!');
  });
});

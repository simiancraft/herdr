import { describe, expect, test } from 'bun:test';
import { formatEventDisplay } from '../../../../../src/mods/simian-space/model/format/event.ts';
import {
  formatSystemActivityLine,
  formatSystemWorkingPill,
} from '../../../../../src/mods/simian-space/model/format/fleet.ts';
import {
  isLocalMachineId,
  machineIdOf,
} from '../../../../../src/mods/simian-space/model/live/draft.ts';
import { parseRawTerminal } from '../../../../../src/mods/simian-space/model/live/parse.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import {
  eventsModePresentation,
  matchesEventFilter,
} from '../../../../../src/mods/simian-space/model/mode.ts';
import { isSystemAttentionLastKnown } from '../../../../../src/mods/simian-space/model/select/availability.ts';
import { resolveSelection } from '../../../../../src/mods/simian-space/model/select/selection.ts';
import {
  indexSnapshot,
  recentEventsAsc,
} from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  LiveInput,
  RawAgent,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
} from '../../../../../src/mods/simian-space/model/types.ts';

const NOW = 1_760_000_000_000;

function makeTerminal(overrides: Partial<RawTerminal> & { address: string }): RawTerminal {
  return {
    state: 'live',
    name: null,
    template: null,
    title: null,
    parent: null,
    cwd: null,
    foregroundCwd: null,
    status: 'working',
    app: null,
    statusMessage: null,
    blockedKind: null,
    statusMs: null,
    programName: null,
    spaceLabel: null,
    argv: [],
    foregroundArgv: [],
    ...overrides,
  };
}

function makeSpace(overrides: Partial<RawSpace> & { id: string; name: string }): RawSpace {
  return {
    named: true,
    folder: null,
    machine: null,
    branch: null,
    active: false,
    ...overrides,
  };
}

function makeAgent(overrides: Partial<RawAgent> & { address: string }): RawAgent {
  return {
    pane: null,
    space: null,
    tab: null,
    status: 'working',
    sinceMs: null,
    app: null,
    programName: null,
    title: null,
    paneName: null,
    pinned: false,
    focused: false,
    ...overrides,
  };
}

function makePane(overrides: Partial<RawPane> & { pane: string; tab: string }): RawPane {
  return {
    terminal: null,
    title: null,
    name: null,
    cwd: null,
    branch: null,
    focused: false,
    ...overrides,
  };
}

function makeInput(overrides: Partial<LiveInput> = {}): LiveInput {
  return {
    machines: [],
    spaces: [],
    agents: [],
    panes: [],
    terminals: [],
    ...overrides,
  };
}

describe('buildLiveSnapshot', () => {
  test('counts every body once at the machine in its own address, including cross-machine subagents', () => {
    const machines: RawMachine[] = [
      { name: null, layout: 'ready' },
      { name: 'vps', layout: 'ready' },
    ];
    const spaces: RawSpace[] = [
      makeSpace({ id: 'sp-alpha', name: 'Alpha', machine: null, active: true }),
      makeSpace({ id: 'vps/sp-beta', name: 'Beta', machine: 'vps' }),
    ];
    const terminals: RawTerminal[] = [
      makeTerminal({
        address: 't1',
        name: 'Lead',
        status: 'working',
        spaceLabel: 'sp-alpha',
        statusMs: NOW - 5_000,
      }),
      makeTerminal({
        address: 'vps/t10',
        name: 'Remote Coordinator',
        status: 'working',
        spaceLabel: 'sp-beta',
        statusMs: NOW - 4_000,
      }),
      // Local subagent whose parent lives on `vps` -> counted once on local machine, NOT vps.
      makeTerminal({
        address: 't2',
        name: 'Local Helper',
        status: 'working',
        parent: 'vps/t10',
        statusMs: NOW - 3_000,
      }),
    ];

    const snap = buildLiveSnapshot(makeInput({ machines, spaces, terminals }), NOW);

    const localMachine = snap.machines.find((m) => m.id === 'local:');
    const vpsMachine = snap.machines.find((m) => m.id === 'machine:vps');
    const betaSys = snap.systems.find((s) => s.id === 'sys:vps/sp-beta');
    expect(localMachine?.totalAgents).toBe(2);
    expect(localMachine?.liveWorkingCount).toBe(2);
    expect(localMachine?.systemIds).toEqual(['sys:sp-alpha']);
    expect(vpsMachine?.totalAgents).toBe(1);
    expect(vpsMachine?.liveWorkingCount).toBe(1);
    expect(vpsMachine?.systemIds).toEqual(['sys:vps/sp-beta']);
    expect(betaSys?.machineId).toBe('machine:vps');

    const sumByMachine = snap.machines.reduce((acc, m) => acc + m.totalAgents, 0);
    expect(sumByMachine).toBe(snap.bodies.length);
    expect(snap.bodies.length).toBe(3);

    const helper = snap.bodies.find((b) => b.address === 't2');
    expect(helper?.role).toBe('moon');
    expect(helper?.parentId).toBe('planet:vps/t10');
    expect(helper?.machineId).toBe('local:');
    expect(helper?.systemId).toBe('sys:vps/sp-beta');
  });

  test('a blocked moon adds 1 to its system and machine attention counts while its parent stays working', () => {
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Harbor', active: true })],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Engineer',
          status: 'working',
          statusMessage: 'Implementing parser',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't2',
          name: 'Helper',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Trust this folder?',
          statusMs: NOW - 10_000,
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);
    const parent = snap.bodies.find((b) => b.address === 't1');
    const moon = snap.bodies.find((b) => b.address === 't2');
    const sys = snap.systems.find((s) => s.id === 'sys:sp-1');
    const local = snap.machines.find((m) => m.id === 'local:');

    expect(parent?.status).toBe('working');
    expect(parent?.currentTask).toBe('Implementing parser');
    expect(parent?.moonIds).toEqual(['planet:t2']);

    expect(moon?.role).toBe('moon');
    expect(moon?.status).toBe('blocked');
    expect(moon?.blockedKind).toBe('permission');
    expect(moon?.blockedRequest).toBe('Trust this folder?');
    expect(moon?.currentTask).toBeNull();

    expect(sys?.liveWorkingCount).toBe(1);
    expect(sys?.attentionCount).toBe(1);
    expect(sys?.moonCount).toBe(1);
    expect(sys?.planetIds).toEqual(['planet:t1']);

    expect(local?.liveWorkingCount).toBe(1);
    expect(local?.attentionCount).toBe(1);
    expect(local?.totalAgents).toBe(2);

    // Blocked moon is included in attentionQueue with role 'moon' and its parent's label.
    expect(snap.attentionQueue.length).toBe(1);
    expect(snap.attentionQueue[0]?.bodyId).toBe('planet:t2');
    expect(snap.attentionQueue[0]?.role).toBe('moon');
    expect(snap.attentionQueue[0]?.parentName).toBe('Engineer');
  });

  test('statusless child terminal becomes a ProcessRow under its parent, never a moon; parentless statusless terminal is omitted', () => {
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Harbor' })],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Builder',
          status: 'working',
          spaceLabel: 'sp-1',
          cwd: '/home/me/project',
        }),
        makeTerminal({
          address: 't2',
          name: 'typecheck-watch',
          parent: 't1',
          status: null,
          programName: 'bun',
          cwd: '/home/me/project/pkg',
          argv: ['bun', 'run', 'watch', '--secret-token', 'do-not-display'],
        }),
        makeTerminal({
          address: 't3',
          name: null,
          parent: 't1',
          status: null,
          programName: 'cargo',
          cwd: '/home/me/project/core',
          argv: ['cargo', 'test', 'private-prompt'],
        }),
        makeTerminal({
          address: 't4',
          name: 'orphan-shell',
          parent: null,
          status: null,
          programName: 'zsh',
        }),
        makeTerminal({
          address: 't5',
          name: 'finished-agent',
          state: 'finished',
          parent: 't1',
          status: 'done',
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);
    expect(snap.bodies.map((b) => b.address)).toEqual(['t1']);

    const builder = snap.bodies[0];
    expect(builder?.moonIds).toEqual([]);
    expect(builder?.processes).toEqual([
      { address: 't2', label: 'typecheck-watch', cwd: '/home/me/project/pkg' },
      { address: 't3', label: 'cargo', cwd: '/home/me/project/core' },
    ]);
    // Verify argv/prompts never leak into ProcessRow labels.
    for (const proc of builder?.processes ?? []) {
      expect(proc.label).not.toContain('secret-token');
      expect(proc.label).not.toContain('private-prompt');
    }
  });

  test('Rule 3 parent lookup: parent as given, else <same machine>/<parent>, else unassigned planet', () => {
    const input = makeInput({
      machines: [
        { name: null, layout: 'ready' },
        { name: 'vps', layout: 'ready' },
      ],
      spaces: [
        makeSpace({ id: 'sp-local', name: 'Local Work', machine: null }),
        makeSpace({ id: 'vps/sp-vps', name: 'VPS Work', machine: 'vps' }),
      ],
      terminals: [
        // Local t1 exists (and vps/t1 does NOT exist)
        makeTerminal({
          address: 't1',
          name: 'Local Lead',
          spaceLabel: 'sp-local',
        }),
        // vps/t2 exists (and local t2 does NOT exist)
        makeTerminal({
          address: 'vps/t2',
          name: 'VPS Lead',
          spaceLabel: 'sp-vps',
        }),
        // (a) Remote child with bare parent 't1': matches local 't1' as given, counted once on vps, inherits t1's space.
        makeTerminal({
          address: 'vps/t9',
          name: 'Cross-Machine Moon',
          parent: 't1',
        }),
        // (b) Remote child with bare parent 't2': local t2 absent, resolves via <same machine>/<parent> to vps/t2.
        makeTerminal({
          address: 'vps/t10',
          name: 'VPS Moon',
          parent: 't2',
        }),
        // (c) Remote child with bare parent 't99': absent on both local and vps -> unassigned planet on vps.
        makeTerminal({
          address: 'vps/t11',
          name: 'VPS Orphan',
          parent: 't99',
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);

    const localLead = snap.bodies.find((b) => b.address === 't1');
    const vpsLead = snap.bodies.find((b) => b.address === 'vps/t2');
    const crossMoon = snap.bodies.find((b) => b.address === 'vps/t9');
    const vpsMoon = snap.bodies.find((b) => b.address === 'vps/t10');
    const vpsOrphan = snap.bodies.find((b) => b.address === 'vps/t11');

    // (a) As-given match to local t1
    expect(crossMoon?.role).toBe('moon');
    expect(crossMoon?.parentId).toBe('planet:t1');
    expect(crossMoon?.machineId).toBe('machine:vps');
    expect(crossMoon?.systemId).toBe('sys:sp-local');
    expect(localLead?.moonIds).toEqual(['planet:vps/t9']);

    // (b) Same-machine fallback to vps/t2
    expect(vpsMoon?.role).toBe('moon');
    expect(vpsMoon?.parentId).toBe('planet:vps/t2');
    expect(vpsMoon?.machineId).toBe('machine:vps');
    expect(vpsMoon?.systemId).toBe('sys:vps/sp-vps');
    expect(vpsLead?.moonIds).toEqual(['planet:vps/t10']);

    // (c) Unknown parent -> unassigned planet on vps
    expect(vpsOrphan?.role).toBe('planet');
    expect(vpsOrphan?.parentId).toBeNull();
    expect(vpsOrphan?.machineId).toBe('machine:vps');
    expect(vpsOrphan?.systemId).toBe('unassigned:machine:vps');

    // Counting: vps/t9 is counted once on vps, NOT on local
    const localMachine = snap.machines.find((m) => m.id === 'local:');
    const vpsMachine = snap.machines.find((m) => m.id === 'machine:vps');
    expect(localMachine?.totalAgents).toBe(1);
    expect(vpsMachine?.totalAgents).toBe(4);

    const vpsUnassigned = snap.systems.find((s) => s.id === 'unassigned:machine:vps');
    expect(vpsUnassigned?.unassigned).toBe(true);
    expect(vpsUnassigned?.named).toBe(false);
    expect(vpsUnassigned?.planetIds).toEqual(['planet:vps/t11']);

    // Local machine has no unassigned bodies -> no synthetic Unassigned system.
    expect(snap.systems.find((s) => s.id === 'unassigned:local:')).toBeUndefined();
  });

  test('grandchild moon (child-of-child) resolves regardless of terminal array ordering and prevents cycles', () => {
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Relay' })],
      terminals: [
        // Listed grandchild -> child -> root (reverse order)
        makeTerminal({ address: 't3', name: 'Grandchild', parent: 't2', status: 'working' }),
        makeTerminal({ address: 't2', name: 'Child', parent: 't1', status: 'working' }),
        makeTerminal({
          address: 't1',
          name: 'Root',
          parent: null,
          status: 'working',
          spaceLabel: 'sp-1',
        }),
        // Mutual cycle t8 <-> t9 should break safely without infinite loops
        makeTerminal({ address: 't8', name: 'Cycle A', parent: 't9', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 't9', name: 'Cycle B', parent: 't8', spaceLabel: 'sp-1' }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);
    const root = snap.bodies.find((b) => b.address === 't1');
    const child = snap.bodies.find((b) => b.address === 't2');
    const grandchild = snap.bodies.find((b) => b.address === 't3');

    expect(root?.role).toBe('planet');
    expect(root?.moonIds).toEqual(['planet:t2']);

    expect(child?.role).toBe('moon');
    expect(child?.parentId).toBe('planet:t1');
    expect(child?.systemId).toBe('sys:sp-1');
    expect(child?.moonIds).toEqual(['planet:t3']);

    expect(grandchild?.role).toBe('moon');
    expect(grandchild?.parentId).toBe('planet:t2');
    expect(grandchild?.systemId).toBe('sys:sp-1');

    // Cycle broken: one node is root, one is moon
    const cA = snap.bodies.find((b) => b.address === 't8');
    const cB = snap.bodies.find((b) => b.address === 't9');
    expect(cA?.role !== cB?.role).toBe(true);
  });

  test('paneless parentless background agent (e.g. hc run --bg) appears in its machine Unassigned group and is counted', () => {
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Main' })],
      terminals: [
        makeTerminal({
          address: 't42',
          name: 'bg-indexer',
          parent: null,
          status: 'working',
          statusMessage: 'Indexing workspace',
          app: 'codex',
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);
    const bg = snap.bodies.find((b) => b.address === 't42');
    expect(bg).toBeDefined();
    expect(bg?.paneId).toBeNull();
    expect(bg?.role).toBe('planet');
    expect(bg?.systemId).toBe('unassigned:local:');
    expect(bg?.systemName).toBe('Unassigned');
    expect(bg?.software).toBe('codex');

    const unassigned = snap.systems.find((s) => s.id === 'unassigned:local:');
    expect(unassigned?.unassigned).toBe(true);
    expect(unassigned?.named).toBe(false);
    expect(unassigned?.liveWorkingCount).toBe(1);
    expect(unassigned?.planetIds).toEqual(['planet:t42']);

    const local = snap.machines.find((m) => m.id === 'local:');
    expect(local?.totalAgents).toBe(1);
    expect(local?.liveWorkingCount).toBe(1);
    expect(local?.systemIds).toContain('unassigned:local:');
  });

  test('body whose herdr.space is missing from spaces() goes to its machine Unassigned group and never vanishes', () => {
    const input = makeInput({
      machines: [{ name: 'laptop', layout: 'ready' }],
      spaces: [makeSpace({ id: 'laptop/sp-known', name: 'Known', machine: 'laptop' })],
      terminals: [
        makeTerminal({
          address: 'laptop/t7',
          name: 'Drifter',
          spaceLabel: 'sp-deleted',
          status: 'idle',
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);
    const drifter = snap.bodies.find((b) => b.address === 'laptop/t7');
    expect(drifter).toBeDefined();
    expect(drifter?.systemId).toBe('unassigned:machine:laptop');
    expect(drifter?.systemName).toBe('Unassigned');

    const unassigned = snap.systems.find((s) => s.id === 'unassigned:machine:laptop');
    expect(unassigned?.unassigned).toBe(true);
    expect(unassigned?.planetIds).toEqual(['planet:laptop/t7']);
  });

  test('attentionQueue contains blocked bodies ONLY, sorted oldest first with nulls last, excluding working, done, idle, and error', () => {
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Dock' })],
      agents: [
        makeAgent({
          address: 't2',
          pane: 'p2',
          space: 'sp-1',
          status: 'done',
          sinceMs: NOW - 1_200_000,
        }),
      ],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Long Runner',
          status: 'working',
          statusMs: NOW - 3_600_000,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't2',
          name: 'Finished Agent',
          status: 'done',
          statusMs: NOW - 1_200_000,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't3',
          name: 'Newer Blocked',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Keep existing schema?',
          statusMs: NOW - 15_000,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't4',
          name: 'Oldest Blocked',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Allow write to config?',
          statusMs: NOW - 90_000,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't5',
          name: 'Silent Blocked',
          status: 'blocked',
          blockedKind: null,
          statusMessage: null,
          statusMs: null,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't6',
          name: 'Idle Agent',
          status: 'idle',
          statusMs: NOW - 60_000,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't7',
          name: 'Errored Agent',
          status: 'error',
          statusMs: NOW - 45_000,
          spaceLabel: 'sp-1',
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);
    expect(snap.attentionQueue.map((item) => item.address)).toEqual(['t4', 't3', 't5']);
    expect(snap.attentionQueue[0]?.blockedKind).toBe('permission');
    expect(snap.attentionQueue[0]?.requestSummary).toBe('Allow write to config?');
    expect(snap.attentionQueue[1]?.blockedKind).toBe('question');
    expect(snap.attentionQueue[1]?.requestSummary).toBe('Keep existing schema?');
    expect(snap.attentionQueue[2]?.blockedKind).toBeNull();
    expect(snap.attentionQueue[2]?.requestSummary).toBeNull();
    expect(snap.attentionQueue[2]?.waitingSinceMs).toBeNull();

    const finished = snap.bodies.find((b) => b.address === 't2');
    expect(finished?.unreadCompletion).toBe(true);
  });

  test('moons retain their own cwd rather than inheriting their parent folder', () => {
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Repo', folder: '/home/me/space-root' })],
      panes: [
        makePane({
          pane: 'p1',
          terminal: 't1',
          tab: 'tab-1',
          cwd: '/home/me/parent-worktree',
          branch: 'feat/main',
        }),
      ],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Parent',
          spaceLabel: 'sp-1',
          cwd: '/home/me/parent-worktree',
        }),
        makeTerminal({
          address: 't2',
          name: 'Moon With Own Cwd',
          parent: 't1',
          cwd: '/home/me/moon-worktree',
        }),
        makeTerminal({
          address: 't3',
          name: 'Moon Without Cwd',
          parent: 't1',
          cwd: null,
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);
    const parent = snap.bodies.find((b) => b.address === 't1');
    const moonWithCwd = snap.bodies.find((b) => b.address === 't2');
    const moonWithoutCwd = snap.bodies.find((b) => b.address === 't3');

    expect(parent?.cwd).toBe('/home/me/parent-worktree');
    expect(moonWithCwd?.cwd).toBe('/home/me/moon-worktree');
    expect(moonWithoutCwd?.cwd).toBeNull();
  });

  test('unlisted machine gets connection unknown, never connected', () => {
    const input = makeInput({
      machines: [
        { name: null, layout: 'ready' },
        { name: 'desk', layout: 'loading' },
        { name: 'vps', layout: 'unavailable' },
      ],
      terminals: [makeTerminal({ address: 'orbiter/t5', name: 'Probe', status: 'working' })],
    });

    const snap = buildLiveSnapshot(input, NOW);
    const local = snap.machines.find((m) => m.id === 'local:');
    const desk = snap.machines.find((m) => m.id === 'machine:desk');
    const vps = snap.machines.find((m) => m.id === 'machine:vps');
    const orbiter = snap.machines.find((m) => m.id === 'machine:orbiter');

    expect(local?.connection).toBe('connected');
    expect(local?.lastSeenMs).toBeNull();
    expect(desk?.connection).toBe('loading');
    expect(desk?.lastSeenMs).toBeNull();
    expect(vps?.connection).toBe('unavailable');
    expect(vps?.lastSeenMs).toBeNull();
    expect(orbiter?.connection).toBe('unknown');
    expect(orbiter?.lastSeenMs).toBeNull();
    expect(orbiter?.totalAgents).toBe(1);
  });

  test('enforces Amendment 1 strict zero-invented-values contract across live snapshot', () => {
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Studio', folder: '/home/demo/app' })],
      agents: [
        makeAgent({
          address: 't1',
          pane: 'p1',
          space: 'sp-1',
          tab: 'tab-1',
          status: 'working',
          sinceMs: NOW - 30_000,
          title: 'tests passing',
          pinned: true,
          focused: true,
        }),
        // Agent defensively included even if omitted from terminals()
        makeAgent({
          address: 't99',
          pane: 'p99',
          space: 'sp-1',
          tab: 'tab-2',
          status: 'idle',
          sinceMs: null,
        }),
      ],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Pilot',
          title: 'tests passing',
          status: 'working',
          statusMessage: null,
          app: null,
          programName: null,
          spaceLabel: 'sp-1',
          statusMs: NOW - 30_000,
        }),
        makeTerminal({
          address: 't2',
          parent: 't1',
          status: 'blocked',
          statusMessage: null,
          blockedKind: null,
          app: null,
          programName: null,
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);

    expect(snap.mode).toBe('live');
    expect(snap.capturedAtMs).toBe(NOW);
    expect(snap.exchanges).toEqual([]);
    expect(snap.workstations).toEqual([]);
    expect(snap.factories).toEqual([]);

    for (const machine of snap.machines) {
      expect(machine.gpuUtilization).toBeNull();
      expect(machine.lastSeenMs).toBeNull();
    }

    for (const body of snap.bodies) {
      expect(body.intensity).toBeNull();
      expect(body.modelSizeLabel).toBeNull();
      expect(body.sizeBand).toBe('unknown');
      expect(body.account).toBeNull();
      expect(body.accountInferred).toBe(false);
      expect(body.rateLabel).toBeNull();
      expect(body.contextUsed).toBeNull();
      expect(body.contextCapacity).toBeNull();
      expect(body.workstationId).toBeNull();
      expect(body.cardNumber).toBeNull();
      expect(body.cardTitle).toBeNull();
      expect(body.factoryId).toBeNull();
      expect(body.lastAction).toBeNull();
      expect(body.lastActionAtMs).toBeNull();
      expect(body.history).toEqual([]);
      expect(body.software).not.toBe('Subagent');
    }

    // Terminal title ('tests passing') is preserved as title, NEVER copied into currentTask!
    const t1 = snap.bodies.find((b) => b.address === 't1');
    expect(t1?.title).toBe('tests passing');
    expect(t1?.currentTask).toBeNull();
    expect(t1?.software).toBeNull();
    expect(t1?.modelName).toBeNull();
    expect(t1?.modelSource).toBeNull();

    // Blocked moon with no reported message/software/agent row has null blockedRequest, null software, and null pinned.
    const t2 = snap.bodies.find((b) => b.address === 't2');
    expect(t2?.blockedRequest).toBeNull();
    expect(t2?.blockedKind).toBeNull();
    expect(t2?.software).toBeNull();
    expect(t2?.pinned).toBeNull();

    // Defensive agent fallback is present; every reporting body has an Events entry and
    // bodies without a reported timestamp keep `atMs: null` sorted last (no fabricated timestamp).
    const t99 = snap.bodies.find((b) => b.address === 't99');
    expect(t99).toBeDefined();
    expect(snap.events.map((e) => [e.bodyId, e.atMs])).toEqual([
      ['planet:t1', t1?.sinceMs ?? -1],
      ['planet:t2', null],
      ['planet:t99', null],
    ]);
  });

  test('prefers agents().since over stale terminals().status_ms and falls back to status_ms for paneless helpers', () => {
    const staleTerminalMs = NOW - 20 * 60_000;
    const authoritativeAgentMs = NOW - 10 * 60_000;
    const helperTerminalMs = NOW - 4 * 60_000;
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Bridge', active: true })],
      agents: [
        makeAgent({
          address: 't1',
          space: 'sp-1',
          status: 'working',
          sinceMs: authoritativeAgentMs,
        }),
        makeAgent({
          address: 't2',
          space: 'sp-1',
          status: 'working',
          sinceMs: null,
        }),
      ],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Architect',
          spaceLabel: 'sp-1',
          status: 'working',
          statusMs: staleTerminalMs,
        }),
        makeTerminal({
          address: 't2',
          name: 'Designer',
          spaceLabel: 'sp-1',
          status: 'working',
          statusMs: staleTerminalMs,
        }),
        // Paneless helper absent from agents() -> falls back to terminal status_ms
        makeTerminal({
          address: 't3',
          name: 'Helper',
          parent: 't1',
          status: 'working',
          statusMs: helperTerminalMs,
        }),
        // Paneless helper with neither timestamp
        makeTerminal({
          address: 't4',
          name: 'Silent Helper',
          parent: 't1',
          status: 'working',
          statusMs: null,
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);
    const arch = snap.bodies.find((b) => b.address === 't1');
    const design = snap.bodies.find((b) => b.address === 't2');
    const helper = snap.bodies.find((b) => b.address === 't3');
    const silent = snap.bodies.find((b) => b.address === 't4');

    expect(arch?.sinceMs).toBe(authoritativeAgentMs);
    expect(arch?.sinceSource).toBe('agent');
    expect(design?.sinceMs).toBe(staleTerminalMs);
    expect(design?.sinceSource).toBe('terminal');
    expect(helper?.sinceMs).toBe(helperTerminalMs);
    expect(helper?.sinceSource).toBe('terminal');
    expect(silent?.sinceMs).toBeNull();
    expect(silent?.sinceSource).toBeNull();
  });

  test('S4: unrecognized status words map to status unknown and stay on the map with helpers attached; absent status or missing state produce no body', () => {
    const unrecognizedWord = parseRawTerminal({
      address: 't-paused',
      state: 'live',
      status: 'paused',
      labels: { 'herdr.space': 'sp-1' },
    });
    const unrecognizedReport = parseRawTerminal({
      address: 't-paused-report',
      state: 'live',
      report: { state: 'queued' },
    });
    const helperOfUnknown = parseRawTerminal({
      address: 't-helper',
      state: 'live',
      parent: 't-paused',
      status: 'working',
    });
    const missingStatus = parseRawTerminal({
      address: 't-nostatus',
      state: 'live',
    });
    const blankStatus = parseRawTerminal({
      address: 't-blankstatus',
      state: 'live',
      status: '   ',
    });
    const missingState = parseRawTerminal({
      address: 't-nostate',
      status: 'working',
      report: { app: 'codex', state: 'working' },
    });

    expect(unrecognizedWord?.status).toBe('unknown');
    expect(unrecognizedReport?.status).toBe('unknown');
    expect(helperOfUnknown?.status).toBe('working');
    expect(missingStatus?.status).toBeNull();
    expect(blankStatus?.status).toBeNull();
    expect(missingState?.state).toBe('unknown');

    const terminals = [
      unrecognizedWord,
      unrecognizedReport,
      helperOfUnknown,
      missingStatus,
      blankStatus,
      missingState,
    ].filter((item): item is RawTerminal => item !== null);
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Bridge' })],
        terminals,
      }),
      NOW,
    );

    expect(snap.bodies.map((b) => [b.address, b.status, b.role]).sort()).toEqual([
      ['t-helper', 'working', 'moon'],
      ['t-paused', 'unknown', 'planet'],
      ['t-paused-report', 'unknown', 'planet'],
    ]);

    const pausedPlanet = snap.bodies.find((b) => b.address === 't-paused');
    const helperMoon = snap.bodies.find((b) => b.address === 't-helper');
    expect(pausedPlanet?.systemId).toBe('sys:sp-1');
    expect(pausedPlanet?.moonIds).toEqual(['planet:t-helper']);
    expect(helperMoon?.parentId).toBe('planet:t-paused');
    expect(helperMoon?.systemId).toBe('sys:sp-1');
    // Unknown-status body is counted in totalAgents but never in liveWorkingCount or attentionCount
    expect(snap.machines[0]?.totalAgents).toBe(3);
    expect(snap.machines[0]?.liveWorkingCount).toBe(1);
    expect(snap.machines[0]?.attentionCount).toBe(0);
  });

  test('machine and system liveWorkingCount count working bodies only, excluding idle, done, blocked, and error', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Workbench', active: true })],
        terminals: [
          makeTerminal({ address: 't1', status: 'working', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't2', status: 'idle', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't3', status: 'done', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't4', status: 'blocked', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't5', status: 'error', spaceLabel: 'sp-1' }),
        ],
      }),
      NOW,
    );

    const sys = snap.systems.find((s) => s.id === 'sys:sp-1');
    const local = snap.machines.find((m) => m.id === 'local:');

    expect(sys?.liveWorkingCount).toBe(1);
    expect(sys?.attentionCount).toBe(1);
    expect(local?.liveWorkingCount).toBe(1);
    expect(local?.attentionCount).toBe(1);
    expect(local?.totalAgents).toBe(5);
  });

  test('unreadCompletion distinguishes unseen done (true), seen done (false), and paneless done (null)', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Studio' })],
        agents: [
          makeAgent({ address: 't1', pane: 'pane-1', space: 'sp-1', status: 'done' }),
          makeAgent({ address: 't2', pane: 'pane-2', space: 'sp-1', status: 'idle' }),
        ],
        terminals: [
          makeTerminal({ address: 't1', name: 'Unseen Done', status: 'done', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't2', name: 'Seen Done', status: 'done', spaceLabel: 'sp-1' }),
          makeTerminal({
            address: 't3',
            name: 'Paneless Done',
            status: 'done',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't4',
            name: 'Working Helper',
            status: 'working',
            spaceLabel: 'sp-1',
          }),
        ],
      }),
      NOW,
    );

    const unseen = snap.bodies.find((b) => b.address === 't1');
    const seen = snap.bodies.find((b) => b.address === 't2');
    const paneless = snap.bodies.find((b) => b.address === 't3');
    const working = snap.bodies.find((b) => b.address === 't4');

    expect(unseen?.status).toBe('done');
    expect(unseen?.unreadCompletion).toBe(true);

    expect(seen?.status).toBe('done');
    expect(seen?.unreadCompletion).toBe(false);

    expect(paneless?.status).toBe('done');
    expect(paneless?.unreadCompletion).toBeNull();

    expect(working?.status).toBe('working');
    expect(working?.unreadCompletion).toBe(false);
  });

  test('enriches bodies with paneId, pinned, and focused from agents() and panes(), leaving pinned null for paneless helpers', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Studio' })],
        agents: [
          makeAgent({
            address: 't1',
            pane: 'pane-1',
            space: 'sp-1',
            tab: 'tab-1',
            status: 'working',
            pinned: true,
            focused: true,
          }),
          makeAgent({
            address: 't2',
            pane: 'pane-2',
            space: 'sp-1',
            tab: 'tab-1',
            status: 'working',
            pinned: false,
            focused: false,
          }),
        ],
        panes: [
          makePane({
            pane: 'pane-3',
            terminal: 't3',
            tab: 'tab-2',
            focused: true,
          }),
        ],
        terminals: [
          makeTerminal({ address: 't1', name: 'Pinned Paned', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't2', name: 'Unpinned Paned', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't3', name: 'Pane Only', spaceLabel: 'sp-1' }),
          makeTerminal({ address: 't4', name: 'Paneless Helper', parent: 't1' }),
        ],
      }),
      NOW,
    );

    const t1 = snap.bodies.find((b) => b.address === 't1');
    const t2 = snap.bodies.find((b) => b.address === 't2');
    const t3 = snap.bodies.find((b) => b.address === 't3');
    const t4 = snap.bodies.find((b) => b.address === 't4');

    expect(t1?.paneId).toBe('pane-1');
    expect(t1?.pinned).toBe(true);
    expect(t1?.focused).toBe(true);

    expect(t2?.paneId).toBe('pane-2');
    expect(t2?.pinned).toBe(false);
    expect(t2?.focused).toBe(false);

    expect(t3?.paneId).toBe('pane-3');
    expect(t3?.pinned).toBeNull();
    expect(t3?.focused).toBe(true);

    expect(t4?.paneId).toBeNull();
    expect(t4?.pinned).toBeNull();
    expect(t4?.focused).toBeNull();
  });

  test('prefers foreground.cwd over pane.cwd and launch cwd, and keeps launch argv separate from foreground.argv', () => {
    const trailingModel = parseRawTerminal({
      address: 't1',
      state: 'live',
      status: 'working',
      cwd: '/launch/root',
      argv: ['wrapper', '--model'],
      foreground: { argv: ['claude', '--verbose'], cwd: '/live/foreground' },
      labels: { 'herdr.space': 'sp-1' },
    });
    const launchWins = parseRawTerminal({
      address: 't2',
      state: 'live',
      status: 'working',
      cwd: '/launch/only',
      argv: ['agent', '--model', 'orion-launch'],
      foreground: { argv: ['agent', '--model', 'vega-fg'] },
      labels: { 'herdr.space': 'sp-1' },
    });
    const paneFallback = parseRawTerminal({
      address: 't3',
      state: 'live',
      status: 'working',
      cwd: '/launch/fallback',
      labels: { 'herdr.space': 'sp-1' },
    });

    expect(trailingModel).not.toBeNull();
    expect(launchWins).not.toBeNull();
    expect(paneFallback).not.toBeNull();

    const terminals = [trailingModel, launchWins, paneFallback].filter(
      (item): item is RawTerminal => item !== null,
    );
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Lab' })],
        panes: [
          makePane({ pane: 'p1', terminal: 't1', tab: 'tab-1', cwd: '/pane/ignored' }),
          makePane({ pane: 'p3', terminal: 't3', tab: 'tab-1', cwd: '/pane/preferred' }),
        ],
        terminals,
      }),
      NOW,
    );

    const b1 = snap.bodies.find((b) => b.address === 't1');
    const b2 = snap.bodies.find((b) => b.address === 't2');
    const b3 = snap.bodies.find((b) => b.address === 't3');

    // Trailing --model in launch argv must NOT swallow foreground.argv[0] ('claude').
    expect(b1?.modelName).toBeNull();
    expect(b1?.modelSource).toBeNull();
    expect(b1?.cwd).toBe('/live/foreground');

    // Launch argv model wins over foreground argv model and keeps modelSource 'launch-command'.
    expect(b2?.modelName).toBe('orion-launch');
    expect(b2?.modelSource).toBe('launch-command');
    expect(b2?.cwd).toBe('/launch/only');

    // Pane cwd is preferred over launch cwd when foreground.cwd is absent.
    expect(b3?.cwd).toBe('/pane/preferred');
  });

  test('sorts live events newest first and classifies blocked events as attention', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Harbor' })],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'Oldest Worker',
            status: 'working',
            spaceLabel: 'sp-1',
            statusMs: NOW - 30_000,
          }),
          makeTerminal({
            address: 't2',
            name: 'Newest Blocked',
            status: 'blocked',
            spaceLabel: 'sp-1',
            statusMs: NOW - 10_000,
          }),
          makeTerminal({
            address: 't3',
            name: 'Middle Done',
            status: 'done',
            spaceLabel: 'sp-1',
            statusMs: NOW - 20_000,
          }),
        ],
      }),
      NOW,
    );

    expect(snap.events.map((e) => e.bodyId)).toEqual(['planet:t2', 'planet:t3', 'planet:t1']);
    expect(snap.events.map((e) => e.atMs)).toEqual([NOW - 10_000, NOW - 20_000, NOW - 30_000]);
    expect(snap.events[0]?.kind).toBe('attention');
    expect(snap.events[1]?.kind).toBe('completion');
    expect(snap.events[2]?.kind).toBe('transition');
    expect(snap.events[0]?.title).not.toContain('(blocked)');
    expect(snap.events[1]?.title).not.toContain('(done)');
    expect(snap.events[2]?.title).not.toContain('(working)');
  });

  test('MF2: emits one live event per reporting agent with no 50 cap so oldest blocked agents are never dropped', () => {
    // 60 live agents; the two oldest (t001 and t002) are blocked
    const terminals: RawTerminal[] = Array.from({ length: 60 }, (_, i) =>
      makeTerminal({
        address: `t${String(i + 1).padStart(3, '0')}`,
        name: `Worker ${i + 1}`,
        status: i < 2 ? 'blocked' : 'working',
        spaceLabel: 'sp-1',
        statusMs: NOW - (60 - i) * 1_000,
      }),
    );

    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Harbor', active: true })],
        terminals,
      }),
      NOW,
    );
    const index = indexSnapshot(snap);
    const livePresentation = eventsModePresentation('live');

    expect(snap.bodies.length).toBe(60);
    expect(snap.events.length).toBe(60);
    expect(index.eventsDesc.length).toBe(60);
    expect(snap.attentionQueue.length).toBe(2);

    // Newest entry is t060; oldest two (blocked t002, t001) are preserved at the end
    expect(snap.events[0]?.bodyId).toBe('planet:t060');
    expect(snap.events[0]?.detail).toBeNull();
    expect(
      formatEventDisplay(
        snap.events[0] as (typeof snap.events)[number],
        index.bodyById.get('planet:t060') ?? null,
        index.systemById.get('sys:sp-1'),
      ).detail,
    ).toBe('This computer / Harbor / t060');
    expect(snap.events[58]?.bodyId).toBe('planet:t002');
    expect(snap.events[59]?.bodyId).toBe('planet:t001');

    // Attention ("Needs you") filter in Events matches attentionQueue count (2 === 2)
    const blockedEvents = index.eventsDesc.filter((ev) => {
      const status = ev.bodyId !== null ? (index.bodyById.get(ev.bodyId)?.status ?? null) : null;
      return matchesEventFilter(ev, status, 'blocked', livePresentation);
    });
    expect(blockedEvents).toHaveLength(2);
    expect(blockedEvents.map((e) => e.bodyId)).toEqual(['planet:t002', 'planet:t001']);
  });

  test('MF2: a live body with no timestamp still gets an Events entry with atMs null sorted last', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Harbor', active: true })],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'No Timestamp Agent',
            status: 'working',
            spaceLabel: 'sp-1',
            statusMs: null,
          }),
          makeTerminal({
            address: 't2',
            name: 'Timestamped Agent',
            status: 'working',
            spaceLabel: 'sp-1',
            statusMs: NOW - 30_000,
          }),
          makeTerminal({
            address: 't3',
            name: 'Blocked Without Time',
            status: 'blocked',
            spaceLabel: 'sp-1',
            statusMs: null,
          }),
        ],
      }),
      NOW,
    );
    const index = indexSnapshot(snap);

    expect(snap.bodies.length).toBe(3);
    expect(snap.events.length).toBe(3);
    // Timestamped event comes first; null timestamps are sorted last (alphabetical by address)
    expect(snap.events.map((e) => [e.bodyId, e.atMs])).toEqual([
      ['planet:t2', NOW - 30_000],
      ['planet:t1', null],
      ['planet:t3', null],
    ]);
    expect(index.eventsDesc.map((e) => e.bodyId)).toEqual(['planet:t2', 'planet:t1', 'planet:t3']);
    // recentEventsAsc places null timestamps before timed events so the footer prefers timed ones
    expect(recentEventsAsc(index.eventsDesc, 6).map((e) => e.bodyId)).toEqual([
      'planet:t1',
      'planet:t3',
      'planet:t2',
    ]);
  });

  test('direct space resolution prefixes remote agent.space and blocks local bodies from matching remote spaces', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'rig', layout: 'ready' },
        ],
        spaces: [
          makeSpace({ id: 'rig/ws-1', name: 'Rig Bench', machine: 'rig' }),
          makeSpace({ id: 'remote-only', name: 'Remote Only', machine: 'rig' }),
          makeSpace({ id: 'empty-local', name: 'Empty Dock', machine: null }),
        ],
        agents: [makeAgent({ address: 'rig/t7', space: 'rig/ws-1', status: 'working' })],
        terminals: [
          makeTerminal({ address: 'rig/t7', status: 'working', spaceLabel: 'ws-1' }),
          // Duplicate terminal entry for rig/t7 must be ignored (counted once)
          makeTerminal({ address: 'rig/t7', status: 'blocked', name: 'Duplicate' }),
          // Local body carrying a bare label that matches only a remote space must stay Unassigned
          makeTerminal({ address: 't1', status: 'idle', spaceLabel: 'remote-only' }),
        ],
      }),
      NOW,
    );

    expect(snap.bodies).toHaveLength(2);
    const remoteBody = snap.bodies.find((b) => b.address === 'rig/t7');
    const localBody = snap.bodies.find((b) => b.address === 't1');
    expect(remoteBody?.systemId).toBe('sys:rig/ws-1');
    expect(remoteBody?.status).toBe('working');
    expect(localBody?.systemId).toBe('unassigned:local:');

    const emptySys = snap.systems.find((s) => s.id === 'sys:empty-local');
    const unassignedLocal = snap.systems.find((s) => s.id === 'unassigned:local:');
    expect(emptySys).toBeDefined();
    expect(unassignedLocal).toBeDefined();
    if (emptySys && unassignedLocal) {
      expect(
        formatSystemActivityLine({
          attentionCount: emptySys.attentionCount,
          attentionLastKnown: isSystemAttentionLastKnown(emptySys),
          working: { live: emptySys.liveWorkingCount, lastKnown: emptySys.lastKnownWorkingCount },
          bodyCount: emptySys.planetIds.length + emptySys.moonCount,
          machineConnection: 'connected',
        }),
      ).toBe('no agents');
      expect(
        formatSystemActivityLine({
          attentionCount: unassignedLocal.attentionCount,
          attentionLastKnown: isSystemAttentionLastKnown(unassignedLocal),
          working: {
            live: unassignedLocal.liveWorkingCount,
            lastKnown: unassignedLocal.lastKnownWorkingCount,
          },
          bodyCount: unassignedLocal.planetIds.length + unassignedLocal.moonCount,
          machineConnection: 'connected',
        }),
      ).toBe('quiet');
    }
  });

  test('S5: body without its own space inherits space from a live statusless parent terminal (and multi-hop statusless chain), never from a finished terminal', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'rig', layout: 'ready' },
        ],
        spaces: [
          makeSpace({ id: 'sp-a', name: 'Alpha', machine: null }),
          makeSpace({ id: 'rig/sp-r', name: 'Rig Space', machine: 'rig' }),
        ],
        terminals: [
          // Live statusless shell in sp-a -> child agent t2 inherits sp-a as a planet
          makeTerminal({ address: 't1', state: 'live', status: null, spaceLabel: 'sp-a' }),
          makeTerminal({ address: 't2', state: 'live', status: 'working', parent: 't1' }),
          // Multi-hop: t4 (agent) -> t3 (statusless, no space) -> t1 (statusless in sp-a)
          makeTerminal({ address: 't3', state: 'live', status: null, parent: 't1' }),
          makeTerminal({ address: 't4', state: 'live', status: 'done', parent: 't3' }),
          // Remote bare parent: rig/t6 (agent) -> rig/t5 (statusless in rig/sp-r)
          makeTerminal({ address: 'rig/t5', state: 'live', status: null, spaceLabel: 'sp-r' }),
          makeTerminal({ address: 'rig/t6', state: 'live', status: 'working', parent: 't5' }),
          // Finished statusless parent must NOT lend its space
          makeTerminal({ address: 't-done', state: 'finished', status: null, spaceLabel: 'sp-a' }),
          makeTerminal({ address: 't7', state: 'live', status: 'working', parent: 't-done' }),
          // Cycle between two statusless terminals terminates cleanly -> Unassigned
          makeTerminal({ address: 't-cyc1', state: 'live', status: null, parent: 't-cyc2' }),
          makeTerminal({ address: 't-cyc2', state: 'live', status: null, parent: 't-cyc1' }),
          makeTerminal({ address: 't8', state: 'live', status: 'idle', parent: 't-cyc1' }),
        ],
      }),
      NOW,
    );

    const b2 = snap.bodies.find((b) => b.address === 't2');
    const b4 = snap.bodies.find((b) => b.address === 't4');
    const b6 = snap.bodies.find((b) => b.address === 'rig/t6');
    const b7 = snap.bodies.find((b) => b.address === 't7');
    const b8 = snap.bodies.find((b) => b.address === 't8');

    expect(b2?.role).toBe('planet');
    expect(b2?.parentId).toBeNull();
    expect(b2?.systemId).toBe('sys:sp-a');
    expect(b2?.systemName).toBe('Alpha');

    expect(b4?.role).toBe('planet');
    expect(b4?.systemId).toBe('sys:sp-a');

    expect(b6?.role).toBe('planet');
    expect(b6?.systemId).toBe('sys:rig/sp-r');

    expect(b7?.systemId).toBe('unassigned:local:');
    expect(b8?.systemId).toBe('unassigned:local:');
  });

  test('S6: remote blocked helper is counted once at its own machine while attention is attributed to its planet system and machine', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'vps', layout: 'ready' },
        ],
        spaces: [makeSpace({ id: 'sp-alpha', name: 'Alpha', machine: null, active: true })],
        terminals: [
          makeTerminal({
            address: 't14',
            name: 'Local Lead',
            status: 'working',
            spaceLabel: 'sp-alpha',
            statusMs: NOW - 5_000,
          }),
          // Blocked moon running on `vps` helping `t14` on local machine
          makeTerminal({
            address: 'vps/t8',
            name: 'Remote Worker',
            parent: 't14',
            status: 'blocked',
            blockedKind: 'permission',
            statusMessage: 'Allow remote command?',
            statusMs: NOW - 2_000,
          }),
          // Grandchild moon also on `vps` (working)
          makeTerminal({
            address: 'vps/t9',
            name: 'Remote Subhelper',
            parent: 'vps/t8',
            status: 'working',
            statusMs: NOW - 1_000,
          }),
        ],
      }),
      NOW,
    );

    const localMachine = snap.machines.find((m) => m.id === 'local:');
    const vpsMachine = snap.machines.find((m) => m.id === 'machine:vps');
    const alphaSys = snap.systems.find((s) => s.id === 'sys:sp-alpha');

    // Every agent counted once at the machine in its own address
    expect(localMachine?.totalAgents).toBe(1);
    expect(localMachine?.liveWorkingCount).toBe(1);
    expect(vpsMachine?.totalAgents).toBe(2);
    expect(vpsMachine?.liveWorkingCount).toBe(1);
    expect(vpsMachine?.systemIds).toEqual([]);

    // Attention attributed where the helper's planet lives (Alpha + machine:local), NOT vps
    expect(alphaSys?.attentionCount).toBe(1);
    expect(localMachine?.attentionCount).toBe(1);
    expect(vpsMachine?.attentionCount).toBe(0);

    // Global totals stay exact
    expect(snap.machines.reduce((sum, m) => sum + m.totalAgents, 0)).toBe(snap.bodies.length);
    expect(snap.machines.reduce((sum, m) => sum + m.attentionCount, 0)).toBe(
      snap.attentionQueue.length,
    );
    expect(snap.attentionQueue.map((item) => item.address)).toEqual(['vps/t8']);
  });

  test('S10 (L10): an agents() row cannot revive a finished or statusless terminal into a body', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Bridge', active: true })],
        terminals: [
          makeTerminal({
            address: 't-finished',
            state: 'finished',
            status: 'working',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't-statusless',
            state: 'live',
            status: null,
            spaceLabel: 'sp-1',
          }),
        ],
        agents: [
          makeAgent({ address: 't-finished', space: 'sp-1', status: 'working' }),
          makeAgent({ address: 't-statusless', space: 'sp-1', status: 'blocked' }),
          makeAgent({ address: 't-unseen-in-terminals', space: 'sp-1', status: 'working' }),
        ],
      }),
      NOW,
    );

    expect(snap.bodies.map((b) => b.address)).toEqual(['t-unseen-in-terminals']);
    expect(snap.attentionQueue).toEqual([]);
  });

  test('SF2 (Amendment 4): remote planet placed in a local system attributes attention to the placed system and its machine, and is listed on its own machine', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'vps', layout: 'ready' },
        ],
        spaces: [makeSpace({ id: 'sp-a', name: 'Alpha', machine: null, active: true })],
        terminals: [
          // Live statusless local shell in sp-a
          makeTerminal({
            address: 't1',
            state: 'live',
            status: null,
            spaceLabel: 'sp-a',
          }),
          // Remote blocked agent spawned from t1: becomes a planet placed in local sp-a
          makeTerminal({
            address: 'vps/t8',
            name: 'Remote Runner',
            parent: 't1',
            status: 'blocked',
            blockedKind: 'permission',
            statusMessage: 'Confirm deploy?',
            statusMs: NOW - 3_000,
          }),
        ],
      }),
      NOW,
    );
    const index = indexSnapshot(snap);

    const localMachine = snap.machines.find((m) => m.id === 'local:');
    const vpsMachine = snap.machines.find((m) => m.id === 'machine:vps');
    const alphaSys = snap.systems.find((s) => s.id === 'sys:sp-a');
    const remotePlanet = snap.bodies.find((b) => b.address === 'vps/t8');

    expect(remotePlanet?.role).toBe('planet');
    expect(remotePlanet?.machineId).toBe('machine:vps');
    expect(remotePlanet?.systemId).toBe('sys:sp-a');
    expect(remotePlanet?.systemName).toBe('Alpha');

    // Counted once at its own machine (vps); attention attributed to Alpha and machine:local
    expect(vpsMachine?.totalAgents).toBe(1);
    expect(vpsMachine?.attentionCount).toBe(0);
    expect(vpsMachine?.systemIds).toEqual([]);

    expect(alphaSys?.planetIds).toEqual(['planet:vps/t8']);
    expect(alphaSys?.attentionCount).toBe(1);
    expect(localMachine?.totalAgents).toBe(0);
    expect(localMachine?.attentionCount).toBe(1);

    // Global sums match
    expect(snap.machines.reduce((sum, m) => sum + m.totalAgents, 0)).toBe(snap.bodies.length);
    expect(snap.machines.reduce((sum, m) => sum + m.attentionCount, 0)).toBe(
      snap.attentionQueue.length,
    );
    expect(snap.systems.reduce((sum, s) => sum + s.attentionCount, 0)).toBe(
      snap.attentionQueue.length,
    );

    // Listed on its own machine (vps) with a direct jump target to open it
    const vpsHosted = index.remoteHelpersByMachine.get('machine:vps') ?? [];
    expect(vpsHosted.map((e) => [e.helper.id, e.planet.id, e.system?.id ?? null])).toEqual([
      ['planet:vps/t8', 'planet:vps/t8', 'sys:sp-a'],
    ]);
    expect(index.remoteHelpersByMachine.get('local:')).toBeUndefined();
  });

  test('SF3 (Amendment 4): helper with its own space belongs to its root planet system for all counts and preserves ownSpaceName for inspector', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [
          makeSpace({ id: 'sp-a', name: 'Alpha', machine: null, active: true }),
          makeSpace({ id: 'sp-b', name: 'Beta', machine: null, active: false }),
        ],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'Lead Agent',
            status: 'working',
            spaceLabel: 'sp-a',
            statusMs: NOW - 10_000,
          }),
          makeTerminal({
            address: 't2',
            name: 'Blocked Helper',
            parent: 't1',
            status: 'blocked',
            blockedKind: 'question',
            statusMessage: 'Which endpoint?',
            spaceLabel: 'sp-b',
            statusMs: NOW - 4_000,
          }),
          makeTerminal({
            address: 't3',
            name: 'Working Subhelper',
            parent: 't2',
            status: 'working',
            spaceLabel: 'sp-b',
            statusMs: NOW - 2_000,
          }),
        ],
      }),
      NOW,
    );

    const alphaSys = snap.systems.find((s) => s.id === 'sys:sp-a');
    const betaSys = snap.systems.find((s) => s.id === 'sys:sp-b');
    const b1 = snap.bodies.find((b) => b.address === 't1');
    const b2 = snap.bodies.find((b) => b.address === 't2');
    const b3 = snap.bodies.find((b) => b.address === 't3');

    // Helpers belong to their root planet's system (Alpha) while retaining ownSpaceName (Beta)
    expect(b1?.systemId).toBe('sys:sp-a');
    expect(b1?.ownSpaceName).toBeNull();
    expect(b2?.role).toBe('moon');
    expect(b2?.systemId).toBe('sys:sp-a');
    expect(b2?.systemName).toBe('Alpha');
    expect(b2?.ownSpaceName).toBe('Beta');
    expect(b3?.role).toBe('moon');
    expect(b3?.systemId).toBe('sys:sp-a');
    expect(b3?.systemName).toBe('Alpha');
    expect(b3?.ownSpaceName).toBe('Beta');

    // Alpha counts both helpers (moons, working, attention); Beta has zero agents and zero moons
    expect(alphaSys?.planetIds).toEqual(['planet:t1']);
    expect(alphaSys?.moonCount).toBe(2);
    expect(alphaSys?.liveWorkingCount).toBe(2);
    expect(alphaSys?.attentionCount).toBe(1);

    expect(betaSys?.planetIds).toEqual([]);
    expect(betaSys?.moonCount).toBe(0);
    expect(betaSys?.liveWorkingCount).toBe(0);
    expect(betaSys?.attentionCount).toBe(0);
  });

  test('L17 & L22: non-blocked bodies clear blockedKind to null and remote bare space labels match only the remote machine space', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'vps', layout: 'ready' },
        ],
        spaces: [
          makeSpace({ id: '1', name: 'Local One', machine: null, active: true }),
          makeSpace({ id: 'vps/1', name: 'Remote One', machine: 'vps', active: false }),
        ],
        terminals: [
          // L17: working terminal still carrying stale blockedKind must expose blockedKind: null
          makeTerminal({
            address: 't1',
            name: 'Recovered Agent',
            status: 'working',
            blockedKind: 'permission',
            spaceLabel: '1',
            statusMs: NOW - 5_000,
          }),
          // L22: remote terminal with bare space label '1' must resolve to vps/1, NOT local 1
          makeTerminal({
            address: 'vps/t2',
            name: 'Remote Agent',
            status: 'working',
            spaceLabel: '1',
            statusMs: NOW - 4_000,
          }),
        ],
      }),
      NOW,
    );

    const localBody = snap.bodies.find((b) => b.address === 't1');
    const remoteBody = snap.bodies.find((b) => b.address === 'vps/t2');
    expect(localBody?.status).toBe('working');
    expect(localBody?.blockedKind).toBeNull();
    expect(localBody?.systemId).toBe('sys:1');

    expect(remoteBody?.systemId).toBe('sys:vps/1');
    expect(remoteBody?.systemName).toBe('Remote One');
  });

  test('D1b & H2: observed space forms resolve remote bare labels via M/<ref>, never cross machines, and never match malformed bare-id remote spaces', () => {
    // 1. Observed forms: remote space id `m/s3`, remote agent space `m/s3`, remote terminal label `s3`, local bare `s3`
    const withRemoteSpace = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'vps', layout: 'ready' },
          { name: 'other', layout: 'ready' },
        ],
        spaces: [
          makeSpace({ id: 's3', name: 'Local Three', machine: null, active: true }),
          makeSpace({ id: 'vps/s3', name: 'Remote Three', machine: 'vps', active: false }),
          makeSpace({ id: 'other/s3', name: 'Other Three', machine: 'other', active: false }),
        ],
        agents: [
          makeAgent({ address: 'vps/t2', space: 'vps/s3' }),
          makeAgent({ address: 'vps/t3', space: 'vps/s3' }),
        ],
        terminals: [
          makeTerminal({
            address: 'vps/t2',
            name: 'Remote Term',
            status: 'working',
            spaceLabel: null,
          }),
          // vps/t3 intentionally omitted from terminals to exercise createDraftFromAgentFallback too
          makeTerminal({
            address: 'vps/t4',
            name: 'Remote Bare Label',
            status: 'working',
            spaceLabel: 's3',
          }),
          makeTerminal({
            address: 't1',
            name: 'Local Bare Label',
            status: 'working',
            spaceLabel: 's3',
          }),
        ],
      }),
      NOW,
    );
    const vpsTermWithSpace = withRemoteSpace.bodies.find((b) => b.address === 'vps/t2');
    const vpsFallbackWithSpace = withRemoteSpace.bodies.find((b) => b.address === 'vps/t3');
    const vpsByBareLabel = withRemoteSpace.bodies.find((b) => b.address === 'vps/t4');
    const localByBareLabel = withRemoteSpace.bodies.find((b) => b.address === 't1');
    expect(vpsTermWithSpace?.systemId).toBe('sys:vps/s3');
    expect(vpsTermWithSpace?.systemName).toBe('Remote Three');
    expect(vpsFallbackWithSpace?.systemId).toBe('sys:vps/s3');
    expect(vpsFallbackWithSpace?.systemName).toBe('Remote Three');
    expect(vpsByBareLabel?.systemId).toBe('sys:vps/s3');
    expect(vpsByBareLabel?.systemName).toBe('Remote Three');
    expect(localByBareLabel?.systemId).toBe('sys:s3');
    expect(localByBareLabel?.systemName).toBe('Local Three');

    // 2. Collision case without `vps/s3`: local `s3`, `other/s3`, and malformed bare `remote-bare` exist;
    // remote `vps` bare labels never resolve to local `s3`, `other/s3`, or malformed `remote-bare`
    const localOnly = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'vps', layout: 'ready' },
          { name: 'other', layout: 'ready' },
        ],
        spaces: [
          makeSpace({ id: 's3', name: 'Local Three', machine: null, active: true }),
          makeSpace({ id: 'other/s3', name: 'Other Three', machine: 'other', active: false }),
          makeSpace({ id: 'remote-bare', name: 'Remote Bare', machine: 'vps', active: false }),
        ],
        terminals: [
          makeTerminal({
            address: 'vps/t4',
            name: 'Remote Bare Collision',
            status: 'working',
            spaceLabel: 's3',
          }),
          makeTerminal({
            address: 'vps/t6',
            name: 'Remote Malformed Bare Space',
            status: 'working',
            spaceLabel: 'remote-bare',
          }),
          // Local terminal with bare spaceLabel matching a malformed remote space must NOT cross to vps
          makeTerminal({
            address: 't5',
            name: 'Local Bare Label',
            status: 'working',
            spaceLabel: 'remote-bare',
          }),
        ],
      }),
      NOW,
    );

    const vpsByLabel = localOnly.bodies.find((b) => b.address === 'vps/t4');
    const vpsMalformedBare = localOnly.bodies.find((b) => b.address === 'vps/t6');
    const localCross = localOnly.bodies.find((b) => b.address === 't5');
    expect(vpsByLabel?.systemId).toBe('unassigned:machine:vps');
    expect(vpsByLabel?.systemName).toBe('Unassigned');
    expect(vpsMalformedBare?.systemId).toBe('unassigned:machine:vps');
    expect(vpsMalformedBare?.systemName).toBe('Unassigned');
    expect(localCross?.systemId).toBe('unassigned:local:');
    expect(localCross?.systemName).toBe('Unassigned');

    const localSys = localOnly.systems.find((s) => s.id === 'sys:s3');
    const vpsUnassigned = localOnly.systems.find((s) => s.id === 'unassigned:machine:vps');
    expect(localSys?.planetIds).toEqual([]);
    expect(vpsUnassigned?.planetIds).toEqual(['planet:vps/t4', 'planet:vps/t6']);
  });

  test('H2: duplicate space.id rows resolve first-row-wins across spaceById, systemMachineIdBySystemId, and systems', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: 'alpha', layout: 'ready' },
          { name: 'beta', layout: 'ready' },
        ],
        spaces: [
          makeSpace({
            id: 'alpha/s1',
            name: 'First Space',
            folder: '/work/first',
            machine: 'alpha',
          }),
          makeSpace({
            id: 'alpha/s1',
            name: 'Second Space',
            folder: '/work/second',
            machine: 'beta',
          }),
        ],
        agents: [makeAgent({ address: 'alpha/t1', space: 'alpha/s1', status: 'blocked' })],
        terminals: [makeTerminal({ address: 'alpha/t1', status: 'blocked', spaceLabel: 's1' })],
      }),
      NOW,
    );

    const body = snap.bodies.find((b) => b.address === 'alpha/t1');
    expect(body?.systemId).toBe('sys:alpha/s1');
    expect(body?.systemName).toBe('First Space');
    expect(body?.placedMachineId).toBe('machine:alpha');

    const dupSystems = snap.systems.filter((s) => s.id === 'sys:alpha/s1');
    expect(dupSystems).toHaveLength(1);
    expect(dupSystems[0]?.machineId).toBe('machine:alpha');
    expect(dupSystems[0]?.name).toBe('First Space');
    expect(dupSystems[0]?.folder).toBe('/work/first');
    expect(dupSystems[0]?.attentionCount).toBe(1);

    const alphaMach = snap.machines.find((m) => m.id === 'machine:alpha');
    const betaMach = snap.machines.find((m) => m.id === 'machine:beta');
    expect(alphaMach?.systemIds).toEqual(['sys:alpha/s1']);
    expect(alphaMach?.attentionCount).toBe(1);
    expect(betaMach?.systemIds).toEqual([]);
    expect(betaMach?.attentionCount).toBe(0);

    const idx = indexSnapshot(snap);
    expect(idx.systemById.get('sys:alpha/s1')?.machineId).toBe('machine:alpha');
    expect(idx.systemById.get('sys:alpha/s1')?.name).toBe('First Space');
  });

  test('Review 8 step 2 (S1 + gaps 2, 3, 8): Events detail separates cross-machine host, Unassigned parent attributes attention without creating helper Unassigned, and same-space helper keeps ownSpaceName null', () => {
    // S1 + gap 8: planet alpha/t1 in alpha/s1 (S); cross-machine helper beta/t2; same-space helper alpha/t3
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: 'alpha', layout: 'ready' },
          { name: 'beta', layout: 'ready' },
        ],
        spaces: [makeSpace({ id: 'alpha/s1', name: 'S', machine: 'alpha', active: true })],
        terminals: [
          makeTerminal({
            address: 'alpha/t1',
            name: 'Lead',
            status: 'working',
            spaceLabel: 's1',
            statusMs: NOW - 10_000,
          }),
          makeTerminal({
            address: 'beta/t2',
            name: 'Remote Helper',
            parent: 'alpha/t1',
            status: 'blocked',
            blockedKind: 'question',
            statusMessage: 'Need answer',
            statusMs: NOW - 4_000,
          }),
          // Gap 8: helper whose own direct space IS the same space as its planet -> ownSpaceName stays null
          makeTerminal({
            address: 'alpha/t3',
            name: 'Same Space Helper',
            parent: 'alpha/t1',
            status: 'working',
            spaceLabel: 's1',
            statusMs: NOW - 2_000,
          }),
        ],
      }),
      NOW,
    );

    const idxLoc = indexSnapshot(snap);
    const betaEv = snap.events.find((e) => e.bodyId === 'planet:beta/t2');
    expect(betaEv?.detail).toBeNull();
    const betaDetail = betaEv
      ? formatEventDisplay(
          betaEv,
          idxLoc.bodyById.get('planet:beta/t2') ?? null,
          idxLoc.systemById.get(betaEv.systemId ?? ''),
        ).detail
      : '';
    expect(betaDetail).toBe('alpha / S · host: beta · beta/t2');
    expect(betaDetail).not.toContain('beta / S');

    const alphaEv = snap.events.find((e) => e.bodyId === 'planet:alpha/t1');
    expect(alphaEv?.detail).toBeNull();
    const alphaDetail = alphaEv
      ? formatEventDisplay(
          alphaEv,
          idxLoc.bodyById.get('planet:alpha/t1') ?? null,
          idxLoc.systemById.get(alphaEv.systemId ?? ''),
        ).detail
      : '';
    expect(alphaDetail).toBe('alpha / S / alpha/t1');

    const sameSpaceHelper = snap.bodies.find((b) => b.address === 'alpha/t3');
    expect(sameSpaceHelper?.systemId).toBe('sys:alpha/s1');
    expect(sameSpaceHelper?.ownSpaceName).toBeNull();

    // Gaps 2 & 3: blocked helper on beta under an UNASSIGNED planet on alpha attributes attention
    // to alpha (not beta) and does NOT create an empty Unassigned system on beta
    const unassignedSnap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: 'alpha', layout: 'ready' },
          { name: 'beta', layout: 'ready' },
        ],
        spaces: [],
        terminals: [
          makeTerminal({
            address: 'alpha/t1',
            name: 'Unassigned Planet',
            status: 'working',
            statusMs: NOW - 8_000,
          }),
          makeTerminal({
            address: 'beta/t2',
            name: 'Blocked Helper',
            parent: 'alpha/t1',
            status: 'blocked',
            blockedKind: 'permission',
            statusMessage: 'Approve?',
            statusMs: NOW - 3_000,
          }),
        ],
      }),
      NOW,
    );

    const alphaMach = unassignedSnap.machines.find((m) => m.id === 'machine:alpha');
    const betaMach = unassignedSnap.machines.find((m) => m.id === 'machine:beta');
    expect(alphaMach?.attentionCount).toBe(1);
    expect(betaMach?.attentionCount).toBe(0);
    expect(betaMach?.totalAgents).toBe(1);
    expect(betaMach?.systemIds).toEqual([]);
    expect(unassignedSnap.systems.map((s) => s.id)).toEqual(['unassigned:machine:alpha']);
  });

  test('Review 8 step 7 (gap 7): live Events emits every reporting agent past 200 (250 agents, two oldest blocked)', () => {
    const terminals: RawTerminal[] = Array.from({ length: 250 }, (_, idx) =>
      makeTerminal({
        address: `t${idx}`,
        name: `Agent ${idx}`,
        status: idx < 2 ? 'blocked' : 'working',
        blockedKind: idx < 2 ? 'question' : null,
        statusMessage: idx < 2 ? `Oldest blocked ${idx}` : `Working ${idx}`,
        spaceLabel: 'sp-a',
        statusMs: NOW - (250 - idx) * 1_000,
      }),
    );

    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-a', name: 'Alpha', machine: null, active: true })],
        terminals,
      }),
      NOW,
    );

    expect(snap.bodies).toHaveLength(250);
    expect(snap.events).toHaveLength(250);
    expect(snap.events.some((e) => e.bodyId === 'planet:t0')).toBe(true);
    expect(snap.events.some((e) => e.bodyId === 'planet:t1')).toBe(true);
    expect(snap.events[snap.events.length - 1]?.bodyId).toBe('planet:t0');
  });

  test('Review 9 step 2b: system Working pill and recentActivity reflect live vs last-known working and unavailable requests consistently', () => {
    // 1. Unavailable beta/s9 with 2 bodies hosted on beta, both working -> '2 working · Last known' on pill AND activity line; rail total = 0
    const unavailableSnap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: 'beta', layout: 'unavailable' }],
        spaces: [makeSpace({ id: 'beta/s9', name: 'S9', machine: 'beta', active: true })],
        terminals: [
          makeTerminal({
            address: 'beta/t1',
            name: 'Unavailable Lead',
            status: 'working',
            spaceLabel: 's9',
            statusMs: NOW - 5_000,
          }),
          makeTerminal({
            address: 'beta/t2',
            name: 'Unavailable Peer',
            status: 'working',
            spaceLabel: 's9',
            statusMs: NOW - 3_000,
          }),
        ],
      }),
      NOW,
    );
    const unavailableS9 = unavailableSnap.systems.find((s) => s.id === 'sys:beta/s9');
    expect(unavailableS9?.liveWorkingCount).toBe(0);
    expect(unavailableS9?.lastKnownWorkingCount).toBe(2);
    expect(
      formatSystemWorkingPill({
        live: unavailableS9?.liveWorkingCount ?? 0,
        lastKnown: unavailableS9?.lastKnownWorkingCount ?? 0,
      }).text,
    ).toBe('2 working · Last known');
    expect(
      unavailableS9
        ? formatSystemActivityLine({
            attentionCount: unavailableS9.attentionCount,
            attentionLastKnown: isSystemAttentionLastKnown(unavailableS9),
            working: {
              live: unavailableS9.liveWorkingCount,
              lastKnown: unavailableS9.lastKnownWorkingCount,
            },
            bodyCount: unavailableS9.planetIds.length + unavailableS9.moonCount,
            machineConnection: 'unavailable',
          })
        : null,
    ).toBe('2 working · Last known');
    expect(unavailableSnap.machines.reduce((sum, m) => sum + m.liveWorkingCount, 0)).toBe(0);
    expect(
      unavailableSnap.machines.find((m) => m.id === 'machine:beta')?.lastKnownWorkingCount,
    ).toBe(2);

    // 2. Mixed: connected beta/s9 with 1 live working planet + 1 unavailable-hosted working helper -> '1 working' on pill AND activity line
    const mixedSnap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: 'beta', layout: 'ready' },
          { name: 'alpha', layout: 'unavailable' },
        ],
        spaces: [makeSpace({ id: 'beta/s9', name: 'S9', machine: 'beta', active: true })],
        terminals: [
          makeTerminal({
            address: 'beta/t1',
            name: 'Live Lead',
            status: 'working',
            spaceLabel: 's9',
            statusMs: NOW - 5_000,
          }),
          makeTerminal({
            address: 'alpha/t2',
            name: 'Unavailable Helper',
            parent: 'beta/t1',
            status: 'working',
            statusMs: NOW - 2_000,
          }),
        ],
      }),
      NOW,
    );
    const mixedS9 = mixedSnap.systems.find((s) => s.id === 'sys:beta/s9');
    expect(mixedS9?.liveWorkingCount).toBe(1);
    expect(mixedS9?.lastKnownWorkingCount).toBe(1);
    expect(
      formatSystemWorkingPill({
        live: mixedS9?.liveWorkingCount ?? 0,
        lastKnown: mixedS9?.lastKnownWorkingCount ?? 0,
      }).text,
    ).toBe('1 working');
    expect(
      mixedS9
        ? formatSystemActivityLine({
            attentionCount: mixedS9.attentionCount,
            attentionLastKnown: isSystemAttentionLastKnown(mixedS9),
            working: { live: mixedS9.liveWorkingCount, lastKnown: mixedS9.lastKnownWorkingCount },
            bodyCount: mixedS9.planetIds.length + mixedS9.moonCount,
            machineConnection: 'connected',
          })
        : null,
    ).toBe('1 working');
    expect(mixedSnap.machines.reduce((sum, m) => sum + m.liveWorkingCount, 0)).toBe(1);
    expect(mixedSnap.machines.find((m) => m.id === 'machine:alpha')?.liveWorkingCount).toBe(0);
    expect(mixedSnap.machines.find((m) => m.id === 'machine:alpha')?.lastKnownWorkingCount).toBe(1);

    // 3. System whose only request is unavailable-hosted -> '1 needing input · Last known'
    const unavailableReqSnap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: 'beta', layout: 'ready' },
          { name: 'alpha', layout: 'unavailable' },
        ],
        spaces: [makeSpace({ id: 'beta/s9', name: 'S9', machine: 'beta', active: true })],
        terminals: [
          makeTerminal({
            address: 'beta/t1',
            name: 'Live Lead',
            status: 'working',
            spaceLabel: 's9',
            statusMs: NOW - 5_000,
          }),
          makeTerminal({
            address: 'alpha/t2',
            name: 'Unavailable Blocked Helper',
            parent: 'beta/t1',
            status: 'blocked',
            blockedKind: 'question',
            statusMessage: 'Confirm?',
            statusMs: NOW - 2_000,
          }),
        ],
      }),
      NOW,
    );
    const reqS9 = unavailableReqSnap.systems.find((s) => s.id === 'sys:beta/s9');
    expect(reqS9?.attentionCount).toBe(1);
    expect(reqS9?.unavailableAttentionCount).toBe(1);
    expect(
      reqS9
        ? formatSystemActivityLine({
            attentionCount: reqS9.attentionCount,
            attentionLastKnown: isSystemAttentionLastKnown(reqS9),
            working: { live: reqS9.liveWorkingCount, lastKnown: reqS9.lastKnownWorkingCount },
            bodyCount: reqS9.planetIds.length + reqS9.moonCount,
            machineConnection: 'connected',
          })
        : null,
    ).toBe('1 needing input · Last known');

    // 4. All-idle unavailable system -> pill '0 working', activity line 'quiet'
    const idleUnavailableSnap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: 'beta', layout: 'unavailable' }],
        spaces: [makeSpace({ id: 'beta/s9', name: 'S9', machine: 'beta', active: true })],
        terminals: [
          makeTerminal({
            address: 'beta/t1',
            name: 'Idle Agent',
            status: 'idle',
            spaceLabel: 's9',
            statusMs: NOW - 5_000,
          }),
        ],
      }),
      NOW,
    );
    const idleS9 = idleUnavailableSnap.systems.find((s) => s.id === 'sys:beta/s9');
    expect(
      formatSystemWorkingPill({
        live: idleS9?.liveWorkingCount ?? 0,
        lastKnown: idleS9?.lastKnownWorkingCount ?? 0,
      }).text,
    ).toBe('0 working');
    expect(
      idleS9
        ? formatSystemActivityLine({
            attentionCount: idleS9.attentionCount,
            attentionLastKnown: isSystemAttentionLastKnown(idleS9),
            working: { live: idleS9.liveWorkingCount, lastKnown: idleS9.lastKnownWorkingCount },
            bodyCount: idleS9.planetIds.length + idleS9.moonCount,
            machineConnection: 'unavailable',
          })
        : null,
    ).toBe('quiet');
  });

  test('E1 (F1): a remote machine named "local" stays distinct from this computer, tricky machine names and colliding space ids never collide, and stale old ids drop cleanly', () => {
    // 1. Review 10 F1 probe: null row ready + remote row named 'local' unavailable,
    // 1 local working agent + 2 agents on remote machine named 'local' (1 working, 1 blocked)
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'local', layout: 'unavailable' },
        ],
        spaces: [
          makeSpace({ id: 'sp-home', name: 'Home', machine: null, active: true }),
          makeSpace({ id: 'local/sp-remote', name: 'Remote Local', machine: 'local' }),
        ],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'Local Worker',
            status: 'working',
            spaceLabel: 'sp-home',
            statusMs: NOW - 3_000,
          }),
          makeTerminal({
            address: 'local/t2',
            name: 'Named Local Worker',
            status: 'working',
            spaceLabel: 'sp-remote',
            statusMs: NOW - 4_000,
          }),
          makeTerminal({
            address: 'local/t3',
            name: 'Named Local Blocked',
            status: 'blocked',
            blockedKind: 'question',
            statusMessage: 'Proceed?',
            spaceLabel: 'sp-remote',
            statusMs: NOW - 5_000,
          }),
        ],
      }),
      NOW,
    );

    const idx = indexSnapshot(snap);
    expect(snap.machines).toHaveLength(2);
    expect(idx.machineById.size).toBe(2);

    const thisComputer = snap.machines.find((m) => isLocalMachineId(m.id));
    const namedLocal = snap.machines.find((m) => m.id === machineIdOf('local'));
    expect(thisComputer).toBeDefined();
    expect(namedLocal).toBeDefined();
    expect(thisComputer?.id).toBe('local:');
    expect(namedLocal?.id).toBe('machine:local');
    expect(thisComputer?.id).not.toBe(namedLocal?.id);

    expect(thisComputer?.connection).toBe('connected');
    expect(thisComputer?.totalAgents).toBe(1);
    expect(thisComputer?.liveWorkingCount).toBe(1);
    expect(thisComputer?.lastKnownWorkingCount).toBe(0);
    expect(thisComputer?.attentionCount).toBe(0);
    expect(thisComputer?.systemIds).toEqual(['sys:sp-home']);

    expect(namedLocal?.connection).toBe('unavailable');
    expect(namedLocal?.totalAgents).toBe(2);
    expect(namedLocal?.liveWorkingCount).toBe(0);
    expect(namedLocal?.lastKnownWorkingCount).toBe(1);
    expect(namedLocal?.attentionCount).toBe(1);
    expect(namedLocal?.systemIds).toEqual(['sys:local/sp-remote']);

    // Local system stays live ('1 working'), remote 'local' system carries unavailable counts ('1 needing input · Last known')
    const homeSys = snap.systems.find((s) => s.id === 'sys:sp-home');
    const remoteLocalSys = snap.systems.find((s) => s.id === 'sys:local/sp-remote');
    expect(homeSys?.liveWorkingCount).toBe(1);
    expect(homeSys?.lastKnownWorkingCount).toBe(0);
    expect(remoteLocalSys?.liveWorkingCount).toBe(0);
    expect(remoteLocalSys?.lastKnownWorkingCount).toBe(1);
    expect(remoteLocalSys?.attentionCount).toBe(1);
    expect(remoteLocalSys?.unavailableAttentionCount).toBe(1);

    // 2. Tricky machine names ('local/x', '', 'rack:01') and a space id named 'unassigned:local:'
    // alongside an unassigned local body never collide with each other or with this computer
    const trickySnap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'local/x', layout: 'ready' },
          { name: '', layout: 'loading' },
          { name: 'rack:01', layout: 'unavailable' },
        ],
        spaces: [
          makeSpace({ id: 'unassigned:local:', name: 'Tricky Space', machine: null, active: true }),
        ],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'In Tricky Space',
            status: 'working',
            spaceLabel: 'unassigned:local:',
          }),
          makeTerminal({
            address: 't2',
            name: 'Actually Unassigned',
            status: 'working',
            spaceLabel: null,
          }),
          makeTerminal({
            address: 'rack:01/t3',
            name: 'Colon Machine',
            status: 'working',
            spaceLabel: null,
          }),
        ],
      }),
      NOW,
    );
    const trickyIdx = indexSnapshot(trickySnap);
    expect(trickySnap.machines.map((m) => m.id)).toEqual([
      'local:',
      'machine:local/x',
      'machine:',
      'machine:rack:01',
    ]);
    expect(trickyIdx.machineById.size).toBe(4);
    expect(trickySnap.systems.map((s) => s.id)).toEqual([
      'sys:unassigned:local:',
      'unassigned:local:',
      'unassigned:machine:rack:01',
    ]);
    expect(trickyIdx.systemById.size).toBe(3);
    expect(trickySnap.bodies.find((b) => b.address === 't1')?.systemId).toBe(
      'sys:unassigned:local:',
    );
    expect(trickySnap.bodies.find((b) => b.address === 't2')?.systemId).toBe('unassigned:local:');
    expect(trickySnap.bodies.find((b) => b.address === 'rack:01/t3')?.systemId).toBe(
      'unassigned:machine:rack:01',
    );

    // 3. A stale selection holding the pre-E1 'machine:local' id drops cleanly when only this computer exists
    const localOnlySnap = buildLiveSnapshot(
      makeInput({ machines: [{ name: null, layout: 'ready' }] }),
      NOW,
    );
    expect(
      resolveSelection(
        { kind: 'machine', machineId: 'machine:local' },
        localOnlySnap,
        indexSnapshot(localOnlySnap),
      ),
    ).toEqual({ kind: 'gone', what: 'Machine' });
  });

  test('E2 (F3): an agent listed by agents() is never dropped for an unrecognized or missing terminal state; without an agents() row, unrecognized/missing states stay dropped while trimmed " live" stays live', () => {
    const rawStates: ReadonlyArray<{ label: string; state: unknown; trimmedIsLive: boolean }> = [
      { label: 'starting', state: 'starting', trimmedIsLive: false },
      { label: 'running', state: 'running', trimmedIsLive: false },
      { label: 'Live', state: 'Live', trimmedIsLive: false },
      { label: ' live', state: ' live', trimmedIsLive: true },
      { label: 'missing', state: undefined, trimmedIsLive: false },
    ];

    for (const c of rawStates) {
      const parsedTerm = parseRawTerminal({
        address: 't1',
        ...(c.state !== undefined ? { state: c.state } : {}),
        name: 'Blocked Agent',
        status: 'blocked',
        report: {
          app: 'claude',
          state: 'blocked',
          kind: 'permission',
          msg: 'Allow running migrations?',
        },
        labels: { 'herdr.space': 'sp-1' },
      });
      expect(parsedTerm, `parsed terminal for ${c.label}`).not.toBeNull();
      if (parsedTerm === null) continue;
      expect(parsedTerm.state).toBe(c.trimmedIsLive ? 'live' : 'unknown');

      // 1. With an agents() row: ALWAYS 1 body, 1 attention item with request preserved, counted once
      const withAgent = buildLiveSnapshot(
        makeInput({
          machines: [{ name: null, layout: 'ready' }],
          spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
          terminals: [parsedTerm],
          agents: [
            makeAgent({
              address: 't1',
              space: 'sp-1',
              status: 'blocked',
              sinceMs: NOW - 10_000,
              app: 'claude',
            }),
          ],
        }),
        NOW,
      );
      expect(withAgent.bodies, `bodies with agent for ${c.label}`).toHaveLength(1);
      expect(withAgent.bodies[0]?.address).toBe('t1');
      expect(withAgent.bodies[0]?.status).toBe('blocked');
      expect(withAgent.bodies[0]?.blockedRequest).toBe('Allow running migrations?');
      expect(withAgent.bodies[0]?.blockedKind).toBe('permission');
      expect(withAgent.attentionQueue, `attention with agent for ${c.label}`).toHaveLength(1);
      expect(withAgent.attentionQueue[0]?.requestSummary).toBe('Allow running migrations?');
      expect(withAgent.machines.find((m) => isLocalMachineId(m.id))?.totalAgents).toBe(1);
      expect(withAgent.machines.find((m) => isLocalMachineId(m.id))?.attentionCount).toBe(1);

      // 2. Without an agents() row: trimmed ' live' is live (1 body); the four unknown states stay dropped (0 bodies)
      const withoutAgent = buildLiveSnapshot(
        makeInput({
          machines: [{ name: null, layout: 'ready' }],
          spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
          terminals: [parsedTerm],
          agents: [],
        }),
        NOW,
      );
      if (c.trimmedIsLive) {
        expect(withoutAgent.bodies, `bodies without agent for ${c.label}`).toHaveLength(1);
        expect(withoutAgent.attentionQueue, `attention without agent for ${c.label}`).toHaveLength(
          1,
        );
      } else {
        expect(withoutAgent.bodies, `bodies without agent for ${c.label}`).toHaveLength(0);
        expect(withoutAgent.attentionQueue, `attention without agent for ${c.label}`).toHaveLength(
          0,
        );
        expect(withoutAgent.machines.find((m) => isLocalMachineId(m.id))?.totalAgents).toBe(0);
      }
    }

    // 3. Unknown terminal state with status: null still falls back to agents() row so the agent is not dropped,
    // while finished terminal (even with whitespace ' finished ') still blocks the agents() fallback.
    const unknownStatusless = parseRawTerminal({ address: 't-u', state: 'starting' });
    const trimmedFinished = parseRawTerminal({
      address: 't-f',
      state: ' finished ',
      status: 'blocked',
      report: { state: 'blocked', msg: 'Old request' },
    });
    expect(unknownStatusless).not.toBeNull();
    expect(trimmedFinished).not.toBeNull();
    if (unknownStatusless && trimmedFinished) {
      const snap = buildLiveSnapshot(
        makeInput({
          machines: [{ name: null, layout: 'ready' }],
          spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
          terminals: [unknownStatusless, trimmedFinished],
          agents: [
            makeAgent({ address: 't-u', space: 'sp-1', status: 'blocked', sinceMs: NOW - 5_000 }),
            makeAgent({ address: 't-f', space: 'sp-1', status: 'blocked', sinceMs: NOW - 5_000 }),
          ],
        }),
        NOW,
      );
      expect(snap.bodies.map((b) => b.address)).toEqual(['t-u']);
      expect(snap.attentionQueue.map((a) => a.address)).toEqual(['t-u']);
    }
  });

  test('E3 T3.5 & T4: pins process cwd precedence, first-wins duplicate rows, space-only machines, local-first machine order, Unassigned active=false, live event systemId, and deterministic address tie-breaks', () => {
    // 1. T3.5: Process row cwd precedence: foregroundCwd > pane.cwd > term.cwd
    const procSnap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
        panes: [
          makePane({ pane: 'p-1', tab: 'tb-1', terminal: 't2', cwd: '/work/pane-2' }),
          makePane({ pane: 'p-2', tab: 'tb-1', terminal: 't3', cwd: '/work/pane-3' }),
        ],
        terminals: [
          makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
          makeTerminal({
            address: 't2',
            parent: 't1',
            status: null,
            cwd: '/work/term-2',
            foregroundCwd: '/work/fg-2',
          }),
          makeTerminal({
            address: 't3',
            parent: 't1',
            status: null,
            cwd: '/work/term-3',
            foregroundCwd: null,
          }),
          makeTerminal({
            address: 't4',
            parent: 't1',
            status: null,
            cwd: '/work/term-4',
            foregroundCwd: null,
          }),
        ],
      }),
      NOW,
    );
    const procs = procSnap.bodies.find((b) => b.address === 't1')?.processes ?? [];
    expect(procs.map((p) => [p.address, p.cwd])).toEqual([
      ['t2', '/work/fg-2'],
      ['t3', '/work/pane-3'],
      ['t4', '/work/term-4'],
    ]);

    // 2. T4.1: First-wins (NOT last-wins) on duplicate panes, agents, spaces, and machines
    const dupSnap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: 'vps', layout: 'ready' },
          { name: 'vps', layout: 'unavailable' },
          { name: null, layout: 'ready' },
          { name: null, layout: 'unavailable' },
        ],
        spaces: [
          makeSpace({ id: 'sp-dup', name: 'First Space', folder: '/work/first', machine: null }),
          makeSpace({ id: 'sp-dup', name: 'Second Space', folder: '/work/second', machine: null }),
          // T4.2: machine 'solo' appears ONLY in spaces(), absent from machines() and terminals()
          makeSpace({ id: 'solo/sp-solo', name: 'Solo Space', machine: 'solo' }),
        ],
        panes: [
          makePane({
            pane: 'p-first',
            tab: 'tb-1',
            terminal: 't1',
            cwd: '/work/first-pane',
            branch: 'branch-first',
          }),
          makePane({
            pane: 'p-second',
            tab: 'tb-2',
            terminal: 't1',
            cwd: '/work/second-pane',
            branch: 'branch-second',
          }),
        ],
        agents: [
          makeAgent({
            address: 't1',
            space: 'sp-dup',
            paneName: 'First Agent Name',
            sinceMs: NOW - 10_000,
          }),
          makeAgent({
            address: 't1',
            space: 'other',
            paneName: 'Second Agent Name',
            sinceMs: NOW - 1_000,
          }),
        ],
        terminals: [
          makeTerminal({ address: 't1', status: 'working', spaceLabel: null }),
          makeTerminal({ address: 't-unassigned', status: 'working', spaceLabel: null }),
        ],
      }),
      NOW,
    );

    // T4.3: local machine listed FIRST even though 'vps' appeared before null in input.machines
    expect(isLocalMachineId(dupSnap.machines[0]?.id ?? '')).toBe(true);
    // T4.1: first-wins machine layout
    expect(dupSnap.machines.find((m) => m.id === 'local:')?.connection).toBe('connected');
    expect(dupSnap.machines.find((m) => m.id === 'machine:vps')?.connection).toBe('connected');
    // T4.2: space-only machine 'solo' is included in snap.machines with its system
    const soloMach = dupSnap.machines.find((m) => m.id === 'machine:solo');
    expect(soloMach).toBeDefined();
    expect(soloMach?.connection).toBe('unknown');
    expect(soloMach?.systemIds).toEqual(['sys:solo/sp-solo']);

    // T4.1: first-wins space, pane, and agent
    const dupBody = dupSnap.bodies.find((b) => b.address === 't1');
    expect(dupBody?.label).toBe('First Agent Name');
    expect(dupBody?.sinceMs).toBe(NOW - 10_000);
    expect(dupBody?.cwd).toBe('/work/first-pane');
    expect(dupBody?.branch).toBe('branch-first');
    expect(dupBody?.systemName).toBe('First Space');

    // T4.4: Unassigned system is NEVER active: true
    const unassignedSys = dupSnap.systems.find((s) => s.id === 'unassigned:local:');
    expect(unassignedSys).toBeDefined();
    expect(unassignedSys?.active).toBe(false);

    // T4.5: live events carry non-null systemId matching the body's system
    const t1Event = dupSnap.events.find((e) => e.bodyId === 'planet:t1');
    expect(t1Event?.systemId).toBe('sys:sp-dup');

    // 3. T4.6: attentionQueue and live events break equal-time AND both-null ties by address ascending
    const tieSnap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
        terminals: [
          makeTerminal({
            address: 't-z',
            status: 'blocked',
            statusMs: NOW - 5_000,
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't-a',
            status: 'blocked',
            statusMs: NOW - 5_000,
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't-null-z',
            status: 'blocked',
            statusMs: null,
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't-null-a',
            status: 'blocked',
            statusMs: null,
            spaceLabel: 'sp-1',
          }),
        ],
      }),
      NOW,
    );
    expect(tieSnap.attentionQueue.map((a) => a.address)).toEqual([
      't-a',
      't-z',
      't-null-a',
      't-null-z',
    ]);
    expect(tieSnap.events.map((e) => e.bodyId)).toEqual([
      'planet:t-a',
      'planet:t-z',
      'planet:t-null-a',
      'planet:t-null-z',
    ]);
  });
});

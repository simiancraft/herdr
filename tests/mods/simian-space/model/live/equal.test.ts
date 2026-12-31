import { describe, expect, test } from 'bun:test';
import { sameLiveInput } from '../../../../../src/mods/simian-space/model/live/equal.ts';
import type {
  LiveInput,
  RawAgent,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
} from '../../../../../src/mods/simian-space/model/types.ts';

function makeLiveInput(): LiveInput {
  const machines: RawMachine[] = [
    { name: null, layout: 'ready' },
    { name: 'desk', layout: 'loading' },
  ];
  const spaces: RawSpace[] = [
    {
      id: 's1',
      name: 'Alpha',
      named: true,
      folder: '/home/me/alpha',
      machine: null,
      branch: 'main',
      active: true,
    },
  ];
  const agents: RawAgent[] = [
    {
      address: 't1',
      pane: 'p1',
      space: 's1',
      tab: 'tab-1',
      status: 'working',
      sinceMs: 1_500,
      app: 'runner',
      programName: 'runner',
      title: 'Building',
      paneName: 'worker-1',
      pinned: false,
      focused: true,
    },
  ];
  const panes: RawPane[] = [
    {
      pane: 'p1',
      terminal: 't1',
      tab: 'tab-1',
      title: 'Building',
      name: 'worker-1',
      cwd: '/home/me/alpha',
      branch: 'main',
      focused: true,
    },
  ];
  const terminals: RawTerminal[] = [
    {
      address: 't1',
      state: 'live',
      name: 'worker-1',
      template: 'agent',
      title: 'Building',
      parent: null,
      cwd: '/home/me/alpha',
      foregroundCwd: null,
      status: 'working',
      app: 'runner',
      statusMessage: 'Running checks',
      blockedKind: null,
      statusMs: 1_500,
      programName: 'runner',
      spaceLabel: 's1',
      argv: ['runner', '--model', 'nova-2'],
      foregroundArgv: [],
    },
  ];
  return { machines, spaces, agents, panes, terminals };
}

describe('sameLiveInput', () => {
  test('returns true for identical reference and deep-equal clones', () => {
    const a = makeLiveInput();
    const b = makeLiveInput();
    expect(sameLiveInput(a, a)).toBe(true);
    expect(sameLiveInput(a, b)).toBe(true);
  });

  test('detects single-field changes in machines', () => {
    const base = makeLiveInput();

    const diffLayout = makeLiveInput();
    if (diffLayout.machines[1]) diffLayout.machines[1].layout = 'ready';
    expect(sameLiveInput(base, diffLayout)).toBe(false);

    const diffName = makeLiveInput();
    if (diffName.machines[0]) diffName.machines[0].name = 'laptop';
    expect(sameLiveInput(base, diffName)).toBe(false);

    const diffLen = makeLiveInput();
    diffLen.machines.pop();
    expect(sameLiveInput(base, diffLen)).toBe(false);
  });

  test('detects when any of the five LiveInput lists grows by one item', () => {
    const base = makeLiveInput();

    const moreMachines = makeLiveInput();
    moreMachines.machines.push({ name: 'vps', layout: 'ready' });
    expect(sameLiveInput(base, moreMachines)).toBe(false);
    expect(sameLiveInput(moreMachines, base)).toBe(false);

    const moreSpaces = makeLiveInput();
    moreSpaces.spaces.push({
      id: 'sp-extra',
      name: 'Extra',
      named: true,
      folder: '/work/extra',
      machine: null,
      branch: 'main',
      active: false,
    });
    expect(sameLiveInput(base, moreSpaces)).toBe(false);
    expect(sameLiveInput(moreSpaces, base)).toBe(false);

    const moreAgents = makeLiveInput();
    moreAgents.agents.push({
      address: 't-new',
      pane: 'p-new',
      space: 'sp-1',
      tab: 'tab-new',
      status: 'working',
      sinceMs: 9_000,
      app: 'claude',
      programName: 'claude',
      title: 'New Agent',
      paneName: 'New',
      pinned: false,
      focused: false,
    });
    expect(sameLiveInput(base, moreAgents)).toBe(false);
    expect(sameLiveInput(moreAgents, base)).toBe(false);

    const morePanes = makeLiveInput();
    morePanes.panes.push({
      pane: 'p-extra',
      terminal: 't-extra',
      tab: 'tab-extra',
      title: 'Extra Pane',
      name: 'Extra',
      cwd: '/work/extra',
      branch: 'main',
      focused: false,
    });
    expect(sameLiveInput(base, morePanes)).toBe(false);
    expect(sameLiveInput(morePanes, base)).toBe(false);

    const moreTerminals = makeLiveInput();
    const firstTerm = moreTerminals.terminals[0];
    expect(firstTerm).toBeDefined();
    if (firstTerm) {
      moreTerminals.terminals.push({ ...firstTerm, address: 't-extra' });
    }
    expect(sameLiveInput(base, moreTerminals)).toBe(false);
    expect(sameLiveInput(moreTerminals, base)).toBe(false);
  });

  test('detects changes in what a terminal reports beside its agent', () => {
    const task = { id: 'a', app: 'claude-code', title: 'Compare paths', state: 'working' as const };
    const withTask = (more: Partial<typeof task> | null) => {
      const input = makeLiveInput();
      const [term] = input.terminals;
      if (term && more !== null) term.backgroundTasks = [{ ...task, ...more }];
      return input;
    };
    expect(sameLiveInput(withTask({}), withTask({}))).toBe(true);
    expect(sameLiveInput(withTask({}), withTask(null))).toBe(false);
    for (const more of [{ id: 'b' }, { app: 'x' }, { title: 'y' }]) {
      expect(sameLiveInput(withTask({}), withTask(more))).toBe(false);
    }
  });

  test('detects single-field changes in spaces', () => {
    const base = makeLiveInput();

    const diffBranch = makeLiveInput();
    if (diffBranch.spaces[0]) diffBranch.spaces[0].branch = 'feat/next';
    expect(sameLiveInput(base, diffBranch)).toBe(false);

    const diffActive = makeLiveInput();
    if (diffActive.spaces[0]) diffActive.spaces[0].active = false;
    expect(sameLiveInput(base, diffActive)).toBe(false);
  });

  test('detects single-field changes in agents', () => {
    const base = makeLiveInput();

    const diffStatus = makeLiveInput();
    if (diffStatus.agents[0]) diffStatus.agents[0].status = 'blocked';
    expect(sameLiveInput(base, diffStatus)).toBe(false);

    const diffPinned = makeLiveInput();
    if (diffPinned.agents[0]) diffPinned.agents[0].pinned = true;
    expect(sameLiveInput(base, diffPinned)).toBe(false);

    const diffSince = makeLiveInput();
    if (diffSince.agents[0]) diffSince.agents[0].sinceMs = 1_501;
    expect(sameLiveInput(base, diffSince)).toBe(false);
  });

  test('detects single-field changes in panes', () => {
    const base = makeLiveInput();

    const diffCwd = makeLiveInput();
    if (diffCwd.panes[0]) diffCwd.panes[0].cwd = '/home/me/beta';
    expect(sameLiveInput(base, diffCwd)).toBe(false);

    const diffFocused = makeLiveInput();
    if (diffFocused.panes[0]) diffFocused.panes[0].focused = false;
    expect(sameLiveInput(base, diffFocused)).toBe(false);
  });

  test('detects single-field and argv changes in terminals', () => {
    const base = makeLiveInput();

    const diffMsg = makeLiveInput();
    if (diffMsg.terminals[0]) diffMsg.terminals[0].statusMessage = 'Waiting for approval';
    expect(sameLiveInput(base, diffMsg)).toBe(false);

    const diffBlocked = makeLiveInput();
    if (diffBlocked.terminals[0]) diffBlocked.terminals[0].blockedKind = 'question';
    expect(sameLiveInput(base, diffBlocked)).toBe(false);

    const diffArgvItem = makeLiveInput();
    if (diffArgvItem.terminals[0]) diffArgvItem.terminals[0].argv = ['runner', '--model', 'nova-3'];
    expect(sameLiveInput(base, diffArgvItem)).toBe(false);

    const diffArgvLen = makeLiveInput();
    if (diffArgvLen.terminals[0]) diffArgvLen.terminals[0].argv = ['runner'];
    expect(sameLiveInput(base, diffArgvLen)).toBe(false);

    const diffFgCwd = makeLiveInput();
    if (diffFgCwd.terminals[0]) diffFgCwd.terminals[0].foregroundCwd = '/home/me/alpha/sub';
    expect(sameLiveInput(base, diffFgCwd)).toBe(false);

    const diffFgArgv = makeLiveInput();
    if (diffFgArgv.terminals[0])
      diffFgArgv.terminals[0].foregroundArgv = ['claude', '--model', 'm'];
    expect(sameLiveInput(base, diffFgArgv)).toBe(false);
  });

  test('table-driven field sweep flips every key of every Raw* record and asserts sameLiveInput returns false', () => {
    const baseMachine: RawMachine = { name: 'node-a', layout: 'ready' };
    const altMachine: RawMachine = { name: 'node-b', layout: 'unavailable' };

    const baseSpace: RawSpace = {
      id: 'sp-1',
      name: 'Alpha',
      named: true,
      folder: '/work/alpha',
      machine: 'node-a',
      branch: 'main',
      active: true,
    };
    const altSpace: RawSpace = {
      id: 'sp-2',
      name: 'Beta',
      named: false,
      folder: '/work/beta',
      machine: 'node-b',
      branch: 'feat/next',
      active: false,
    };

    const baseAgent: RawAgent = {
      address: 'node-a/t1',
      pane: 'p1',
      space: 'sp-1',
      tab: 'tab-1',
      status: 'working',
      sinceMs: 10_000,
      app: 'claude',
      programName: 'claude-code',
      title: 'Initial title',
      paneName: 'Lead',
      pinned: false,
      focused: true,
    };
    const altAgent: RawAgent = {
      address: 'node-a/t2',
      pane: 'p2',
      space: 'sp-2',
      tab: 'tab-2',
      status: 'blocked',
      sinceMs: 20_000,
      app: 'codex',
      programName: 'codex-cli',
      title: 'Updated title',
      paneName: 'Reviewer',
      pinned: true,
      focused: false,
    };

    const basePane: RawPane = {
      pane: 'p1',
      terminal: 'node-a/t1',
      tab: 'tab-1',
      title: 'Pane title',
      name: 'Pane name',
      cwd: '/work/alpha',
      branch: 'main',
      focused: true,
    };
    const altPane: RawPane = {
      pane: 'p2',
      terminal: 'node-a/t2',
      tab: 'tab-2',
      title: 'Other pane title',
      name: 'Other pane name',
      cwd: '/work/beta',
      branch: 'dev',
      focused: false,
    };

    const baseTerminal: RawTerminal = {
      address: 'node-a/t1',
      state: 'live',
      name: 'Lead',
      template: 'agent',
      title: 'Running tests',
      parent: 'node-a/t0',
      cwd: '/work/alpha',
      foregroundCwd: '/work/alpha/sub',
      status: 'working',
      app: 'claude',
      statusMessage: 'Checking build',
      blockedKind: 'permission',
      statusMs: 15_000,
      programName: 'claude-code',
      spaceLabel: 'sp-1',
      argv: ['claude', '--model', 'm1'],
      foregroundArgv: ['node', 'test.ts'],
    };
    const altTerminal: RawTerminal = {
      address: 'node-a/t2',
      state: 'finished',
      name: 'Helper',
      template: 'shell',
      title: 'Idle shell',
      parent: 'node-a/t9',
      cwd: '/work/beta',
      foregroundCwd: '/work/beta/sub',
      status: 'done',
      app: 'codex',
      statusMessage: 'Done',
      blockedKind: 'question',
      statusMs: 25_000,
      programName: 'codex-cli',
      spaceLabel: 'sp-2',
      argv: ['claude', '--model', 'm2'],
      foregroundArgv: ['bun', 'test'],
    };

    const makeFull = (): LiveInput => ({
      machines: [{ ...baseMachine }],
      spaces: [{ ...baseSpace }],
      agents: [{ ...baseAgent }],
      panes: [{ ...basePane }],
      terminals: [
        {
          ...baseTerminal,
          argv: [...baseTerminal.argv],
          foregroundArgv: [...baseTerminal.foregroundArgv],
        },
      ],
    });

    const base = makeFull();
    expect(sameLiveInput(base, makeFull())).toBe(true);

    let fieldsChecked = 0;

    function sweepSection<K extends keyof LiveInput, T extends LiveInput[K][number]>(
      section: K,
      sample: T,
      alt: T,
    ): void {
      const keys = Object.keys(sample) as (keyof T)[];
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        const mutated = makeFull();
        const record = mutated[section][0] as T;
        record[key] = alt[key];
        expect(sameLiveInput(base, mutated)).toBe(false);
        fieldsChecked += 1;
      }
    }

    sweepSection('machines', baseMachine, altMachine);
    sweepSection('spaces', baseSpace, altSpace);
    sweepSection('agents', baseAgent, altAgent);
    sweepSection('panes', basePane, altPane);
    sweepSection('terminals', baseTerminal, altTerminal);

    // 2 + 7 + 12 + 8 + 17 = 46 fields across all five Raw* interfaces
    expect(fieldsChecked).toBe(46);
  });
});

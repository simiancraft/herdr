/** Invented spaces, terminals, and agents for tests, in three sets of default values. */

import type {
  LiveInput,
  RawAgent,
  RawSpace,
  RawTerminal,
} from '../../../src/mods/simian-space/model/types.ts';

const NOW = 1_760_000_000_000;

type SpaceOverrides = Partial<RawSpace> & { id: string; name: string };
type TerminalOverrides = Partial<RawTerminal> & { address: string };
type NamedTerminalOverrides = Partial<RawTerminal> & { address: string; name: string };

/** Every field that may be empty is empty. */
export const plainCrew = {
  makeAgent: (overrides: Partial<RawAgent> & { address: string }): RawAgent => ({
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
  }),
  makeInput: (overrides: Partial<LiveInput> = {}): LiveInput => ({
    machines: [],
    spaces: [],
    agents: [],
    panes: [],
    terminals: [],
    ...overrides,
  }),
  makeSpace: (overrides: SpaceOverrides): RawSpace => ({
    named: true,
    folder: null,
    machine: null,
    branch: null,
    active: false,
    ...overrides,
  }),
  makeTerminal: (overrides: TerminalOverrides): RawTerminal => ({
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
  }),
};

/** Agents of Claude Code in the repository `/work/repo`. */
export const repoCrew = {
  makeSpace: (overrides: SpaceOverrides): RawSpace => ({
    named: true,
    folder: '/work/repo',
    machine: null,
    branch: 'main',
    active: false,
    ...overrides,
  }),
  makeTerminal: (overrides: TerminalOverrides): RawTerminal => ({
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
  }),
};

/** Agents of one organization; the folder of a space comes from its name. */
export const exampleOrgCrew = {
  makeSpace: (overrides: SpaceOverrides): RawSpace => ({
    named: true,
    folder: `/work/example-org/${overrides.name.toLowerCase()}`,
    machine: null,
    branch: 'main',
    active: false,
    ...overrides,
  }),
  makeTerminal: (overrides: NamedTerminalOverrides): RawTerminal => ({
    state: 'live',
    template: null,
    title: overrides.name,
    parent: null,
    cwd: '/work/example-org/repo',
    foregroundCwd: '/work/example-org/repo',
    status: 'working',
    app: 'claude',
    statusMessage: null,
    blockedKind: null,
    statusMs: NOW - 15_000,
    programName: 'claude',
    spaceLabel: 'sp-1',
    argv: ['claude'],
    foregroundArgv: ['claude'],
    ...overrides,
  }),
};

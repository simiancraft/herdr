import { describe, expect, test } from 'bun:test';
import { extractModelFromArgv } from '../../../../src/mods/spaces-plus/model/live/draft.ts';
import { buildLiveSnapshot } from '../../../../src/mods/spaces-plus/model/live/snapshot.ts';
import type {
  LiveInput,
  RawSpace,
  RawTerminal,
} from '../../../../src/mods/spaces-plus/model/types.ts';

const NOW = 1_760_000_000_000;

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
    tabLabel: null,
    argv: [],
    foregroundArgv: [],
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

describe('live draft assembly and argv model extraction', () => {
  test('extracts --model <x> and --model=<x> from argv without leaking launch commands or prompts anywhere', () => {
    expect(extractModelFromArgv(['agent-cli', '--model', 'nova-pro', 'secret prompt text'])).toBe(
      'nova-pro',
    );
    expect(extractModelFromArgv(['agent-cli', '--model=nova-lite', '--verbose'])).toBe('nova-lite');
    expect(extractModelFromArgv(['agent-cli', '--model', '--verbose'])).toBeNull();
    expect(extractModelFromArgv(['agent-cli', '--model='])).toBeNull();
    expect(extractModelFromArgv(['agent-cli', '--model=-bad'])).toBeNull();
    expect(
      extractModelFromArgv(['agent-cli', 'fix bug with --model mentioned in prompt']),
    ).toBeNull();

    const secretPrompt = 'CONFIDENTIAL_PROMPT_DO_NOT_LEAK_XYZ';
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Lab' })],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Analyst',
          title: 't1',
          status: 'working',
          spaceLabel: 'sp-1',
          argv: ['agent-cli', '--model', 'orion-4', '--prompt', secretPrompt],
        }),
        makeTerminal({
          address: 't2',
          name: 'Reviewer',
          status: 'working',
          spaceLabel: 'sp-1',
          argv: ['agent-cli', '--model=vega-2', secretPrompt],
        }),
        makeTerminal({
          address: 't3',
          parent: 't1',
          status: null,
          argv: ['sh', '-c', secretPrompt],
        }),
      ],
    });

    const snap = buildLiveSnapshot(input, NOW);
    const t1 = snap.bodies.find((b) => b.address === 't1');
    const t2 = snap.bodies.find((b) => b.address === 't2');

    expect(t1?.modelName).toBe('orion-4');
    expect(t1?.modelSource).toBe('launch-command');
    expect(t1?.title).toBeNull(); // bare address echo stripped

    expect(t2?.modelName).toBe('vega-2');
    expect(t2?.modelSource).toBe('launch-command');

    const serialized = JSON.stringify(snap);
    expect(serialized).not.toContain(secretPrompt);
    expect(serialized).not.toContain('agent-cli');
  });

  test('cleanTerminalTitle ignores bare terminal IDs and remote local-part titles', () => {
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'rig', layout: 'ready' },
        ],
        terminals: [
          makeTerminal({ address: 't1', title: 't99', status: 'working' }),
          makeTerminal({ address: 'rig/worker-1', title: 'worker-1', status: 'working' }),
          makeTerminal({ address: 'rig/worker-2', title: 'Real task title', status: 'working' }),
        ],
      }),
      NOW,
    );

    const bLocal = snap.bodies.find((b) => b.address === 't1');
    const bRemoteMatch = snap.bodies.find((b) => b.address === 'rig/worker-1');
    const bRemoteReal = snap.bodies.find((b) => b.address === 'rig/worker-2');

    expect(bLocal?.title).toBeNull();
    expect(bLocal?.label).toBe('t1');
    expect(bLocal?.labelKind).toBe('address');

    expect(bRemoteMatch?.title).toBeNull();
    expect(bRemoteMatch?.label).toBe('rig/worker-1');

    expect(bRemoteReal?.title).toBe('Real task title');
    expect(bRemoteReal?.labelKind).toBe('title');
  });
});

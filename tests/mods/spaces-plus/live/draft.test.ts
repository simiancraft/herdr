import { describe, expect, test } from 'bun:test';
import {
  extractModelFromArgv,
  isLocalMachineId,
  machineIdOf,
  resolveDirectSpaceFields,
  spaceSystemIdOf,
  unassignedSystemIdOf,
} from '../../../../src/mods/spaces-plus/model/live/draft.ts';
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

  test('D1b: resolveDirectSpaceFields never matches a bare space id across machines for either agentSpace or spaceLabel', () => {
    const localOne = makeSpace({ id: '1', name: 'Local One', machine: null });
    const vpsOne = makeSpace({ id: 'vps/1', name: 'VPS One', machine: 'vps' });
    const vpsUnprefixed = makeSpace({ id: 'bare-vps', name: 'Bare VPS', machine: 'vps' });
    const otherUnprefixed = makeSpace({ id: 'other-only', name: 'Other Only', machine: 'other' });
    const bothSpaces = new Map<string, RawSpace>([
      [localOne.id, localOne],
      [vpsOne.id, vpsOne],
      [vpsUnprefixed.id, vpsUnprefixed],
      [otherUnprefixed.id, otherUnprefixed],
    ]);
    const localOnlySpaces = new Map<string, RawSpace>([
      [localOne.id, localOne],
      [otherUnprefixed.id, otherUnprefixed],
    ]);

    // Remote machine with bare agentSpace '1' matches vps/1 when present, never local '1'
    expect(resolveDirectSpaceFields('vps', '1', null, bothSpaces)).toBe(vpsOne);
    expect(resolveDirectSpaceFields('vps', '1', null, localOnlySpaces)).toBeNull();

    // Remote machine with bare spaceLabel '1' matches vps/1 when present, never local '1' (pins L22)
    expect(resolveDirectSpaceFields('vps', null, '1', bothSpaces)).toBe(vpsOne);
    expect(resolveDirectSpaceFields('vps', null, '1', localOnlySpaces)).toBeNull();

    // Remote machine with unprefixed space id matches ONLY if that space belongs to the same machine
    expect(resolveDirectSpaceFields('vps', 'bare-vps', null, bothSpaces)).toBe(vpsUnprefixed);
    expect(resolveDirectSpaceFields('vps', null, 'bare-vps', bothSpaces)).toBe(vpsUnprefixed);
    expect(resolveDirectSpaceFields('vps', 'other-only', null, bothSpaces)).toBeNull();
    expect(resolveDirectSpaceFields('vps', null, 'other-only', bothSpaces)).toBeNull();

    // Local machine with bare id matches ONLY local spaces (machine === null), never remote unprefixed spaces
    expect(resolveDirectSpaceFields(null, '1', null, bothSpaces)).toBe(localOne);
    expect(resolveDirectSpaceFields(null, null, '1', bothSpaces)).toBe(localOne);
    expect(resolveDirectSpaceFields(null, 'bare-vps', null, bothSpaces)).toBeNull();
    expect(resolveDirectSpaceFields(null, null, 'bare-vps', bothSpaces)).toBeNull();

    // Machine-qualified id resolves directly, including when a body on one machine references another machine's space (X5)
    expect(resolveDirectSpaceFields('vps', 'vps/1', null, bothSpaces)).toBe(vpsOne);
    expect(resolveDirectSpaceFields('vps', null, 'vps/1', bothSpaces)).toBe(vpsOne);
    expect(resolveDirectSpaceFields(null, 'vps/1', null, bothSpaces)).toBe(vpsOne);
    expect(resolveDirectSpaceFields(null, null, 'vps/1', bothSpaces)).toBe(vpsOne);

    // When both agentSpace and spaceLabel resolve to DIFFERENT spaces, agentSpace wins over spaceLabel (X7)
    expect(resolveDirectSpaceFields('vps', '1', 'bare-vps', bothSpaces)).toBe(vpsOne);

    // Prefixed lookup rejects a malformed space whose id prefix disagrees with its machine field (X3)
    const malformedPrefixed = makeSpace({
      id: 'vps/mismatched',
      name: 'Mismatched',
      machine: 'other',
    });
    expect(
      resolveDirectSpaceFields(
        'vps',
        'mismatched',
        null,
        new Map([[malformedPrefixed.id, malformedPrefixed]]),
      ),
    ).toBeNull();

    // Unmatched bare agentSpace falls through to valid same-machine spaceLabel
    expect(
      resolveDirectSpaceFields(
        'vps',
        '1',
        'bare-vps',
        new Map([
          [localOne.id, localOne],
          [vpsUnprefixed.id, vpsUnprefixed],
        ]),
      ),
    ).toBe(vpsUnprefixed);
  });

  test('E1: machineIdOf, isLocalMachineId, spaceSystemIdOf, and unassignedSystemIdOf prevent name collisions across machines and systems', () => {
    const localId = machineIdOf(null);
    expect(localId).toBe('local:');
    expect(isLocalMachineId(localId)).toBe(true);

    const trickyNames = ['local', 'local:', 'local/x', '', 'rack:01', 'machine:local'];
    const allMachineIds = [localId, ...trickyNames.map((name) => machineIdOf(name))];
    // Every key produces a unique id and none of the named machines match isLocalMachineId
    expect(new Set(allMachineIds).size).toBe(allMachineIds.length);
    for (const name of trickyNames) {
      const id = machineIdOf(name);
      expect(id).toBe(`machine:${name}`);
      expect(isLocalMachineId(id)).toBe(false);
    }

    // Disjoint prefixes keep real space systems and unassigned buckets unforgeable
    expect(spaceSystemIdOf('sp-1')).toBe('sys:sp-1');
    expect(unassignedSystemIdOf(localId)).toBe('unassigned:local:');
    expect(unassignedSystemIdOf(machineIdOf('local'))).toBe('unassigned:machine:local');
    expect(spaceSystemIdOf('unassigned:local:')).toBe('sys:unassigned:local:');
    expect(spaceSystemIdOf('unassigned:local:')).not.toBe(unassignedSystemIdOf(localId));
    expect(spaceSystemIdOf('unassigned:machine:local')).not.toBe(
      unassignedSystemIdOf(machineIdOf('local')),
    );
  });
});

import { describe, expect, test } from 'bun:test';
import {
  createDraftFromAgentFallback,
  createDraftFromTerminal,
  extractModelFromArgv,
  isLocalMachineId,
  machineIdOf,
  resolveDirectSpaceFields,
  resolveParentAddress,
  resolvePlacedMachineId,
  spaceSystemIdOf,
  unassignedSystemIdOf,
} from '../../../../src/mods/spaces-plus/model/live/draft.ts';
import { buildLiveSnapshot } from '../../../../src/mods/spaces-plus/model/live/snapshot.ts';
import type {
  LiveInput,
  RawAgent,
  RawPane,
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

  test('E3 T2: createDraftFromAgentFallback preserves unreadCompletion, sinceSource, cwd, branch, pane title, and pane name', () => {
    const baseAgent: RawAgent = {
      address: 't1',
      pane: 'p-agent',
      space: 'sp-1',
      spaceName: 'Alpha',
      tab: 'tab-1',
      status: 'done',
      sinceMs: NOW - 30_000,
      app: 'claude',
      programName: 'claude-cli',
      title: null,
      paneName: null,
      pinned: true,
      focused: false,
    };
    const pane: RawPane = {
      pane: 'p-pane',
      tab: 'tab-1',
      terminal: 't1',
      title: 'Pane Fallback Title',
      name: 'Pane Fallback Name',
      cwd: '/work/fallback-dir',
      branch: 'feat/fallback-branch',
      focused: true,
    };

    const doneDraft = createDraftFromAgentFallback(baseAgent, pane);
    expect(doneDraft.body.unreadCompletion).toBe(true);
    expect(doneDraft.body.sinceSource).toBe('agent');
    expect(doneDraft.body.cwd).toBe('/work/fallback-dir');
    expect(doneDraft.body.branch).toBe('feat/fallback-branch');
    expect(doneDraft.body.title).toBe('Pane Fallback Title');
    expect(doneDraft.body.label).toBe('Pane Fallback Name');
    expect(doneDraft.body.labelKind).toBe('name');
    expect(doneDraft.body.paneId).toBe('p-agent');

    // When agent provides title & paneName, they beat pane's title & name; working sets unreadCompletion false; null sinceMs sets sinceSource null
    const workingDraft = createDraftFromAgentFallback(
      {
        ...baseAgent,
        status: 'working',
        sinceMs: null,
        title: 'Agent Explicit Title',
        paneName: 'Agent Explicit Name',
        pane: null,
      },
      pane,
    );
    expect(workingDraft.body.unreadCompletion).toBe(false);
    expect(workingDraft.body.sinceSource).toBeNull();
    expect(workingDraft.body.title).toBe('Agent Explicit Title');
    expect(workingDraft.body.label).toBe('Agent Explicit Name');
    expect(workingDraft.body.paneId).toBe('p-pane');
  });

  test('E3 T3 & T4.7: createDraftFromTerminal pins live branch and every precedence chain (label, title, software, paneId, focused, cwd), and resolveParentAddress rejects both self-parent forms', () => {
    const baseAgent: RawAgent = {
      address: 't1',
      pane: 'agent-pane',
      space: 'sp-1',
      spaceName: 'Alpha',
      tab: 'agent-tab',
      status: 'working',
      sinceMs: NOW - 10_000,
      app: 'agent-app',
      programName: 'agent-prog',
      title: 'Agent Title',
      paneName: 'Agent Pane Name',
      pinned: false,
      focused: false,
    };
    const basePane: RawPane = {
      pane: 'pane-id-from-pane',
      tab: 'tab-1',
      terminal: 't1',
      title: 'Pane Title',
      name: 'Pane Name',
      cwd: '/work/pane-cwd',
      branch: 'feat/live-branch',
      focused: true,
    };
    const fullTerm = makeTerminal({
      address: 't1',
      name: 'HC Term Name',
      template: 'reviewer-template',
      title: 'Term Title',
      app: 'term-app',
      programName: 'term-prog',
      cwd: '/work/term-cwd',
      foregroundCwd: '/work/fg-cwd',
    });

    // Full precedence: paneName > pane.name > hcName > template > title > address; term.title > agent.title > pane.title;
    // term.app > agent.app > term.programName > agent.programName; agent.pane > pane.pane; agent.focused > pane.focused;
    // foregroundCwd > pane.cwd > term.cwd; live body branch from pane.branch.
    const d1 = createDraftFromTerminal(fullTerm, baseAgent, basePane);
    expect(d1.body.branch).toBe('feat/live-branch');
    expect(d1.body.label).toBe('Agent Pane Name');
    expect(d1.body.labelKind).toBe('name');
    expect(d1.body.title).toBe('Term Title');
    expect(d1.body.software).toBe('term-app');
    expect(d1.body.paneId).toBe('agent-pane');
    expect(d1.body.focused).toBe(false); // agent.focused (false) beats pane.focused (true)
    expect(d1.body.cwd).toBe('/work/fg-cwd');

    // Step 2 in every chain: pane.name > hcName; agent.title > pane.title; agent.app > term.programName; pane.pane; pane.cwd
    const d2 = createDraftFromTerminal(
      { ...fullTerm, title: null, app: null, foregroundCwd: null },
      { ...baseAgent, paneName: null, pane: null },
      basePane,
    );
    expect(d2.body.label).toBe('Pane Name');
    expect(d2.body.title).toBe('Agent Title');
    expect(d2.body.software).toBe('agent-app');
    expect(d2.body.paneId).toBe('pane-id-from-pane');
    expect(d2.body.cwd).toBe('/work/pane-cwd');

    // Step 3 in every chain: hcName > template; pane.title; term.programName > agent.programName; pane.focused when no agent; term.cwd
    const d3 = createDraftFromTerminal(
      { ...fullTerm, title: null, app: null, foregroundCwd: null },
      { ...baseAgent, paneName: null, title: null, app: null },
      { ...basePane, name: null, cwd: null },
    );
    expect(d3.body.label).toBe('HC Term Name');
    expect(d3.body.labelKind).toBe('name');
    expect(d3.body.title).toBe('Pane Title');
    expect(d3.body.software).toBe('term-prog');
    expect(d3.body.cwd).toBe('/work/term-cwd');

    // Step 4: template > title (when explicit names absent); agent.programName when term.programName absent; pane.focused when agent undefined
    const d4 = createDraftFromTerminal(
      { ...fullTerm, name: null, app: null, programName: null },
      { ...baseAgent, paneName: null, app: null },
      { ...basePane, name: null },
    );
    expect(d4.body.label).toBe('reviewer-template');
    expect(d4.body.labelKind).toBe('role');
    expect(d4.body.software).toBe('agent-prog');

    const dNoAgent = createDraftFromTerminal(
      { ...fullTerm, name: null, template: null },
      undefined,
      { ...basePane, name: null },
    );
    expect(dNoAgent.body.label).toBe('Term Title');
    expect(dNoAgent.body.labelKind).toBe('title');
    expect(dNoAgent.body.focused).toBe(true); // falls back to pane.focused

    // T4.7: resolveParentAddress rejects BOTH direct self-parent and remote-qualified self-parent
    const candidates = new Map<string, true>([
      ['t1', true],
      ['vps/t1', true],
    ]);
    expect(resolveParentAddress('t1', 't1', candidates)).toBeNull();
    expect(resolveParentAddress('vps/t1', 'vps/t1', candidates)).toBeNull();
    expect(resolveParentAddress('vps/t1', 't1', new Map([['vps/t1', true]]))).toBeNull();
  });

  test('E5: reconciles done/idle across terminals() and agents(), and reports age Unknown on other disagreements', () => {
    const agentSince = NOW - 30_000;
    const termSince = NOW - 120_000;

    const mkAgent = (address: string, status: RawAgent['status']): RawAgent => ({
      address,
      pane: `p-${address}`,
      space: 'sp-1',
      spaceName: 'Alpha',
      tab: 'tab-1',
      status,
      sinceMs: agentSince,
      app: 'claude',
      programName: 'claude',
      title: null,
      paneName: address,
      pinned: false,
      focused: false,
    });

    // All four done/idle combinations use agent.sinceMs (completion time) and preserve unseen completions
    const doneDone = createDraftFromTerminal(
      makeTerminal({ address: 't-dd', status: 'done', statusMs: termSince }),
      mkAgent('t-dd', 'done'),
      undefined,
    ).body;
    expect(doneDone.status).toBe('done');
    expect(doneDone.unreadCompletion).toBe(true);
    expect(doneDone.sinceMs).toBe(agentSince);
    expect(doneDone.sinceSource).toBe('agent');

    const doneIdle = createDraftFromTerminal(
      makeTerminal({ address: 't-di', status: 'done', statusMs: termSince }),
      mkAgent('t-di', 'idle'),
      undefined,
    ).body;
    expect(doneIdle.status).toBe('done');
    expect(doneIdle.unreadCompletion).toBe(false);
    expect(doneIdle.sinceMs).toBe(agentSince);
    expect(doneIdle.sinceSource).toBe('agent');

    // Terminal idle + agents() done: must be Finished with UNSEEN completion, never Idle
    const idleDone = createDraftFromTerminal(
      makeTerminal({ address: 't-id', status: 'idle', statusMs: termSince }),
      mkAgent('t-id', 'done'),
      undefined,
    ).body;
    expect(idleDone.status).toBe('done');
    expect(idleDone.unreadCompletion).toBe(true);
    expect(idleDone.sinceMs).toBe(agentSince);
    expect(idleDone.sinceSource).toBe('agent');

    const idleIdle = createDraftFromTerminal(
      makeTerminal({ address: 't-ii', status: 'idle', statusMs: termSince }),
      mkAgent('t-ii', 'idle'),
      undefined,
    ).body;
    expect(idleIdle.status).toBe('idle');
    expect(idleIdle.unreadCompletion).toBe(false);
    expect(idleIdle.sinceMs).toBe(agentSince);
    expect(idleIdle.sinceSource).toBe('agent');

    // Non-(done/idle) disagreements: status from terminals(), age Unknown (sinceMs null, sinceSource null)
    const workBlocked = createDraftFromTerminal(
      makeTerminal({ address: 't-wb', status: 'working', statusMs: termSince }),
      mkAgent('t-wb', 'blocked'),
      undefined,
    ).body;
    expect(workBlocked.status).toBe('working');
    expect(workBlocked.unreadCompletion).toBe(false);
    expect(workBlocked.sinceMs).toBeNull();
    expect(workBlocked.sinceSource).toBeNull();

    const blockedWork = createDraftFromTerminal(
      makeTerminal({
        address: 't-bw',
        status: 'blocked',
        blockedKind: 'permission',
        statusMessage: 'Approve?',
        statusMs: termSince,
      }),
      mkAgent('t-bw', 'working'),
      undefined,
    ).body;
    expect(blockedWork.status).toBe('blocked');
    expect(blockedWork.blockedKind).toBe('permission');
    expect(blockedWork.blockedRequest).toBe('Approve?');
    expect(blockedWork.sinceMs).toBeNull();
    expect(blockedWork.sinceSource).toBeNull();

    const workDone = createDraftFromTerminal(
      makeTerminal({ address: 't-wd', status: 'working', statusMs: termSince }),
      mkAgent('t-wd', 'done'),
      undefined,
    ).body;
    expect(workDone.status).toBe('working');
    expect(workDone.unreadCompletion).toBe(false);
    expect(workDone.sinceMs).toBeNull();
    expect(workDone.sinceSource).toBeNull();

    const workIdle = createDraftFromTerminal(
      makeTerminal({ address: 't-wi', status: 'working', statusMs: termSince }),
      mkAgent('t-wi', 'idle'),
      undefined,
    ).body;
    expect(workIdle.status).toBe('working');
    expect(workIdle.sinceMs).toBeNull();
    expect(workIdle.sinceSource).toBeNull();

    const doneWork = createDraftFromTerminal(
      makeTerminal({ address: 't-dw', status: 'done', statusMs: termSince }),
      mkAgent('t-dw', 'working'),
      undefined,
    ).body;
    expect(doneWork.status).toBe('done');
    expect(doneWork.unreadCompletion).toBeNull();
    expect(doneWork.sinceMs).toBeNull();
    expect(doneWork.sinceSource).toBeNull();

    // End-to-end buildLiveSnapshot: terminal idle + agents() done produces completion event & unseen done body
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', active: true })],
        terminals: [
          makeTerminal({
            address: 't-id',
            status: 'idle',
            statusMs: termSince,
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't-wb',
            status: 'working',
            statusMs: termSince,
            spaceLabel: 'sp-1',
          }),
        ],
        agents: [mkAgent('t-id', 'done'), mkAgent('t-wb', 'blocked')],
      }),
      NOW,
    );
    const idEv = snap.events.find((e) => e.bodyId === 'planet:t-id');
    const wbEv = snap.events.find((e) => e.bodyId === 'planet:t-wb');
    expect(idEv?.kind).toBe('completion');
    expect(idEv?.atMs).toBe(agentSince);
    expect(wbEv?.kind).toBe('transition');
    expect(wbEv?.atMs).toBeNull();
  });

  test('G3 (S2): resolvePlacedMachineId pins the single missing-system fallback and buildLiveSnapshot stamps placedMachineId and rootPlanetId across multi-hop chains', () => {
    const systemMachines = new Map<string, string>([['sys:alpha/sp-1', 'machine:alpha']]);

    // Known system uses system's owning machine even when root planet is hosted elsewhere
    expect(resolvePlacedMachineId('sys:alpha/sp-1', 'machine:beta', systemMachines)).toBe(
      'machine:alpha',
    );
    // Missing system falls back once to rootPlanetMachineId
    expect(resolvePlacedMachineId('sys:missing', 'machine:beta', systemMachines)).toBe(
      'machine:beta',
    );

    // Multi-hop cross-machine chain: planet on local: in alpha's space -> moon on beta -> blocked grandchild on gamma
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [
          { name: null, layout: 'ready' },
          { name: 'alpha', layout: 'ready' },
          { name: 'beta', layout: 'ready' },
          { name: 'gamma', layout: 'ready' },
        ],
        spaces: [makeSpace({ id: 'alpha/sp-1', name: 'Alpha Space', machine: 'alpha' })],
        terminals: [
          makeTerminal({ address: 't1', status: 'working', spaceLabel: 'alpha/sp-1' }),
          makeTerminal({ address: 'beta/t2', parent: 't1', status: 'working' }),
          makeTerminal({
            address: 'gamma/t3',
            parent: 'beta/t2',
            status: 'blocked',
            blockedKind: 'question',
            statusMessage: 'Confirm?',
          }),
        ],
      }),
      NOW,
    );

    const root = snap.bodies.find((b) => b.address === 't1');
    const mid = snap.bodies.find((b) => b.address === 'beta/t2');
    const leaf = snap.bodies.find((b) => b.address === 'gamma/t3');
    const att = snap.attentionQueue.find((a) => a.address === 'gamma/t3');

    expect(root?.rootPlanetId).toBe('planet:t1');
    expect(root?.placedMachineId).toBe('machine:alpha');
    expect(mid?.rootPlanetId).toBe('planet:t1');
    expect(mid?.placedMachineId).toBe('machine:alpha');
    expect(leaf?.rootPlanetId).toBe('planet:t1');
    expect(leaf?.placedMachineId).toBe('machine:alpha');
    expect(att?.placedMachineId).toBe('machine:alpha');
  });
});

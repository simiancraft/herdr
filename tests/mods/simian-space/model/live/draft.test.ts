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
} from '../../../../../src/mods/simian-space/model/live/draft.ts';
import { parseRawTerminal } from '../../../../../src/mods/simian-space/model/live/parse.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import type {
  Body,
  LiveInput,
  RawAgent,
  RawPane,
  RawSpace,
  RawTerminal,
} from '../../../../../src/mods/simian-space/model/types.ts';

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

  test('D1b & H2: resolveDirectSpaceFields resolves remote bare labels only to M/<ref>, never across machines or to malformed bare-id remote spaces', () => {
    const localThree = makeSpace({ id: 's3', name: 'Local Three', machine: null });
    const vpsOne = makeSpace({ id: 'vps/s1', name: 'VPS One', machine: 'vps' });
    const vpsThree = makeSpace({ id: 'vps/s3', name: 'VPS Three', machine: 'vps' });
    const otherThree = makeSpace({ id: 'other/s3', name: 'Other Three', machine: 'other' });
    const malformedBareVps = makeSpace({ id: 'bare-vps', name: 'Bare VPS', machine: 'vps' });
    const allSpaces = new Map<string, RawSpace>([
      [localThree.id, localThree],
      [vpsOne.id, vpsOne],
      [vpsThree.id, vpsThree],
      [otherThree.id, otherThree],
      [malformedBareVps.id, malformedBareVps],
    ]);
    const withoutVpsThree = new Map<string, RawSpace>([
      [localThree.id, localThree],
      [otherThree.id, otherThree],
      [malformedBareVps.id, malformedBareVps],
    ]);

    // Observed remote terminal bare label 's3' resolves to 'vps/s3' when present, never local 's3' or 'other/s3'
    expect(resolveDirectSpaceFields('vps', null, 's3', allSpaces)).toBe(vpsThree);
    expect(resolveDirectSpaceFields('vps', null, 's3', withoutVpsThree)).toBeNull();

    // Bare agentSpace on remote likewise resolves only to 'vps/s3', never local 's3' or 'other/s3'
    expect(resolveDirectSpaceFields('vps', 's3', null, allSpaces)).toBe(vpsThree);
    expect(resolveDirectSpaceFields('vps', 's3', null, withoutVpsThree)).toBeNull();

    // H2: a remote bare ref NEVER matches a malformed remote space whose own id is bare
    expect(resolveDirectSpaceFields('vps', 'bare-vps', null, allSpaces)).toBeNull();
    expect(resolveDirectSpaceFields('vps', null, 'bare-vps', allSpaces)).toBeNull();

    // Local machine with bare id matches ONLY local spaces (machine === null), never remote-owned spaces
    expect(resolveDirectSpaceFields(null, 's3', null, allSpaces)).toBe(localThree);
    expect(resolveDirectSpaceFields(null, null, 's3', allSpaces)).toBe(localThree);
    expect(resolveDirectSpaceFields(null, 'bare-vps', null, allSpaces)).toBeNull();
    expect(resolveDirectSpaceFields(null, null, 'bare-vps', allSpaces)).toBeNull();

    // Observed remote agentSpace ('vps/s3') and any machine-qualified ref resolve directly, including cross-machine (X5)
    expect(resolveDirectSpaceFields('vps', 'vps/s3', null, allSpaces)).toBe(vpsThree);
    expect(resolveDirectSpaceFields('vps', null, 'vps/s3', allSpaces)).toBe(vpsThree);
    expect(resolveDirectSpaceFields(null, 'vps/s3', null, allSpaces)).toBe(vpsThree);
    expect(resolveDirectSpaceFields(null, null, 'vps/s3', allSpaces)).toBe(vpsThree);
    expect(resolveDirectSpaceFields('vps', 'other/s3', null, allSpaces)).toBe(otherThree);

    // When both agentSpace and spaceLabel resolve to DIFFERENT spaces, agentSpace wins over spaceLabel (X7)
    expect(resolveDirectSpaceFields('vps', 'vps/s1', 's3', allSpaces)).toBe(vpsOne);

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

    // Unmatched agentSpace falls through to valid same-machine bare spaceLabel
    expect(resolveDirectSpaceFields('vps', 'vps/missing', 's3', allSpaces)).toBe(vpsThree);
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
    expect(workingDraft.body.rootPlanetId).toBe('planet:t1');
    expect(workingDraft.body.placedMachineId).toBe('local:');
  });

  test('E3 T3 & T4.7: createDraftFromTerminal pins live branch and every precedence chain (label, title, software, paneId, focused, cwd), and resolveParentAddress rejects both self-parent forms', () => {
    const baseAgent: RawAgent = {
      address: 't1',
      pane: 'agent-pane',
      space: 'sp-1',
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

  test('H7: agents()-only body carries null for every field agents() does not report (table-driven)', () => {
    const ALWAYS_NULL_ON_AGENT_FALLBACK: readonly (keyof Body)[] = [
      // Terminal/report-only fields never reported by agents()
      'modelName',
      'modelSource',
      'currentTask',
      'blockedKind',
      'blockedRequest',
      // Unobserved makeBody fields
      'ownSpaceName',
      'parentId',
      'modelSizeLabel',
      'account',
      'lastAction',
      'lastActionAtMs',
      'rateLabel',
      'intensity',
      'contextUsed',
      'contextCapacity',
      'workstationId',
      'cardKey',
      'cardNumber',
      'cardTitle',
      'factoryId',
    ];
    const NULL_WHEN_MINIMAL_AGENT: readonly (keyof Body)[] = [
      ...ALWAYS_NULL_ON_AGENT_FALLBACK,
      'paneId',
      'title',
      'software',
      'sinceMs',
      'sinceSource',
      'cwd',
      'branch',
    ];

    const richPane: RawPane = {
      pane: 'p-1',
      tab: 'tab-1',
      terminal: 't-agent',
      title: 'Pane Title',
      name: 'Pane Name',
      cwd: '/work/repo',
      branch: 'main',
      focused: true,
    };

    const cases: readonly {
      name: string;
      agent: RawAgent;
      pane: RawPane | undefined;
      nullFields: readonly (keyof Body)[];
      expectedLabel: string;
      expectedLabelKind: Body['labelKind'];
    }[] = [
      {
        name: 'minimal working agent without pane',
        agent: {
          address: 't-min-w',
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
        },
        pane: undefined,
        nullFields: NULL_WHEN_MINIMAL_AGENT,
        expectedLabel: 't-min-w',
        expectedLabelKind: 'address',
      },
      {
        name: 'minimal blocked agent without pane',
        agent: {
          address: 't-min-b',
          pane: null,
          space: null,
          tab: null,
          status: 'blocked',
          sinceMs: null,
          app: null,
          programName: null,
          title: null,
          paneName: null,
          pinned: false,
          focused: false,
        },
        pane: undefined,
        nullFields: NULL_WHEN_MINIMAL_AGENT,
        expectedLabel: 't-min-b',
        expectedLabelKind: 'address',
      },
      {
        name: 'blocked agent with rich pane still lacks terminal/report fields',
        agent: {
          address: 't-agent',
          pane: 'p-1',
          space: 'sp-1',
          tab: 'tab-1',
          status: 'blocked',
          sinceMs: NOW - 5_000,
          app: 'claude',
          programName: 'Claude Code',
          title: 'Agent Title',
          paneName: 'Agent Pane',
          pinned: true,
          focused: true,
        },
        pane: richPane,
        nullFields: ALWAYS_NULL_ON_AGENT_FALLBACK,
        expectedLabel: 'Agent Pane',
        expectedLabelKind: 'name',
      },
      {
        name: 'title-only agent falls back to title labelKind (never role)',
        agent: {
          address: 't-title',
          pane: null,
          space: 'sp-1',
          tab: null,
          status: 'done',
          sinceMs: NOW - 1_000,
          app: 'codex',
          programName: null,
          title: 'Session Task',
          paneName: null,
          pinned: false,
          focused: false,
        },
        pane: undefined,
        nullFields: ALWAYS_NULL_ON_AGENT_FALLBACK,
        expectedLabel: 'Session Task',
        expectedLabelKind: 'title',
      },
    ];

    for (const row of cases) {
      const draft = createDraftFromAgentFallback(row.agent, row.pane);
      for (const field of row.nullFields) {
        expect(draft.body[field], `${row.name}: body.${field}`).toBeNull();
      }
      expect(draft.parentAddress, `${row.name}: draft.parentAddress`).toBeNull();
      expect(draft.rawParent, `${row.name}: draft.rawParent`).toBeNull();
      expect(draft.spaceLabel, `${row.name}: draft.spaceLabel`).toBeNull();
      expect(draft.body.label, `${row.name}: body.label`).toBe(row.expectedLabel);
      expect(draft.body.labelKind, `${row.name}: body.labelKind`).toBe(row.expectedLabelKind);
    }
  });

  test('H7: terminal-backed body with no report carries null for every report and unreported field (table-driven)', () => {
    const REPORT_ONLY_FIELDS: readonly (keyof Body)[] = [
      'currentTask',
      'blockedKind',
      'blockedRequest',
    ];
    const UNREPORTED_WITHOUT_AGENT_OR_PANE: readonly (keyof Body)[] = [
      // Report-derived fields (report.app, report.title, report.msg, report.kind)
      'software',
      'title',
      'currentTask',
      'blockedKind',
      'blockedRequest',
      // Other unreported fields on a bare terminal
      'modelName',
      'modelSource',
      'paneId',
      'sinceMs',
      'sinceSource',
      'pinned',
      'focused',
      'cwd',
      'branch',
      // Unobserved makeBody fields
      'ownSpaceName',
      'parentId',
      'modelSizeLabel',
      'account',
      'lastAction',
      'lastActionAtMs',
      'rateLabel',
      'intensity',
      'contextUsed',
      'contextCapacity',
      'workstationId',
      'cardKey',
      'cardNumber',
      'cardTitle',
      'factoryId',
    ];

    const companionAgent: RawAgent = {
      address: 't-with-agent',
      pane: 'p-1',
      space: 'sp-1',
      tab: 'tab-1',
      status: 'blocked',
      sinceMs: NOW - 8_000,
      app: 'claude',
      programName: 'Claude Code',
      title: 'Agent Title',
      paneName: 'Agent Pane',
      pinned: false,
      focused: false,
    };
    const companionPane: RawPane = {
      pane: 'p-1',
      tab: 'tab-1',
      terminal: 't-with-agent',
      title: 'Pane Title',
      name: 'Pane Name',
      cwd: '/work/repo',
      branch: 'main',
      focused: true,
    };

    const cases: readonly {
      name: string;
      rawEntry: Record<string, unknown>;
      agent: RawAgent | undefined;
      pane: RawPane | undefined;
      nullFields: readonly (keyof Body)[];
      expectedUnread: boolean | null;
      expectedLabel: string;
      expectedLabelKind: Body['labelKind'];
    }[] = [
      {
        name: 'working terminal without report',
        rawEntry: { address: 't-norep-w', state: 'live', status: 'working' },
        agent: undefined,
        pane: undefined,
        nullFields: UNREPORTED_WITHOUT_AGENT_OR_PANE,
        expectedUnread: false,
        expectedLabel: 't-norep-w',
        expectedLabelKind: 'address',
      },
      {
        name: 'blocked terminal without report',
        rawEntry: { address: 't-norep-b', state: 'live', status: 'blocked' },
        agent: undefined,
        pane: undefined,
        nullFields: UNREPORTED_WITHOUT_AGENT_OR_PANE,
        expectedUnread: false,
        expectedLabel: 't-norep-b',
        expectedLabelKind: 'address',
      },
      {
        name: 'done terminal without report or agent',
        rawEntry: { address: 't-norep-d', state: 'live', status: 'done' },
        agent: undefined,
        pane: undefined,
        nullFields: UNREPORTED_WITHOUT_AGENT_OR_PANE,
        expectedUnread: null,
        expectedLabel: 't-norep-d',
        expectedLabelKind: 'address',
      },
      {
        name: 'blocked terminal without report paired with agent and pane keeps report-only fields null',
        rawEntry: { address: 't-with-agent', state: 'live', status: 'blocked' },
        agent: companionAgent,
        pane: companionPane,
        nullFields: [...REPORT_ONLY_FIELDS, 'modelName', 'modelSource'],
        expectedUnread: false,
        expectedLabel: 'Agent Pane',
        expectedLabelKind: 'name',
      },
    ];

    for (const row of cases) {
      const parsed = parseRawTerminal(row.rawEntry);
      expect(parsed, `${row.name}: parsed terminal`).not.toBeNull();
      if (parsed === null) continue;
      // Parser itself yields null for every report-sourced field when report is absent
      expect(parsed.app, `${row.name}: parsed.app`).toBeNull();
      expect(parsed.statusMessage, `${row.name}: parsed.statusMessage`).toBeNull();
      expect(parsed.blockedKind, `${row.name}: parsed.blockedKind`).toBeNull();

      const draft = createDraftFromTerminal(parsed, row.agent, row.pane);
      for (const field of row.nullFields) {
        expect(draft.body[field], `${row.name}: body.${field}`).toBeNull();
      }
      expect(draft.body.unreadCompletion, `${row.name}: body.unreadCompletion`).toBe(
        row.expectedUnread,
      );
      expect(draft.body.label, `${row.name}: body.label`).toBe(row.expectedLabel);
      expect(draft.body.labelKind, `${row.name}: body.labelKind`).toBe(row.expectedLabelKind);
    }
  });
});

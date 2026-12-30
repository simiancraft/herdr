import { describe, expect, test } from 'bun:test';
import {
  classifyTerminalInInput,
  parseRawAgent,
  parseRawTerminal,
} from '../../../../../src/mods/simian-space/model/live/parse.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import type {
  LiveInput,
  RawAgent,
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

describe('live record parsers and terminal pre-check', () => {
  test('parseRawTerminal reads report.msg, report.kind, report.app, labels, parent, status_ms, foreground.cwd, and separate foreground.argv', () => {
    const fromModTerminals = parseRawTerminal({
      address: 't1',
      state: 'live',
      status: 'working',
      status_ms: NOW - 360_000,
      title: 'shell prompt title',
      cwd: '/launch/dir',
      report: {
        app: 'claude-code',
        state: 'working',
        msg: 'Reviewing milestone 1 tests',
        title: 'Architect session',
      },
      labels: { 'herdr.space': 'sp-1', 'herdr.tab': 'tb-1' },
      argv: ['/bin/bash'],
      foreground: { argv: ['claude', '--model', 'claude-opus-4'], cwd: '/work/demo' },
    });

    const fromModBlocked = parseRawTerminal({
      address: 't2',
      state: 'live',
      status: 'blocked',
      report: {
        app: 'codex',
        state: 'blocked',
        kind: 'permission',
        msg: 'Allow running test suite?',
      },
      status_ms: NOW - 120_000,
      labels: { 'herdr.space': 'sp-1' },
    });

    const withoutMsg = parseRawTerminal({
      address: 't3',
      state: 'live',
      status: 'working',
      status_ms: NOW - 960_000,
      report: { app: 'codex', state: 'working' },
      labels: { 'herdr.space': 'sp-1' },
    });

    const fromModBlockedChild = parseRawTerminal({
      address: 't4',
      state: 'live',
      status: 'blocked',
      parent: 't1',
      status_ms: NOW - 60_000,
      report: {
        app: 'codex',
        state: 'blocked',
        kind: 'permission',
        msg: 'Allow?',
      },
      labels: { 'herdr.space': 'sp-1', 'herdr.tab': 'tb-2' },
    });

    expect(fromModTerminals).not.toBeNull();
    expect(fromModTerminals?.app).toBe('claude-code');
    expect(fromModTerminals?.spaceLabel).toBe('sp-1');
    expect(fromModTerminals?.cwd).toBe('/launch/dir');
    expect(fromModTerminals?.foregroundCwd).toBe('/work/demo');
    expect(fromModTerminals?.argv).toEqual(['/bin/bash']);
    expect(fromModTerminals?.foregroundArgv).toEqual(['claude', '--model', 'claude-opus-4']);

    expect(fromModBlocked).not.toBeNull();
    expect(withoutMsg).not.toBeNull();

    expect(fromModBlockedChild).not.toBeNull();
    expect(fromModBlockedChild?.blockedKind).toBe('permission');
    expect(fromModBlockedChild?.app).toBe('codex');
    expect(fromModBlockedChild?.parent).toBe('t1');
    expect(fromModBlockedChild?.spaceLabel).toBe('sp-1');

    const terminals = [fromModTerminals, fromModBlocked, withoutMsg, fromModBlockedChild].filter(
      (item): item is RawTerminal => item !== null,
    );
    const snap = buildLiveSnapshot(
      makeInput({
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Bridge', active: true })],
        terminals,
      }),
      NOW,
    );

    const p1 = snap.bodies.find((b) => b.address === 't1');
    const p2 = snap.bodies.find((b) => b.address === 't2');
    const p3 = snap.bodies.find((b) => b.address === 't3');
    const p4 = snap.bodies.find((b) => b.address === 't4');

    expect(p1?.currentTask).toBe('Reviewing milestone 1 tests');
    expect(p1?.title).toBe('Architect session');
    expect(p1?.software).toBe('claude-code');
    expect(p1?.systemId).toBe('sys:sp-1');
    expect(p1?.sinceMs).toBe(NOW - 360_000);
    expect(p1?.modelName).toBe('claude-opus-4');
    expect(p1?.modelSource).toBe('foreground-command');
    expect(p1?.cwd).toBe('/work/demo');

    expect(p2?.blockedRequest).toBe('Allow running test suite?');
    expect(p2?.blockedKind).toBe('permission');
    expect(p2?.currentTask).toBeNull();

    expect(p3?.currentTask).toBeNull();
    expect(p3?.blockedRequest).toBeNull();

    expect(p4?.role).toBe('moon');
    expect(p4?.parentId).toBe('planet:t1');
    expect(p4?.blockedKind).toBe('permission');
    expect(p4?.blockedRequest).toBe('Allow?');
    expect(p4?.software).toBe('codex');
    expect(p4?.systemId).toBe('sys:sp-1');
  });

  test('parseRawTerminal reads report.state, report.msg, and key=value array labels', () => {
    const parsed = parseRawTerminal({
      address: 't88',
      state: 'live',
      labels: ['other=1', 'herdr.space=sp-arr', 'herdr.tab=tab-arr'],
      report: {
        state: 'blocked',
        msg: 'Confirm schema migration',
        kind: 'question',
        app: 'codex',
      },
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.status).toBe('blocked');
    expect(parsed?.statusMessage).toBe('Confirm schema migration');
    expect(parsed?.spaceLabel).toBe('sp-arr');
  });

  test('Review 9 step 3: classifyTerminalInInput distinguishes live, finished, unrecognized-state, and not-listed and agrees with buildLiveSnapshot', () => {
    const input = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-a', name: 'Alpha', machine: null, active: true })],
      terminals: [
        makeTerminal({
          address: 't-live',
          state: 'live',
          status: 'working',
          spaceLabel: 'sp-a',
        }),
        makeTerminal({
          address: 't-finished',
          state: 'finished',
          status: 'working',
          spaceLabel: 'sp-a',
        }),
        makeTerminal({
          address: 't-unknown-state',
          state: 'unknown',
          status: 'working',
          spaceLabel: 'sp-a',
        }),
      ],
      agents: [
        makeAgent({ address: 't-live', space: 'sp-a', status: 'working' }),
        makeAgent({ address: 't-finished', space: 'sp-a', status: 'working' }),
        makeAgent({ address: 't-unknown-state', space: 'sp-a', status: 'working' }),
        makeAgent({ address: 't-fallback', space: 'sp-a', status: 'working' }),
      ],
    });
    const snap = buildLiveSnapshot(input, NOW);
    const bodyAddresses = new Set(snap.bodies.map((b) => b.address));

    expect(classifyTerminalInInput('t-live', input.terminals, input.agents)).toBe('live');
    expect(classifyTerminalInInput('t-finished', input.terminals, input.agents)).toBe('finished');
    expect(classifyTerminalInInput('t-unknown-state', input.terminals, input.agents)).toBe(
      'unrecognized-state',
    );
    expect(classifyTerminalInInput('t-fallback', input.terminals, input.agents)).toBe('live');
    expect(classifyTerminalInInput('t-absent', input.terminals, input.agents)).toBe('not-listed');

    // E2: an agent listed in agents() with an unrecognized terminal state stays visible on the map,
    // while classifyTerminalInInput still refuses actions with 'unrecognized-state'.
    expect(bodyAddresses.has('t-live')).toBe(true);
    expect(bodyAddresses.has('t-finished')).toBe(false);
    expect(bodyAddresses.has('t-unknown-state')).toBe(true);
    expect(bodyAddresses.has('t-fallback')).toBe(true);
    expect(bodyAddresses.has('t-absent')).toBe(false);

    // E2: parseRawTerminal trims state words (' live' -> 'live', ' finished ' -> 'finished'),
    // while case-mismatched or unfamiliar words parse to 'unknown'.
    expect(
      parseRawTerminal({ address: 't-trim-live', state: ' live', status: 'blocked' })?.state,
    ).toBe('live');
    expect(
      parseRawTerminal({ address: 't-trim-fin', state: ' finished ', status: 'working' })?.state,
    ).toBe('finished');
    expect(parseRawTerminal({ address: 't-case', state: 'Live', status: 'blocked' })?.state).toBe(
      'unknown',
    );
    expect(
      parseRawTerminal({ address: 't-start', state: 'starting', status: 'blocked' })?.state,
    ).toBe('unknown');

    // Review 9 step 4 (gap 3): duplicate terminals() entries follow first-entry-wins, matching buildLiveSnapshot
    const dupLiveFirst = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-a', name: 'Alpha', machine: null, active: true })],
      terminals: [
        makeTerminal({ address: 't-dup', state: 'live', status: 'working', spaceLabel: 'sp-a' }),
        makeTerminal({
          address: 't-dup',
          state: 'finished',
          status: 'working',
          spaceLabel: 'sp-a',
        }),
      ],
    });
    expect(classifyTerminalInInput('t-dup', dupLiveFirst.terminals, dupLiveFirst.agents)).toBe(
      'live',
    );
    expect(buildLiveSnapshot(dupLiveFirst, NOW).bodies.some((b) => b.address === 't-dup')).toBe(
      true,
    );

    const dupFinishedFirst = makeInput({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-a', name: 'Alpha', machine: null, active: true })],
      terminals: [
        makeTerminal({
          address: 't-dup',
          state: 'finished',
          status: 'working',
          spaceLabel: 'sp-a',
        }),
        makeTerminal({ address: 't-dup', state: 'live', status: 'working', spaceLabel: 'sp-a' }),
      ],
    });
    expect(
      classifyTerminalInInput('t-dup', dupFinishedFirst.terminals, dupFinishedFirst.agents),
    ).toBe('finished');
    expect(buildLiveSnapshot(dupFinishedFirst, NOW).bodies.some((b) => b.address === 't-dup')).toBe(
      false,
    );
  });

  test('Review 9 step 4 (M1, M5, gaps 1, 2, 4): parseRawAgent trims address, skips non-string or blank addresses, and rejects missing or blank status', () => {
    expect(parseRawAgent(null)).toBeNull();
    expect(parseRawAgent({ address: 7, status: 'working' })).toBeNull();
    expect(parseRawAgent({ address: null, status: 'working' })).toBeNull();
    expect(parseRawAgent({ address: '   ', status: 'working' })).toBeNull();
    expect(parseRawAgent({ status: 'working' })).toBeNull();
    expect(parseRawAgent({ address: 't9' })).toBeNull();
    expect(parseRawAgent({ address: 't9', status: undefined })).toBeNull();
    expect(parseRawAgent({ address: 't9', status: '   ' })).toBeNull();
    expect(parseRawAgent({ address: 't9', status: 42 })).toBeNull();

    expect(
      parseRawAgent({
        address: '  t9  ',
        pane: ' p9 ',
        space: ' sp-1 ',
        space_name: ' Alpha ',
        tab: ' tab-1 ',
        status: 'working',
        since: 1_760_000_000_000,
        app: ' claude ',
        program: { name: 'claude' },
        title: ' Runner ',
        pane_name: ' Lead ',
        pinned: true,
        focused: false,
      }),
    ).toEqual({
      address: 't9',
      pane: 'p9',
      space: 'sp-1',
      tab: 'tab-1',
      status: 'working',
      sinceMs: 1_760_000_000_000,
      app: 'claude',
      programName: 'claude',
      title: 'Runner',
      paneName: 'Lead',
      pinned: true,
      focused: false,
    });
  });

  test('E3 T3, H1 & H2: parseRawTerminal pins template, status precedence (plain status > report.state), reads app/msg only from report.app/report.msg (ignoring top-level agent/app and report.message), rejects non-string status values, blank cwd, and non-string argv; parseRawAgent pins strict boolean pinned/focused and finite since', () => {
    // 1. parseRawTerminal template, status precedence (plain status string > report.state),
    // and report.app / report.msg extraction
    const tAll = parseRawTerminal({
      address: 't1',
      state: 'live',
      template: '  architect  ',
      status: 'working',
      report: {
        state: 'blocked',
        app: 'report-app',
        msg: 'Confirm plan',
        message: 'ignored-legacy-message',
      },
      agent: 'ignored-entry-agent',
      app: 'ignored-entry-app',
      cwd: '',
      foreground: { cwd: '', argv: ['claude', 42, null, '--model', 'opus'] },
      argv: ['sh', undefined, 99, '-c'],
    });
    expect(tAll?.template).toBe('architect');
    expect(tAll?.status).toBe('working'); // plain status string beats report.state
    expect(tAll?.app).toBe('report-app');
    expect(tAll?.statusMessage).toBe('Confirm plan');
    expect(tAll?.cwd).toBeNull(); // blank cwd -> null
    expect(tAll?.foregroundCwd).toBeNull(); // blank foreground.cwd -> null
    expect(tAll?.argv).toEqual(['sh', '-c']); // non-string argv items dropped
    expect(tAll?.foregroundArgv).toEqual(['claude', '--model', 'opus']);

    // H1: non-string, non-null status (object, number, boolean, array) is NOT a status (parsed as missing)
    const nonStringStatusObj = parseRawTerminal({
      address: 't2',
      state: 'live',
      status: {
        state: 'done',
        app: 'ignored-obj-app',
        msg: 'ignored-msg',
        message: 'ignored-message',
        kind: 'permission',
        title: 'ignored-title',
        status_ms: NOW - 1_000,
      },
    });
    expect(nonStringStatusObj?.status).toBeNull();
    expect(nonStringStatusObj?.app).toBeNull();
    expect(nonStringStatusObj?.statusMessage).toBeNull();
    expect(nonStringStatusObj?.blockedKind).toBeNull();
    expect(nonStringStatusObj?.title).toBeNull();
    expect(nonStringStatusObj?.statusMs).toBeNull();

    // Non-string status values (number, boolean, array) also parse as status: null, producing no body
    for (const badStatus of [42, true, ['working'], { state: 'working' }]) {
      const parsed = parseRawTerminal({
        address: 't-nonstring',
        state: 'live',
        status: badStatus,
      });
      expect(parsed?.status).toBeNull();
    }

    // When status is an ignored object but report is present, report.state, report.app, and report.msg win
    const objStatusWithReport = parseRawTerminal({
      address: 't3',
      state: 'live',
      status: { state: 'done', app: 'ignored-obj-app' },
      report: { state: 'blocked', app: 'report-app', msg: 'Waiting on check' },
      agent: 'ignored-entry-agent',
      app: 'ignored-entry-app',
    });
    expect(objStatusWithReport?.status).toBe('blocked');
    expect(objStatusWithReport?.app).toBe('report-app');
    expect(objStatusWithReport?.statusMessage).toBe('Waiting on check');

    // H2: unconfirmed keys (top-level `agent`, top-level `app`, and `report.message`) are ignored
    const tIgnoredAgent = parseRawTerminal({
      address: 't4',
      state: 'live',
      status: 'working',
      agent: 'entry-agent',
    });
    expect(tIgnoredAgent?.app).toBeNull();

    const tIgnoredApp = parseRawTerminal({
      address: 't5',
      state: 'live',
      status: 'working',
      app: 'entry-app',
    });
    expect(tIgnoredApp?.app).toBeNull();

    const tIgnoredReportMessage = parseRawTerminal({
      address: 't5b',
      state: 'live',
      status: 'blocked',
      report: { state: 'blocked', message: 'Legacy report.message' },
      agent: 'entry-agent',
      app: 'entry-app',
    });
    expect(tIgnoredReportMessage?.app).toBeNull();
    expect(tIgnoredReportMessage?.statusMessage).toBeNull();

    // 2. parseRawAgent strict boolean pinned/focused (rejects truthy non-booleans) and finite since
    const strictAgent = parseRawAgent({
      address: 't6',
      status: 'working',
      pinned: 'yes',
      focused: 1,
      since: Number.NaN,
    });
    expect(strictAgent?.pinned).toBe(false);
    expect(strictAgent?.focused).toBe(false);
    expect(strictAgent?.sinceMs).toBeNull();

    const infSinceAgent = parseRawAgent({
      address: 't7',
      status: 'working',
      since: Number.POSITIVE_INFINITY,
    });
    expect(infSinceAgent?.sinceMs).toBeNull();
  });

  test('G4b: parseRawTerminal reads status time from top-level status_ms only, ignores the seven removed keys, and rejects non-finite or non-number values', () => {
    // Removed time keys carry finite numbers, top-level status_ms absent -> statusMs is null
    const allRemoved = parseRawTerminal({
      address: 't-removed',
      state: 'live',
      status: 'working',
      since_ms: NOW - 1_000,
      report: {
        state: 'working',
        status_ms: NOW - 2_000,
        since_ms: NOW - 3_000,
        since: NOW - 4_000,
      },
    });
    expect(allRemoved).not.toBeNull();
    expect(allRemoved?.statusMs).toBeNull();

    // Top-level finite status_ms parses cleanly
    const validMs = parseRawTerminal({
      address: 't-valid',
      state: 'live',
      status: 'working',
      status_ms: NOW - 12_345,
    });
    expect(validMs?.statusMs).toBe(NOW - 12_345);

    // Non-finite and non-number status_ms values stay rejected
    for (const bad of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      '12345',
      null,
      {},
    ]) {
      const parsed = parseRawTerminal({
        address: 't-bad',
        state: 'live',
        status: 'working',
        status_ms: bad,
      });
      expect(parsed?.statusMs).toBeNull();
    }
  });
});

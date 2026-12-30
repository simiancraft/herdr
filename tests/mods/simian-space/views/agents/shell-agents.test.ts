import { describe, expect, test } from 'bun:test';
import {
  AGENTS_UNSEEN_TOOLTIP,
  WORKING_TOTAL_TOOLTIP,
} from '../../../../../src/mods/simian-space/model/format/fleet.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import {
  eventsModePresentation,
  shellModePresentation,
} from '../../../../../src/mods/simian-space/model/mode.ts';
import type { SnapshotIndex } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  EventFilter,
  LiveInput,
  RawSpace,
  RawTerminal,
  SelectionTarget,
  SimianSpaceSnapshot,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  collectTooltips,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderAgentsTab } = await importMod<{
  renderAgentsTab: (props: {
    t: Record<string, string>;
    index: SnapshotIndex;
    selection: SelectionTarget;
    nowMs: number;
    handlers: { onClickAgentRow: () => void };
    canvasWidth: number;
    canvasHeight: number;
  }) => RecordedNode;
}>('views/agents/index.ts');
const { renderLeftRail } = await importMod<{
  renderLeftRail: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/rail.ts');
const { renderBottomBar } = await importMod<{
  renderBottomBar: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/bottom-bar.ts');
const { renderEventsTab } = await importMod<{
  renderEventsTab: (props: {
    t: Record<string, string>;
    index: SnapshotIndex;
    selection: SelectionTarget;
    filterKind: EventFilter;
    presentation: ReturnType<typeof eventsModePresentation>;
    nowMs: number;
    handlers: { onSelectEvent: () => void; onFilterEventKind: () => void };
    canvasWidth: number;
    canvasHeight: number;
  }) => RecordedNode;
}>('views/events/index.ts');

const NOW = 1_760_000_000_000;

const NOOP_AGENT_HANDLERS = {
  onClickAgentRow: () => {},
};

const NOOP_SHELL_HANDLERS = {
  onSelectTab: () => {},
  onSelectScan: () => {},
  onBack: () => {},
  onCrumbUniverse: () => {},
  onCrumbMachine: () => {},
  onCrumbSystem: () => {},
  onOpenNeedsYou: () => {},
  onOpenFactoryDecisions: () => {},
  onToggleDemo: () => {},
  onCloseOverlay: () => {},
  onPeerPrev: () => {},
  onPeerNext: () => {},
  onSelectFactory: () => {},
  onSelectReplayEvent: () => {},
  onReturnToLive: () => {},
  onToggleReducedMotion: () => {},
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

describe('Shell and Agents views call-site pins (Review 9 step 6)', () => {
  test('U5: Agents tab header uses singular "1 needs you" and plural "2 need you"', () => {
    const baseSpaces = [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })];

    const oneSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: baseSpaces,
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'BlockedOne',
            status: 'blocked',
            blockedKind: 'question',
            statusMessage: 'First question?',
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const oneRoot = renderAgentsTab({
      t: uiTokens(),
      index: indexSnapshot(oneSnap),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_AGENT_HANDLERS,
      canvasWidth: 1200,
      canvasHeight: 720,
    });
    expect(collectText(oneRoot).join(' ')).toContain('1 needs you');

    const twoSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: baseSpaces,
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'BlockedOne',
            status: 'blocked',
            blockedKind: 'question',
            statusMessage: 'First question?',
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't2',
            name: 'BlockedTwo',
            status: 'blocked',
            blockedKind: 'permission',
            statusMessage: 'Second question?',
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const twoRoot = renderAgentsTab({
      t: uiTokens(),
      index: indexSnapshot(twoSnap),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_AGENT_HANDLERS,
      canvasWidth: 1200,
      canvasHeight: 720,
    });
    const twoText = collectText(twoRoot).join(' ');
    expect(twoText).toContain('2 need you');
    expect(twoText).not.toContain('2 needs you');
  });

  test('U7: left rail Working total excludes unavailable-hosted working agents and carries its tooltip', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [
        makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true }),
        makeSpace({ id: 'ash/sp-2', name: 'AshSys', machine: 'ash' }),
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'OnlineWorker',
          status: 'working',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableOwnWorker',
          status: 'working',
          spaceLabel: 'sp-2',
        }),
        makeTerminal({
          address: 'ash/t3',
          name: 'UnavailableHostedHelper',
          parent: 't1',
          status: 'working',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderLeftRail({
      t: uiTokens(),
      snapshot: snap,
      index: indexSnapshot(snap),
      tab: 'universe',
      scale: 'all',
      scan: 'activity',
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: null,
      canGoBack: false,
      isOverlay: false,
      narrowWindow: false,
      inspectorOpen: false,
      factoryBoardConfigured: false,
      replayEventId: null,
      reducedMotion: true,
      modePresentation: shellModePresentation('live'),
      nowMs: NOW,
      handlers: NOOP_SHELL_HANDLERS,
    });

    const workingPill = findById(root, 'rail-working-total');
    expect(workingPill).not.toBeNull();
    expect(collectText(workingPill as RecordedNode)).toContain('1');
    expect(collectText(workingPill as RecordedNode)).not.toContain('3');
    expect(collectText(workingPill as RecordedNode)).not.toContain('2');
    expect(workingPill?.tooltipText).toBe(WORKING_TOTAL_TOOLTIP);
  });

  test('U16: Agents tab wide and compact rows pass placed system to describeBodyLocation with full tooltip', () => {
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
    const idx = indexSnapshot(snap);
    const runner = snap.bodies.find((b) => b.address === 'vps/t8');
    expect(runner).toBeDefined();
    const runnerId = runner?.id ?? '';

    const wideRoot = renderAgentsTab({
      t: uiTokens(),
      index: idx,
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_AGENT_HANDLERS,
      canvasWidth: 1280,
      canvasHeight: 720,
    });
    const wideLoc = findById(wideRoot, `agent-loc-wide-${runnerId}`);
    expect(wideLoc).not.toBeNull();
    expect(collectText(wideLoc as RecordedNode)).toContain('Alpha');
    expect(collectText(wideLoc as RecordedNode)).toContain('This computer · host: vps');
    expect(wideLoc?.tooltipText).toBe('This computer / Alpha · host: vps · vps/t8');

    const compactRoot = renderAgentsTab({
      t: uiTokens(),
      index: idx,
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_AGENT_HANDLERS,
      canvasWidth: 620,
      canvasHeight: 535,
    });
    const compactLoc = findById(compactRoot, `agent-loc-compact-${runnerId}`);
    expect(compactLoc).not.toBeNull();
    expect(collectText(compactLoc as RecordedNode)).toContain('Host vps · This computer / Alpha');
    expect(collectTooltips(compactRoot)).toContain('This computer / Alpha · host: vps · vps/t8');
  });

  test('U18: Agents tab NOW cell cleans bold on non-request currentTask while keeping blocked requests verbatim', () => {
    const rawRequest = 'Approve write to src/**/index.ts and **keep** `code`?';
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'Worker',
          status: 'working',
          statusMessage: '**Guard false positives.** Checking src/**/*.ts',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't2',
          name: 'Blocked',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: rawRequest,
          spaceLabel: 'sp-1',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderAgentsTab({
      t: uiTokens(),
      index: indexSnapshot(snap),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_AGENT_HANDLERS,
      canvasWidth: 1280,
      canvasHeight: 720,
    });
    const texts = collectText(root);
    expect(texts).toContain('Guard false positives. Checking src/**/*.ts');
    expect(texts).not.toContain('**Guard false positives.** Checking src/**/*.ts');
    expect(texts).toContain(`[permission] ${rawRequest}`);
  });

  test('X13: Agents tab row marks unavailable-hosted agent status badge as Last known', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 'ash/t1',
          name: 'UnavailableWorker',
          status: 'working',
          spaceLabel: 'sp-ash',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderAgentsTab({
      t: uiTokens(),
      index: indexSnapshot(snap),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_AGENT_HANDLERS,
      canvasWidth: 1280,
      canvasHeight: 720,
    });
    expect(collectText(root)).toContain('Last known');
  });

  test('X14 & X15: Events tab and bottom bar pips keep event title and detail verbatim via formatEventDisplay', () => {
    const rawTitle = '**Lead** checking `src/**/a.ts` and src/**/b.ts';
    const rawDetail = 'This computer / **Alpha** / `t1`';
    const snap: SimianSpaceSnapshot = {
      mode: 'live',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [],
      events: [
        {
          id: 'ev-1',
          atMs: NOW - 5_000,
          kind: 'transition',
          title: rawTitle,
          detail: rawDetail,
          bodyId: null,
          cardNumber: null,
          systemId: null,
        },
      ],
    };
    const idx = indexSnapshot(snap);

    // X14: Events tab renders title and detail verbatim
    const eventsRoot = renderEventsTab({
      t: uiTokens(),
      index: idx,
      selection: { kind: 'none' },
      filterKind: 'all',
      presentation: eventsModePresentation('live', { hasUnknownStatus: false }),
      nowMs: NOW,
      handlers: { onSelectEvent: () => {}, onFilterEventKind: () => {} },
      canvasWidth: 1200,
      canvasHeight: 720,
    });
    const eventTexts = collectText(eventsRoot);
    expect(eventTexts).toContain(rawTitle);
    expect(eventTexts).toContain(rawDetail);

    // X15: Bottom bar pip renders title verbatim in both label and tooltip
    const bottomRoot = renderBottomBar({
      t: uiTokens(),
      snapshot: snap,
      index: idx,
      tab: 'universe',
      scale: 'all',
      scan: 'activity',
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: null,
      canGoBack: false,
      isOverlay: false,
      narrowWindow: false,
      inspectorOpen: false,
      factoryBoardConfigured: false,
      replayEventId: null,
      reducedMotion: true,
      modePresentation: shellModePresentation('live'),
      nowMs: NOW,
      handlers: NOOP_SHELL_HANDLERS,
    });
    const pip = findById(bottomRoot, 'tl-pip-ev-1');
    expect(pip).not.toBeNull();
    expect(collectText(pip as RecordedNode)).toContain(rawTitle);
    expect(pip?.tooltipText).toContain(rawTitle);
  });

  test('Polish P5: compact Events rows show short terminal id beside state, title after it, and full title tooltip; wide rows omit extra id', () => {
    const sharedTitle = 'Long shared prefix for review pass #1 - worker';
    const sharedTitle2 = 'Long shared prefix for review pass #2 - verifier';
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'ready' },
      ],
      spaces: [
        makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true }),
        makeSpace({ id: 'ash/sp-2', name: 'Beta', machine: 'ash' }),
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't6qd',
          name: sharedTitle,
          status: 'working',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 'ash/t3',
          name: sharedTitle2,
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Continue?',
          spaceLabel: 'sp-2',
        }),
      ],
    };
    const baseSnap = buildLiveSnapshot(input, NOW);
    // Also add an event with no bodyId (e.g. demo/factory event) to pin omission of #ev-term
    const snap: SimianSpaceSnapshot = {
      ...baseSnap,
      events: [
        ...baseSnap.events,
        {
          id: 'ev-nobody',
          atMs: NOW - 1_000,
          kind: 'transition',
          title: 'Board refreshed',
          detail: 'Factory',
          bodyId: null,
          cardNumber: null,
          systemId: null,
        },
      ],
    };
    const idx = indexSnapshot(snap);
    const presentation = eventsModePresentation('live', { hasUnknownStatus: false });
    const handlers = { onSelectEvent: () => {}, onFilterEventKind: () => {} };

    // 1. Compact width (650 window -> canvasWidth 454; also test exact 899 boundary)
    const compactRoot = renderEventsTab({
      t: uiTokens(),
      index: idx,
      selection: { kind: 'none' },
      filterKind: 'all',
      presentation,
      nowMs: NOW,
      handlers,
      canvasWidth: 454,
      canvasHeight: 535,
    });

    const rowLocal = findById(compactRoot, 'ev-row-live-ev-planet:t6qd');
    const termLocal = findById(compactRoot, 'ev-term-live-ev-planet:t6qd');
    expect(rowLocal).not.toBeNull();
    expect(termLocal).not.toBeNull();
    expect(collectText(termLocal as RecordedNode)).toEqual(['t6qd']);
    expect(rowLocal?.tooltipText).toBe(sharedTitle);
    // Verify order inside header: state badge -> short terminal id -> title
    const localTexts = collectText(rowLocal as RecordedNode);
    const idxBadge = localTexts.indexOf('Working');
    const idxTerm = localTexts.indexOf('t6qd');
    const idxTitle = localTexts.indexOf(sharedTitle);
    expect(idxBadge).toBeGreaterThanOrEqual(0);
    expect(idxTerm).toBeGreaterThan(idxBadge);
    expect(idxTitle).toBeGreaterThan(idxTerm);
    // G2: live event with detail: null formats its location where drawn
    expect(localTexts).toContain('This computer / Alpha / t6qd');

    const rowRemote = findById(compactRoot, 'ev-row-live-ev-planet:ash/t3');
    const termRemote = findById(compactRoot, 'ev-term-live-ev-planet:ash/t3');
    expect(rowRemote).not.toBeNull();
    expect(termRemote).not.toBeNull();
    expect(collectText(termRemote as RecordedNode)).toEqual(['t3']);
    expect(rowRemote?.tooltipText).toBe(sharedTitle2);

    // Event without bodyId has no terminal id chip
    expect(findById(compactRoot, 'ev-term-ev-nobody')).toBeNull();
    expect(findById(compactRoot, 'ev-row-ev-nobody')?.tooltipText).toBe('Board refreshed');

    // Exact breakpoint boundary: 899 is compact (shows #ev-term), 900 is wide (omits #ev-term)
    const boundaryCompact = renderEventsTab({
      t: uiTokens(),
      index: idx,
      selection: { kind: 'none' },
      filterKind: 'all',
      presentation,
      nowMs: NOW,
      handlers,
      canvasWidth: 899,
      canvasHeight: 720,
    });
    expect(findById(boundaryCompact, 'ev-term-live-ev-planet:t6qd')).not.toBeNull();

    const wideRoot = renderEventsTab({
      t: uiTokens(),
      index: idx,
      selection: { kind: 'none' },
      filterKind: 'all',
      presentation,
      nowMs: NOW,
      handlers,
      canvasWidth: 900,
      canvasHeight: 720,
    });
    expect(findById(wideRoot, 'ev-term-live-ev-planet:t6qd')).toBeNull();
    expect(findById(wideRoot, 'ev-term-live-ev-planet:ash/t3')).toBeNull();
    expect(findById(wideRoot, 'ev-row-live-ev-planet:t6qd')?.tooltipText).toBe(sharedTitle);
  });

  test('E6: Agents tab draws N unseen with tooltip between needs-you and pinned (wide keeps Context note, compact omits it, zero prints 0 unseen) and orders working above unseen completions newest-first', () => {
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', active: true })],
      panes: [],
      agents: [
        {
          address: 't-blk',
          pane: 'p1',
          space: 'sp-1',
          tab: 'tab-1',
          status: 'blocked',
          sinceMs: NOW - 10_000,
          app: 'claude',
          programName: 'claude',
          title: null,
          paneName: 'BlockedOne',
          pinned: false,
          focused: false,
        },
        {
          address: 't-unseen-old',
          pane: 'p2',
          space: 'sp-1',
          tab: 'tab-1',
          status: 'done',
          sinceMs: NOW - 500_000,
          app: 'claude',
          programName: 'claude',
          title: null,
          paneName: 'UnseenOld',
          pinned: false,
          focused: false,
        },
        {
          address: 't-unseen-new',
          pane: 'p3',
          space: 'sp-1',
          tab: 'tab-1',
          status: 'done',
          sinceMs: NOW - 20_000,
          app: 'claude',
          programName: 'claude',
          title: null,
          paneName: 'UnseenNew',
          pinned: true,
          focused: false,
        },
        {
          address: 't-work',
          pane: 'p4',
          space: 'sp-1',
          tab: 'tab-1',
          status: 'working',
          sinceMs: NOW - 5_000,
          app: 'claude',
          programName: 'claude',
          title: null,
          paneName: 'ActiveWorker',
          pinned: false,
          focused: false,
        },
      ],
      terminals: [
        makeTerminal({
          address: 't-blk',
          name: 'BlockedOne',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Approve?',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't-unseen-old',
          name: 'UnseenOld',
          status: 'done',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't-unseen-new',
          name: 'UnseenNew',
          status: 'done',
          spaceLabel: 'sp-1',
        }),
        // Paneless done: unreadCompletion is null -> sorts in unseen/unreported tier, NOT counted in N unseen
        makeTerminal({
          address: 't-unreported',
          name: 'UnreportedDone',
          status: 'done',
          statusMs: NOW - 100_000,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't-work',
          name: 'ActiveWorker',
          status: 'working',
          spaceLabel: 'sp-1',
        }),
      ],
    };

    const snap = buildLiveSnapshot(input, NOW);
    const idx = indexSnapshot(snap);

    // Wide render: 5 total · 1 needs you · 2 unseen · 1 pinned · Context not reported
    const wideRoot = renderAgentsTab({
      t: uiTokens(),
      index: idx,
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_AGENT_HANDLERS,
      canvasWidth: 1280,
      canvasHeight: 720,
    });
    const wideSummary = findById(wideRoot, 'agents-summary');
    const wideUnseen = findById(wideRoot, 'agents-summary-unseen');
    expect(wideSummary).not.toBeNull();
    expect(wideUnseen).not.toBeNull();
    expect(collectText(wideSummary as RecordedNode)).toEqual([
      '5 total · 1 needs you',
      '·',
      '2 unseen',
      '·',
      '1 pinned · Context not reported',
    ]);
    expect(wideUnseen?.tooltipText).toBe(AGENTS_UNSEEN_TOOLTIP);

    // Verify rendered list row order: pinned UnseenNew -> BlockedOne -> ActiveWorker -> UnreportedDone (newer) -> UnseenOld
    const listText = collectText(findById(wideRoot, 'agents-list') as RecordedNode);
    expect(listText.indexOf('UnseenNew')).toBeLessThan(listText.indexOf('BlockedOne'));
    expect(listText.indexOf('BlockedOne')).toBeLessThan(listText.indexOf('ActiveWorker'));
    expect(listText.indexOf('ActiveWorker')).toBeLessThan(listText.indexOf('UnreportedDone'));
    expect(listText.indexOf('UnreportedDone')).toBeLessThan(listText.indexOf('UnseenOld'));
    expect(listText).toContain('Finished');

    // Compact render: keeps '2 unseen' with tooltip, omits 'Context not reported'
    const compactRoot = renderAgentsTab({
      t: uiTokens(),
      index: idx,
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_AGENT_HANDLERS,
      canvasWidth: 760,
      canvasHeight: 720,
    });
    const compactSummary = findById(compactRoot, 'agents-summary');
    const compactUnseen = findById(compactRoot, 'agents-summary-unseen');
    expect(collectText(compactSummary as RecordedNode)).toEqual([
      '5 total · 1 needs you',
      '·',
      '2 unseen',
      '·',
      '1 pinned',
    ]);
    expect(compactUnseen?.tooltipText).toBe(AGENTS_UNSEEN_TOOLTIP);

    // Zero unseen: still prints '0 unseen' with tooltip
    const zeroSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', active: true })],
        panes: [],
        agents: [],
        terminals: [
          makeTerminal({
            address: 't-only',
            name: 'SoloWorker',
            status: 'working',
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const zeroRoot = renderAgentsTab({
      t: uiTokens(),
      index: indexSnapshot(zeroSnap),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: NOOP_AGENT_HANDLERS,
      canvasWidth: 1280,
      canvasHeight: 720,
    });
    expect(collectText(findById(zeroRoot, 'agents-summary') as RecordedNode)).toEqual([
      '1 total · 0 need you',
      '·',
      '0 unseen',
      '·',
      '0 pinned · Context not reported',
    ]);
    expect(findById(zeroRoot, 'agents-summary-unseen')?.tooltipText).toBe(AGENTS_UNSEEN_TOOLTIP);
  });

  test('H3: left rail reads index.hasUnknownStatus and runs resolveColdStartSystem only when tab=universe and scale=all', () => {
    const snap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', active: true })],
        panes: [],
        agents: [],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'Worker',
            status: 'working',
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const idx = indexSnapshot(snap);
    expect(idx.hasUnknownStatus).toBe(false);

    // 1. Throwing proxy on snapshot.systems proves resolveColdStartSystem is skipped whenever the card is not drawn
    const systemsGuardSnap = new Proxy(snap, {
      get(target, prop, receiver) {
        if (prop === 'systems') {
          throw new Error(
            'resolveColdStartSystem must not read snapshot.systems when card is not drawn',
          );
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const baseProps = {
      t: uiTokens(),
      snapshot: snap,
      index: idx,
      tab: 'universe' as const,
      scale: 'all' as const,
      scan: 'activity' as const,
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: null,
      canGoBack: false,
      isOverlay: false,
      narrowWindow: false,
      inspectorOpen: false,
      factoryBoardConfigured: false,
      replayEventId: null,
      reducedMotion: true,
      modePresentation: shellModePresentation('live'),
      nowMs: NOW,
      handlers: NOOP_SHELL_HANDLERS,
    };
    for (const combo of [
      { tab: 'universe' as const, scale: 'galaxy' as const },
      { tab: 'universe' as const, scale: 'system' as const },
      { tab: 'factories' as const, scale: 'all' as const },
      { tab: 'agents' as const, scale: 'all' as const },
      { tab: 'events' as const, scale: 'all' as const },
    ]) {
      const root = renderLeftRail({
        ...baseProps,
        snapshot: systemsGuardSnap,
        tab: combo.tab,
        scale: combo.scale,
      });
      expect(findById(root, 'current-system')).toBeNull();
    }

    // When tab=universe and scale=all, the cold-start card IS drawn
    const allRoot = renderLeftRail({
      ...baseProps,
      tab: 'universe',
      scale: 'all',
    });
    expect(findById(allRoot, 'current-system')).not.toBeNull();

    // 2. Rail legend reads index.hasUnknownStatus instead of rescanning snapshot.bodies
    const noUnknownRoot = renderLeftRail({
      ...baseProps,
      index: { ...idx, hasUnknownStatus: false },
      tab: 'universe',
      scale: 'system',
    });
    expect(collectText(noUnknownRoot)).not.toContain('? Unknown status');

    const withUnknownRoot = renderLeftRail({
      ...baseProps,
      index: { ...idx, hasUnknownStatus: true },
      tab: 'universe',
      scale: 'system',
    });
    expect(collectText(withUnknownRoot)).toContain('? Unknown status');
  });

  test('H12 (B14 & B5): left rail uses "cards" not "work orders" and "Board updated" not "Changed"', async () => {
    const { buildDemoSnapshot } = await import(
      '../../../../../src/mods/simian-space/model/demo.ts'
    );
    const demoSnap = buildDemoSnapshot(NOW);
    const root = renderLeftRail({
      t: uiTokens(),
      snapshot: demoSnap,
      index: indexSnapshot(demoSnap),
      tab: 'factories',
      scale: 'all',
      scan: 'activity',
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: demoSnap.factories[0]?.id ?? null,
      canGoBack: false,
      isOverlay: false,
      narrowWindow: false,
      inspectorOpen: false,
      factoryBoardConfigured: true,
      replayEventId: null,
      reducedMotion: true,
      modePresentation: shellModePresentation('demo'),
      nowMs: NOW,
      handlers: NOOP_SHELL_HANDLERS,
    });
    const navFactories = findById(root, 'nav-factories');
    expect(navFactories?.tooltipText).toContain('cards');
    expect(navFactories?.tooltipText).not.toContain('work orders');
    const texts = collectText(root);
    expect(texts).toContain('Board updated');
    expect(texts).not.toContain('Changed');
  });

  test('H13 (B5): Factory left rail keeps identity, repo, Refreshed, Board updated, Not reported, puts source in board hover, and keeps exceptions in header only', async () => {
    const { buildDemoSnapshot } = await import(
      '../../../../../src/mods/simian-space/model/demo.ts'
    );
    const demoSnap = buildDemoSnapshot(NOW);
    const fac0 = demoSnap.factories[0];
    expect(fac0).toBeDefined();
    if (!fac0) return;
    const liveFac = {
      ...fac0,
      sourceLabel: 'GitHub Projects v2',
      lineState: 'unknown' as const,
      workforceOccupied: null,
      workforceCapacity: null,
      discrepancyCount: 3,
    };
    const snap = { ...demoSnap, factories: [liveFac] };
    const root = renderLeftRail({
      t: uiTokens(),
      snapshot: snap,
      index: indexSnapshot(snap),
      tab: 'factories',
      scale: 'all',
      scan: 'activity',
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: liveFac.id,
      canGoBack: false,
      isOverlay: false,
      narrowWindow: false,
      inspectorOpen: false,
      factoryBoardConfigured: true,
      replayEventId: null,
      reducedMotion: true,
      modePresentation: shellModePresentation('live'),
      nowMs: NOW,
      handlers: NOOP_SHELL_HANDLERS,
    });
    const facRow = findById(root, `rail-fac-${liveFac.id}`);
    expect(facRow).not.toBeNull();
    expect(facRow?.tooltipText).toContain('GitHub Projects v2');
    const text = collectText(root).join(' ');
    expect(text).toContain(liveFac.name);
    expect(text).toContain(liveFac.repository);
    expect(text).toContain('Refreshed');
    expect(text).toContain('Board updated');
    expect(text).toContain('Not reported: line state, workforce');
    expect(text.toLowerCase()).not.toContain('discrepanc');
    expect(text.toLowerCase()).not.toContain('unclassified');
  });

  test('H13 (B16): top bar anchors scan cluster independently of breadcrumbs, reserves Decisions slot without invisible hit target, and keeps button centers equal before and after refresh', async () => {
    const { renderTopBar } = await importMod<{
      renderTopBar: (props: Record<string, unknown>) => RecordedNode;
    }>('views/shell/top-bar.ts');
    const { buildDemoSnapshot } = await import(
      '../../../../../src/mods/simian-space/model/demo.ts'
    );
    const demoSnap = buildDemoSnapshot(NOW);
    const emptySnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [
          {
            id: 'sp-1',
            name: 'Short',
            named: true,
            folder: null,
            machine: null,
            branch: null,
            active: true,
          },
        ],
        agents: [],
        panes: [],
        terminals: [],
      },
      NOW,
    );
    const refreshedSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [
          {
            id: 'sp-1',
            name: 'ExtremelyLongWorkspaceSystemNameThatShouldTruncateFirstBeforeMovingControls',
            named: true,
            folder: null,
            machine: null,
            branch: null,
            active: true,
          },
        ],
        agents: [],
        panes: [],
        terminals: Array.from({ length: 12 }, (_, i) =>
          makeTerminal({
            address: `t${i}`,
            name: `BlockedAgentWithLongDisplayName-${i}`,
            status: 'blocked',
            statusMessage: 'Confirm?',
            blockedKind: 'permission',
            spaceLabel: 'sp-1',
          }),
        ),
      },
      NOW,
    );
    const fac0 = demoSnap.factories[0];
    expect(fac0).toBeDefined();
    if (!fac0) return;
    const loadedSnap = { ...refreshedSnap, factories: [{ ...fac0, decisionCount: 14 }] };

    const makeTopBarProps = (
      snap: typeof emptySnap,
      narrowWindow: boolean,
      scale: 'all' | 'system' = 'system',
    ) => ({
      t: uiTokens(),
      snapshot: snap,
      index: indexSnapshot(snap),
      tab: 'universe' as const,
      scale,
      scan: 'activity' as const,
      machineId: snap.machines[0]?.id ?? null,
      systemId: snap.systems[0]?.id ?? null,
      planetId: null,
      factoryId: snap.factories[0]?.id ?? null,
      canGoBack: true,
      isOverlay: false,
      narrowWindow,
      inspectorOpen: false,
      factoryBoardConfigured: snap.factories.length > 0,
      replayEventId: null,
      reducedMotion: true,
      modePresentation: shellModePresentation('live'),
      nowMs: NOW,
      handlers: NOOP_SHELL_HANDLERS,
    });

    for (const narrow of [false, true]) {
      const before = renderTopBar(makeTopBarProps(emptySnap, narrow));
      const after = renderTopBar(makeTopBarProps(loadedSnap, narrow));

      // 1. Left cluster flexes & clips so crumbs shorten first; scan cluster is flex_none
      const leftBefore = before.childNodes[0] as RecordedNode;
      const scanBefore = findById(before, 'top-scan-cluster') as RecordedNode;
      const scanAfter = findById(after, 'top-scan-cluster') as RecordedNode;
      expect(scanBefore).not.toBeNull();
      expect(scanAfter).not.toBeNull();
      expect(leftBefore.calls.some((c) => c.method === 'flex_1')).toBe(true);
      expect(scanBefore.calls.some((c) => c.method === 'flex_none')).toBe(true);

      // 2. Before refresh (no board): Decisions slot is reserved with matching width and NO hit target
      expect(findById(before, 'top-factory-decisions')).toBeNull();
      const rightBefore = before.childNodes[before.childNodes.length - 1] as RecordedNode;
      const rightAfter = after.childNodes[after.childNodes.length - 1] as RecordedNode;
      expect(rightBefore.childNodes.length).toBe(rightAfter.childNodes.length);
      const spacerSlot = rightBefore.childNodes[1] as RecordedNode;
      const decisionsBtn = rightAfter.childNodes[1] as RecordedNode;
      expect(decisionsBtn.idName).toBe('top-factory-decisions');
      expect(spacerSlot.idName).toBeNull();
      expect(spacerSlot.onClick).toBeNull();
      expect(spacerSlot.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
      expect(lastCallArg(spacerSlot, 'w')).toBe(lastCallArg(decisionsBtn, 'w'));

      // 3. Button widths and computed horizontal centers before and after refresh are strictly equal
      const viewportW = narrow ? 650 : 1280;
      const rightGap = 8;
      const barPad = 14;
      const barGap = 12;
      const scanW = 156;
      const computeCenters = (rightCluster: RecordedNode) => {
        const widths = rightCluster.childNodes.map((n) => lastCallArg(n, 'w') as number);
        const totalRightW =
          widths.reduce((a, b) => a + b, 0) + rightGap * Math.max(0, widths.length - 1);
        const rightStart = viewportW - barPad - totalRightW;
        let x = rightStart;
        const rightCenters: number[] = [];
        for (const w of widths) {
          rightCenters.push(x + w / 2);
          x += w + rightGap;
        }
        const scanCenter = rightStart - barGap - scanW / 2;
        return { scanCenter, rightCenters, widths };
      };
      const beforeCenters = computeCenters(rightBefore);
      const afterCenters = computeCenters(rightAfter);
      expect(beforeCenters.widths).toEqual(afterCenters.widths);
      expect(beforeCenters.scanCenter).toBe(afterCenters.scanCenter);
      expect(beforeCenters.rightCenters).toEqual(afterCenters.rightCenters);
    }
  });
});

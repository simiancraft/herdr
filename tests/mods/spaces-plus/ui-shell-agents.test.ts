import { describe, expect, test } from 'bun:test';
import { WORKING_TOTAL_TOOLTIP } from '../../../src/mods/spaces-plus/model/format.ts';
import { buildLiveSnapshot } from '../../../src/mods/spaces-plus/model/live.ts';
import {
  eventsModePresentation,
  shellModePresentation,
} from '../../../src/mods/spaces-plus/model/mode.ts';
import { indexSnapshot, type SnapshotIndex } from '../../../src/mods/spaces-plus/model/select.ts';
import type {
  EventFilter,
  LiveInput,
  RawSpace,
  RawTerminal,
  SelectionTarget,
  SpacesPlusSnapshot,
} from '../../../src/mods/spaces-plus/model/types.ts';
import {
  collectText,
  collectTooltips,
  findById,
  importMod,
  installKitStandin,
  type RecordedNode,
} from './kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/theme.ts');
const { renderAgentsTab } = await importMod<{
  renderAgentsTab: (
    t: Record<string, string>,
    index: SnapshotIndex,
    selection: SelectionTarget,
    nowMs: number,
    handlers: { onClickAgentRow: () => void },
    canvasWidth: number,
    canvasHeight: number,
  ) => RecordedNode;
}>('ui/agents.ts');
const { renderLeftRail, renderBottomBar } = await importMod<{
  renderLeftRail: (props: Record<string, unknown>) => RecordedNode;
  renderBottomBar: (props: Record<string, unknown>) => RecordedNode;
}>('ui/shell.ts');
const { renderEventsTab } = await importMod<{
  renderEventsTab: (
    t: Record<string, string>,
    index: SnapshotIndex,
    selection: SelectionTarget,
    eventFilter: EventFilter,
    presentation: ReturnType<typeof eventsModePresentation>,
    nowMs: number,
    handlers: { onSelectEvent: () => void; onFilterEventKind: () => void },
    canvasHeight: number,
  ) => RecordedNode;
}>('ui/events.ts');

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
    tabLabel: null,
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
    const oneRoot = renderAgentsTab(
      uiTokens(),
      indexSnapshot(oneSnap),
      { kind: 'none' },
      NOW,
      NOOP_AGENT_HANDLERS,
      1200,
      720,
    );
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
    const twoRoot = renderAgentsTab(
      uiTokens(),
      indexSnapshot(twoSnap),
      { kind: 'none' },
      NOW,
      NOOP_AGENT_HANDLERS,
      1200,
      720,
    );
    const twoText = collectText(twoRoot).join(' ');
    expect(twoText).toContain('2 need you');
    expect(twoText).not.toContain('2 needs you');
  });

  test('U7: left rail Working total excludes offline-hosted working agents and carries its tooltip', () => {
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
          name: 'OfflineOwnWorker',
          status: 'working',
          spaceLabel: 'sp-2',
        }),
        makeTerminal({
          address: 'ash/t3',
          name: 'OfflineHostedHelper',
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

    const wideRoot = renderAgentsTab(
      uiTokens(),
      idx,
      { kind: 'none' },
      NOW,
      NOOP_AGENT_HANDLERS,
      1280,
      720,
    );
    const wideLoc = findById(wideRoot, `agent-loc-wide-${runnerId}`);
    expect(wideLoc).not.toBeNull();
    expect(collectText(wideLoc as RecordedNode)).toContain('Alpha');
    expect(collectText(wideLoc as RecordedNode)).toContain('This computer · host: vps');
    expect(wideLoc?.tooltipText).toBe('This computer / Alpha · host: vps · vps/t8');

    const compactRoot = renderAgentsTab(
      uiTokens(),
      idx,
      { kind: 'none' },
      NOW,
      NOOP_AGENT_HANDLERS,
      620,
      535,
    );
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
    const root = renderAgentsTab(
      uiTokens(),
      indexSnapshot(snap),
      { kind: 'none' },
      NOW,
      NOOP_AGENT_HANDLERS,
      1280,
      720,
    );
    const texts = collectText(root);
    expect(texts).toContain('Guard false positives. Checking src/**/*.ts');
    expect(texts).not.toContain('**Guard false positives.** Checking src/**/*.ts');
    expect(texts).toContain(`[permission] ${rawRequest}`);
  });

  test('X13: Agents tab row marks offline-hosted agent status badge as Last known', () => {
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
          name: 'OfflineWorker',
          status: 'working',
          spaceLabel: 'sp-ash',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderAgentsTab(
      uiTokens(),
      indexSnapshot(snap),
      { kind: 'none' },
      NOW,
      NOOP_AGENT_HANDLERS,
      1280,
      720,
    );
    expect(collectText(root)).toContain('Last known');
  });

  test('X14 & X15: Events tab and bottom bar pips keep event title and detail verbatim via formatEventDisplay', () => {
    const rawTitle = '**Lead** checking `src/**/a.ts` and src/**/b.ts';
    const rawDetail = 'This computer / **Alpha** / `t1`';
    const snap: SpacesPlusSnapshot = {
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
    const eventsRoot = renderEventsTab(
      uiTokens(),
      idx,
      { kind: 'none' },
      'all',
      eventsModePresentation('live', { hasUnknownStatus: false }),
      NOW,
      { onSelectEvent: () => {}, onFilterEventKind: () => {} },
      720,
    );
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
});

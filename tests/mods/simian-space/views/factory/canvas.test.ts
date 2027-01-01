/**
 * Behavioral UI tests for the Factory canvas (`views/factory/index.ts`,
 * `views/factory/stations/phase-block.ts`, `views/factory/stations/inline-glyphs.ts`,
 * `views/factory/layout.ts`, `views/inspector/subjects/decisions.ts`):
 * - Unavailable vs Empty station text and faint hairline outline on empty chips
 * - Board-only header total and hover tooltip
 * - Pause banner rendered above the diagram while keeping recorded station placements
 * - A mark for each of the six kinds, and flagged/discrepancy card color precedence
 * - `"Placed"` wording (never `"waiting since"`) across station queue, card, and decisions views
 */

import { describe, expect, test } from 'bun:test';
import {
  attentionTerminalAction,
  bodyActions,
  externalUrlAction,
} from '../../../../../src/mods/simian-space/model/actions.ts';
import { BURNDOWN_BLUEPRINT } from '../../../../../src/mods/simian-space/model/blueprint.data.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { buildFactorySnapshot } from '../../../../../src/mods/simian-space/model/factory/snapshot.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import { eventsModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Body,
  Card,
  Factory,
  IssueKind,
  SimianSpaceSnapshot,
  Station,
} from '../../../../../src/mods/simian-space/model/types.ts';
import { findNodes, hasCall } from '../../../../drawn-tree.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeInputState,
  type RecordedNode,
  signsOf,
} from '../../kit-standin.ts';

await installKitStandin();

const { div } = await import('gpui-kit');

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
/** The color of the kind: of its drawing, or of the ring where the kind is unknown. */
const markColor = (slot: RecordedNode): unknown => {
  const mark = slot.childNodes[0] as RecordedNode;
  return mark.kind === 'svg'
    ? lastCallArg(mark, 'text_color')
    : lastCallArg(mark.childNodes[0] as RecordedNode, 'border_color');
};

const { renderFactoryCanvas } = await importMod<{
  renderFactoryCanvas: (props: Record<string, unknown>) => RecordedNode;
}>('views/factory/index.ts');
const { renderInlineCardGlyphs } = await importMod<{
  renderInlineCardGlyphs: (
    t: Record<string, string>,
    factoryId: string,
    stationId: string,
    shown: readonly Card[],
    remainder: number,
    opts: Record<string, unknown>,
  ) => RecordedNode;
}>('views/factory/stations/inline-glyphs.ts');
const { renderStationInspector } = await importMod<{
  renderStationInspector: (
    props: Record<string, unknown>,
    factory: Factory,
    factoryIndex: unknown,
    station: Station | null,
    allLaneCards: readonly Card[],
    isUnclassified: boolean,
  ) => RecordedNode;
}>('views/inspector/subjects/station.ts');
const { renderCardInspector } = await importMod<{
  renderCardInspector: (
    props: Record<string, unknown>,
    factory: Factory,
    factoryIndex: unknown,
    card: Card,
    fromStation: Station | null,
  ) => RecordedNode;
}>('views/inspector/subjects/card.ts');
const { renderDecisionsInspector } = await importMod<{
  renderDecisionsInspector: (
    props: Record<string, unknown>,
    factory: Factory,
    stations: readonly Station[],
  ) => RecordedNode;
}>('views/inspector/subjects/decisions.ts');

const NOW = 1_760_000_000_000;

const NOOP_FACTORY_HANDLERS = {
  onTogglePhase: () => {},
  onFocusPhase: () => {},
  onSelectBranch: () => {},
  onSelectStation: () => {},
  onSelectIssue: () => {},
  onSelectUnclassified: () => {},
  onClearFamily: () => {},
  onRefreshBoard: () => {},
};

const NOOP_INSP_HANDLERS = {
  onCloseInspector: () => {},
  onZoomMachine: () => {},
  onZoomSystem: () => {},
  onZoomPlanet: () => {},
  onSelectPlanet: () => {},
  onSelectExchange: () => {},
  onSelectWorkstation: () => {},
  onSelectStation: () => {},
  onSelectIssue: () => {},
  onFollowStationExit: () => {},
  onStepStationExits: () => {},
  onShowFamily: () => {},
  onOpenExternalUrl: () => {},
  onRunBodyAction: () => {},
  onToggleExpandedList: () => {},
  onReturnToLive: () => {},
};

function makeCard(id: string, num: number, kind: IssueKind, overrides: Partial<Card> = {}): Card {
  return {
    id,
    itemType: 'issue',
    repository: 'example/app',
    number: num,
    title: `Item ${num}`,
    kind,
    kindSource: kind === 'unknown' ? null : 'issue-type',
    stationId: 'A1',
    trackerState: 'open',
    discrepancy: null,
    flag: null,
    isParent: false,
    parentRepository: null,
    parentNumber: null,
    childKeys: [],
    childrenReported: null,
    blockedByKeys: [],
    blockedByTotal: null,
    waitReason: null,
    placedAtMs: NOW - 2 * 3_600_000,
    seatLabel: null,
    bodyId: null,
    worktreePath: null,
    prNumber: null,
    prUrl: null,
    url: `https://github.com/example/app/issues/${num}`,
    latestEvidence: null,
    ...overrides,
  };
}

describe('Factory canvas behavioral tests', () => {
  test('distinguishes Unavailable vs Empty station text, renders faint hairline outline on empty chips, and shows board-only header total with tooltip', () => {
    const t = uiTokens();
    // Omit P1 so Panel phase is all-unavailable ('Unavailable'), omit A3 so Appraisal has an
    // individual blueprint-only station row ('Unavailable'), include A1 (1 card), A2 (0 cards -> Empty chip),
    // and a board-only status (2 cards)
    const statusOptions = [
      ...BURNDOWN_BLUEPRINT.lanes
        .filter((l) => l.key !== 'P1' && l.key !== 'A3')
        .map((l) => l.label),
      'QA Staging',
    ];
    const inboxLabel = BURNDOWN_BLUEPRINT.lanes.find((l) => l.key === 'A1')?.label ?? 'Inbox';
    const page = {
      data: {
        organization: {
          projectV2: {
            title: 'Canvas Test Board',
            url: 'https://github.com/orgs/example/projects/3',
            updatedAt: '2026-10-10T10:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Status',
                  options: statusOptions.map((name, i) => ({ id: `opt-${i}`, name })),
                },
              ],
            },
            items: {
              totalCount: 3,
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  id: 'PVTI_1',
                  status: { name: inboxLabel, updatedAt: '2026-10-09T12:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 1,
                    title: 'feat: first',
                    url: 'https://github.com/example/app/issues/1',
                    state: 'OPEN',
                    labels: { nodes: [] },
                  },
                },
                {
                  id: 'PVTI_2',
                  status: { name: 'QA Staging', updatedAt: '2026-10-09T12:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 2,
                    title: 'fix: second',
                    url: 'https://github.com/example/app/issues/2',
                    state: 'OPEN',
                    labels: { nodes: [] },
                  },
                },
                {
                  id: 'PVTI_3',
                  status: { name: 'QA Staging', updatedAt: '2026-10-09T12:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 3,
                    title: 'docs: third',
                    url: 'https://github.com/example/app/issues/3',
                    state: 'OPEN',
                    labels: { nodes: [] },
                  },
                },
              ],
            },
          },
        },
      },
    };
    const fac = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);
    const emptyLive = buildLiveSnapshot(
      { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
      NOW,
    );
    const snap: SimianSpaceSnapshot = { ...emptyLive, factories: [fac] };

    const renderCanvas = (unavailableFor: string | null) =>
      renderFactoryCanvas({
        unavailableFor,
        t,
        loadState: { kind: 'ready', current: { factory: fac, fetchedAtMs: NOW } },
        configNotice: null,
        cacheNotice: null,
        index: indexSnapshot(snap),
        selection: { kind: 'none' },
        collapsedPhases: new Set(),
        focusedPhaseId: null,
        narrowBranch: 'delivery',
        family: null,
        canvasWidth: 1368,
        canvasHeight: 874,
        nowMs: NOW,
        handlers: NOOP_FACTORY_HANDLERS,
      });

    const canvasRoot = renderCanvas(null);
    expect(findById(canvasRoot, 'phase-header-phase-panel')).toBeNull();
    expect(findById(canvasRoot, 'station-A3')).toBeNull();
    const row = findById(canvasRoot, 'unavailable-stations') as RecordedNode;
    expect(collectText(row).join(' ')).toContain('Unavailable stations');
    const expanded = renderCanvas(fac.id);
    expect(findById(expanded, 'station-A3')).not.toBeNull();
    expect(findById(expanded, 'station-P1')).not.toBeNull();

    // 2. Empty station A2 renders compact chip with faint hairline outline & Empty tooltip
    const emptyChipA2 = findById(canvasRoot, 'station-A2') as RecordedNode;
    expect(emptyChipA2).not.toBeNull();
    expect(lastCallArg(emptyChipA2, 'border')).toBe(1);
    expect(lastCallArg(emptyChipA2, 'border_color')).toBe(t.hairline);
    expect(emptyChipA2.tooltipText).toContain('(Empty)');

    // 3. Selected empty station A2 promotes to full row showing 'Empty' text (distinct from 'Unavailable')
    const selectedEmptyCanvas = renderFactoryCanvas({
      t,
      loadState: { kind: 'ready', current: { factory: fac, fetchedAtMs: NOW } },
      configNotice: null,
      cacheNotice: null,
      index: indexSnapshot(snap),
      selection: { kind: 'station', factoryId: fac.id, stationId: 'A2' },
      collapsedPhases: new Set(),
      focusedPhaseId: null,
      narrowBranch: 'delivery',
      family: null,
      canvasWidth: 1368,
      canvasHeight: 874,
      nowMs: NOW,
      handlers: NOOP_FACTORY_HANDLERS,
    });
    const promotedA2 = findById(selectedEmptyCanvas, 'station-A2') as RecordedNode;
    expect(collectText(promotedA2)).toContain('Empty');
    expect(collectText(promotedA2)).not.toContain('Unavailable');

    // 4. Board-only header total and hover tooltip
    const boardOnlyNode = findNodes(
      canvasRoot,
      (n) => n.childNodes.length === 0 && collectText(n).join('') === '2 in board-only statuses',
    )[0];
    expect(boardOnlyNode).toBeDefined();
    expect(boardOnlyNode?.tooltipText).toBe(
      'Cards in board-only statuses outside the blueprint; no role or discrepancy checks applied.',
    );
  });

  test('renders pause banner above the diagram while keeping recorded station placements intact', () => {
    const t = uiTokens();
    const inboxLabel = BURNDOWN_BLUEPRINT.lanes.find((l) => l.key === 'A1')?.label ?? 'Inbox';
    const page = {
      data: {
        organization: {
          projectV2: {
            title: 'Paused Board',
            url: 'https://github.com/orgs/example/projects/4',
            updatedAt: '2026-10-10T10:00:00Z',
            fields: {
              nodes: [{ name: 'Status', options: [{ id: 'a1', name: inboxLabel }] }],
            },
            items: {
              totalCount: 1,
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  id: 'PVTI_p',
                  status: { name: inboxLabel, updatedAt: '2026-10-09T12:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 11,
                    title: 'feat: stay in inbox',
                    url: 'https://github.com/example/app/issues/11',
                    state: 'OPEN',
                    labels: { nodes: [] },
                  },
                },
              ],
            },
          },
        },
      },
    };
    const baseFac = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);
    const pausedFac: Factory = {
      ...baseFac,
      lineState: 'paused',
      pauseReason: 'Maintenance window',
    };
    const emptyLive = buildLiveSnapshot(
      { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
      NOW,
    );
    const snap: SimianSpaceSnapshot = { ...emptyLive, factories: [pausedFac] };
    const root = renderFactoryCanvas({
      t,
      loadState: { kind: 'ready', current: { factory: pausedFac, fetchedAtMs: NOW } },
      configNotice: null,
      cacheNotice: null,
      index: indexSnapshot(snap),
      selection: { kind: 'none' },
      collapsedPhases: new Set(),
      focusedPhaseId: null,
      narrowBranch: 'delivery',
      family: null,
      canvasWidth: 1368,
      canvasHeight: 874,
      nowMs: NOW,
      handlers: NOOP_FACTORY_HANDLERS,
    });

    // Pause banner appears BEFORE the diagram child containing #station-A1
    const pauseIdx = root.childNodes.findIndex((c) =>
      collectText(c).join(' ').includes('Maintenance window'),
    );
    const diagramIdx = root.childNodes.findIndex((c) => findById(c, 'station-A1') !== null);
    expect(pauseIdx).toBeGreaterThanOrEqual(0);
    expect(diagramIdx).toBeGreaterThan(pauseIdx);
    expect(collectText(root.childNodes[pauseIdx] as RecordedNode).join(' ')).toContain(
      'Recorded station placements preserved',
    );
    const icons = findNodes(root.childNodes[pauseIdx] as RecordedNode, (n) => n.kind === 'svg');
    expect(icons.map((icon) => icon.srcPath)).toEqual(['mods/simian-space/idle.svg']);
    // A narrow canvas puts the second text below the first, and neither is cut.
    const banner = root.childNodes[pauseIdx] as RecordedNode;
    expect(hasCall(banner, 'flex_wrap')).toBe(true);
    expect(findNodes(banner, (n) => hasCall(n, 'truncate'))).toEqual([]);
    expect(pausedFac.stations.find((s) => s.id === 'A1')?.cardIds).toEqual(['PVTI_p']);
  });

  test('a station counts its board discrepancies beside the info sign, and a tooltip names them', () => {
    const snapshot = buildDemoSnapshot(NOW);
    const [factory] = snapshot.factories;
    const root = renderFactoryCanvas({
      t: uiTokens(),
      loadState: { kind: 'ready', current: { factory, fetchedAtMs: NOW } },
      configNotice: null,
      cacheNotice: null,
      index: indexSnapshot(snapshot),
      selection: { kind: 'none' },
      collapsedPhases: new Set(),
      focusedPhaseId: null,
      narrowBranch: 'delivery',
      family: null,
      canvasWidth: 1368,
      canvasHeight: 900,
      nowMs: NOW,
      handlers: NOOP_FACTORY_HANDLERS,
    });
    const [count, ...more] = findNodes(root, (n) => n.tooltipText === '2 board discrepancies');
    expect(more).toEqual([]);
    expect(signsOf(count as RecordedNode)).toBe('[info] 2');
    expect(lastCallArg(count?.childNodes[0] as RecordedNode, 'text_color')).toBe(
      uiTokens().discrepancy,
    );
  });

  test('a score above the stations brings the link to unclassified cards into the header', () => {
    const snapshot = buildDemoSnapshot(NOW);
    const [factory] = snapshot.factories;
    const linked = (canvasHeight: number, lifeZone: unknown) =>
      findById(
        renderFactoryCanvas({
          t: uiTokens(),
          loadState: { kind: 'ready', current: { factory, fetchedAtMs: NOW } },
          configNotice: null,
          cacheNotice: null,
          index: indexSnapshot(snapshot),
          selection: { kind: 'none' },
          collapsedPhases: new Set(),
          focusedPhaseId: null,
          narrowBranch: 'delivery',
          family: null,
          canvasWidth: 1368,
          canvasHeight,
          lifeZone,
          nowMs: NOW,
          handlers: NOOP_FACTORY_HANDLERS,
        }),
        'top-unclassified-jump',
      ) !== null;
    let fits = 400;
    while (linked(fits, null)) fits += 20;
    expect(fits).toBeGreaterThan(400);
    expect(linked(fits, div())).toBe(true);
    expect(linked(fits + 400, div())).toBe(false);
  });

  test('draws a mark for each of the six kinds and enforces discrepancy > flag > family > kind color precedence', () => {
    const t = uiTokens();
    const kinds: [IssueKind, string, string][] = [
      ['feature', '[kind-feature]', t.link as string],
      ['fix', '[kind-fix]', t.working as string],
      ['test', '[kind-test]', t.done as string],
      ['refactor', '[kind-refactor]', t.kindRefactor as string],
      ['docs', '[kind-docs]', t.textMuted as string],
      ['unknown', '', t.textDim as string],
    ];
    const kindCards = kinds.map(([kind], i) => makeCard(`c-${kind}`, i + 1, kind));
    const kindRoot = renderInlineCardGlyphs(t, 'fac-1', 'A1', kindCards, 0, {
      selectedCardId: null,
      familyCardIds: null,
      onSelectIssue: () => {},
    });
    for (const [kind, sign, expectedColor] of kinds) {
      const node = findById(kindRoot, `fg-c-${kind}`) as RecordedNode;
      expect(node, kind).not.toBeNull();
      expect(signsOf(node)).toBe(sign);
      expect(markColor(node), kind).toBe(expectedColor);
    }

    // Color precedence when ALL signals are present: discrepancy > flag > family > kind
    const discAndFlag = makeCard('c-disc', 10, 'feature', {
      discrepancy: 'Closed outside Done',
      flag: 'discrepancy',
    });
    const flagInFamily = makeCard('c-flag', 11, 'feature', { flag: 'decision' });
    const plainInFamily = makeCard('c-fam', 12, 'feature');
    const plainOut = makeCard('c-plain', 13, 'feature');
    const precRoot = renderInlineCardGlyphs(
      t,
      'fac-1',
      'A1',
      [discAndFlag, flagInFamily, plainInFamily, plainOut],
      0,
      {
        selectedCardId: 'c-flag',
        familyCardIds: new Set(['c-disc', 'c-flag', 'c-fam']),
        onSelectIssue: () => {},
      },
    );
    expect(markColor(findById(precRoot, 'fg-c-disc') as RecordedNode)).toBe(t.discrepancy);
    expect(markColor(findById(precRoot, 'fg-c-flag') as RecordedNode)).toBe(t.cardFlag);
    expect(lastCallArg(findById(precRoot, 'fg-c-flag') as RecordedNode, 'border_color')).toBe(
      t.cyan,
    );
    expect(markColor(findById(precRoot, 'fg-c-fam') as RecordedNode)).toBe(t.familyHighlight);
    expect(markColor(findById(precRoot, 'fg-c-plain') as RecordedNode)).toBe(t.link);
  });

  test('uses "Placed" wording (never "waiting since") across station queue, card inspector, and decisions inspector', () => {
    const t = uiTokens();
    const card = makeCard('c-placed', 21, 'fix', {
      stationId: 'H1',
      flag: 'decision',
      placedAtMs: NOW - 2 * 3_600_000,
    });
    const stH1: Station = {
      id: 'H1',
      code: 'H1',
      label: 'Needs decision',
      phaseId: 'phase-human',
      column: 'decisions',
      presence: 'board-and-blueprint',
      role: 'decision',
      cardIds: [card.id],
      oldestPlacedAtMs: NOW - 2 * 3_600_000,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const fac: Factory = {
      id: 'fac-placed',
      name: 'Core Factory',
      repository: 'example/app',
      boardLabel: 'Core Board',
      blueprintVersion: 'burndown (test)',
      blueprintMismatchNote: null,
      sourceLabel: 'GitHub Projects v2',
      refreshedAtMs: NOW,
      boardUpdatedAtMs: NOW,
      staleError: null,
      lineState: 'unknown',
      pauseReason: null,
      driverLabel: null,
      workforceOccupied: null,
      workforceCapacity: null,
      phases: [
        {
          id: 'phase-human',
          label: 'Human',
          column: 'decisions',
          stationIds: ['H1'],
          collapsedByDefault: false,
        },
      ],
      stations: [stH1],
      cards: [card],
      unclassifiedCardIds: [],
      decisionCount: 1,
      discrepancyCount: 0,
    };
    const emptyLive = buildLiveSnapshot(
      { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
      NOW,
    );
    const snap: SimianSpaceSnapshot = { ...emptyLive, factories: [fac] };
    const idx = indexSnapshot(snap);
    const fIdx = idx.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (!fIdx) return;

    const props = {
      t,
      snapshot: snap,
      index: idx,
      selection: { kind: 'none' as const },
      expandedLists: new Set<string>(),
      laneSearchInput: makeFakeInputState(),
      laneScrollHandle: null,
      laneFilter: '',
      familyKey: null,
      family: null,
      replayEventId: null,
      bodyActionsFor: (body: Body) => bodyActions(body, 'live', false),
      attentionTerminalFor: (body: Body | undefined) =>
        attentionTerminalAction(body !== undefined, 'live', false),
      externalUrlActionFor: (url: string | null) => externalUrlAction(url, 'live', false),
      eventsPresentation: eventsModePresentation('live'),
      canvasHeight: 874,
      nowMs: NOW,
      handlers: NOOP_INSP_HANDLERS,
    };

    const stText = collectText(renderStationInspector(props, fac, fIdx, stH1, [card], false)).join(
      ' ',
    );
    expect(stText).toContain('Placed 2h');
    expect(stText.toLowerCase()).not.toContain('waiting since');

    const cardText = collectText(renderCardInspector(props, fac, fIdx, card, stH1)).join(' ');
    expect(cardText).toContain('Placed');
    expect(cardText).toContain('2h 0m ago');
    expect(cardText.toLowerCase()).not.toContain('waiting since');

    const decText = collectText(renderDecisionsInspector(props, fac, [stH1])).join(' ');
    expect(decText).toContain('Oldest placed 2h 0m ago');
    expect(decText.toLowerCase()).not.toContain('waiting since');
  });
});

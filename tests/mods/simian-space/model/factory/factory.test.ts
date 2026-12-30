import { describe, expect, test } from 'bun:test';
import { BURNDOWN_BLUEPRINT } from '../../../../../src/mods/simian-space/model/blueprint.data.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  BOARD_CONFIG_FOOTER_H,
  BOARD_CONFIG_HEADER_H,
  BOARD_CONFIG_NATURAL_BODY_H,
  computeBoardConfigLayout,
  computeStationExitWindow,
  computeStationQueueHeight,
  computeStationSummaryLayout,
  EMPTY_STRIP_H,
  estimateConfigNoticeHeight,
  estimatePhaseBlockHeight,
  PHASE_BODY_PAD_Y,
  PHASE_HEADER_H,
  partitionPhaseStations,
  resolveStationInspectorLayout,
  STATION_EXIT_ROW_H,
  STATION_EXITS_HEADER_H,
  STATION_METRICS_ROW_H,
  STATION_PRESENCE_NOTE_BODY_H,
  STATION_PRESENCE_NOTE_BODY_LINE_H,
  STATION_PRESENCE_NOTE_BODY_LINES,
  STATION_PRESENCE_NOTE_H,
  STATION_PRESENCE_NOTE_TITLE_H,
  STATION_QUEUE_DETAIL_ROW_H,
  STATION_QUEUE_ONE_ROW_H,
  STATION_QUEUE_TARGET_H,
  STATION_QUEUE_TWO_DETAIL_ROWS_H,
  STATION_ROW_H,
  STATION_SUMMARY_MANY_EXITS_MAX_H,
  STATION_SUMMARY_MIN_H,
  STATION_UNAVAILABLE_LINE_H,
  stepStationExitStart,
} from '../../../../../src/mods/simian-space/model/factory/layout.ts';
import {
  activeLoadedFactory,
  beginFactoryLoad,
  canStartManualFactoryRefresh,
  completeFactoryLoad,
  FACTORY_REFRESH_INTERVAL_MS,
  type FactoryLoadState,
  failFactoryLoad,
  shouldAutoRefreshFactory,
} from '../../../../../src/mods/simian-space/model/factory/load.ts';
import {
  defaultCollapsedPhases,
  orderedDiagramPhases,
  phaseRoutes,
  resolveStationExitTarget,
  selectDiagramEdges,
} from '../../../../../src/mods/simian-space/model/factory/routes.ts';
import { buildFactorySnapshot } from '../../../../../src/mods/simian-space/model/factory/snapshot.ts';
import {
  filterLane,
  findLaneAnchorIndex,
  stationView,
} from '../../../../../src/mods/simian-space/model/factory/station.ts';
import {
  decisionStations,
  factoryTotals,
  summarizeNarrowBranches,
} from '../../../../../src/mods/simian-space/model/factory/totals.ts';
import {
  cardIdentityKey,
  cardRefKey,
  computeFamily,
  formatCardRefLabel,
  formatFamilyBannerText,
  isCompactFamilyBanner,
  resolveCardBlockers,
} from '../../../../../src/mods/simian-space/model/family.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Card, Factory } from '../../../../../src/mods/simian-space/model/types.ts';

const NOW = 1_760_000_000_000;
const BASE_ORG = 'nebula-works';
const BASE_REPO = 'nebula-works/starlight-engine';
const BOARD_URL = `https://github.com/orgs/${BASE_ORG}/projects/42`;

interface SyntheticItemSpec {
  id: string;
  statusName: string | null;
  statusUpdatedAt: string | null;
  content: Record<string, unknown> | null;
}

function makeIssueContent(opts: {
  number: number;
  title: string;
  state?: 'OPEN' | 'CLOSED';
  issueType?: string | null;
  labels?: string[];
  parentNumber?: number | null;
  subIssuesTotal?: number | null;
  blockedBy?: number[];
  prNumber?: number | null;
}): Record<string, unknown> {
  return {
    __typename: 'Issue',
    number: opts.number,
    title: opts.title,
    url: `https://github.com/${BASE_REPO}/issues/${opts.number}`,
    repository: { nameWithOwner: BASE_REPO },
    state: opts.state ?? 'OPEN',
    stateReason: null,
    issueType: opts.issueType ? { name: opts.issueType } : null,
    labels: {
      nodes: (opts.labels ?? []).map((name) => ({ name })),
    },
    parent:
      opts.parentNumber != null
        ? { number: opts.parentNumber, repository: { nameWithOwner: BASE_REPO } }
        : null,
    subIssuesSummary:
      opts.subIssuesTotal != null ? { total: opts.subIssuesTotal, completed: 0 } : null,
    blockedBy: {
      nodes: (opts.blockedBy ?? []).map((n) => ({
        number: n,
        state: 'OPEN',
        repository: { nameWithOwner: BASE_REPO },
      })),
    },
    closedByPullRequestsReferences: {
      nodes:
        opts.prNumber != null
          ? [
              {
                number: opts.prNumber,
                url: `https://github.com/${BASE_REPO}/pull/${opts.prNumber}`,
                state: 'MERGED',
              },
            ]
          : [],
    },
  };
}

function makeGraphqlItem(spec: SyntheticItemSpec): Record<string, unknown> {
  return {
    id: spec.id,
    status:
      spec.statusName !== null
        ? {
            name: spec.statusName,
            updatedAt: spec.statusUpdatedAt,
          }
        : null,
    content: spec.content,
  };
}

function wrapOrgPage(
  statusOptionNames: readonly string[],
  items: readonly Record<string, unknown>[],
  opts?: {
    hasNextPage?: boolean;
    endCursor?: string | null;
    totalCount?: number;
    updatedAt?: string | null;
  },
): Record<string, unknown> {
  return {
    data: {
      organization: {
        projectV2: {
          title: 'Starlight Engine Burndown',
          url: BOARD_URL,
          updatedAt: opts?.updatedAt !== undefined ? opts.updatedAt : '2026-10-10T12:00:00Z',
          fields: {
            nodes: [
              {
                name: 'Status',
                options: statusOptionNames.map((name, idx) => ({
                  id: `opt-${idx + 1}`,
                  name,
                  color: 'GRAY',
                })),
              },
            ],
          },
          items: {
            totalCount: opts?.totalCount ?? items.length,
            pageInfo: {
              hasNextPage: opts?.hasNextPage ?? false,
              endCursor: opts?.endCursor ?? null,
            },
            nodes: items,
          },
        },
      },
    },
  };
}

/**
 * Generates the fictional 100-card synthetic factory from `docs/simian-space.md` Walkthrough B,
 * split across 2 GraphQL pages (60 + 40 items) and using 36 board Status options (omitting
 * `Panel review` to exercise Architecture Rule 3 `blueprint-only`).
 */
function buildWalkthroughBPages(opts?: {
  extraStatuses?: readonly string[];
  extraStatusItems?: readonly SyntheticItemSpec[];
  overrideStatusOptions?: readonly string[];
}): Record<string, unknown>[] {
  // 36 lanes: all blueprint lanes EXCEPT `P1` (Panel review)
  const baseOptions =
    opts?.overrideStatusOptions ??
    BURNDOWN_BLUEPRINT.lanes.filter((lane) => lane.key !== 'P1').map((lane) => lane.label);
  const statusOptions = [...baseOptions, ...(opts?.extraStatuses ?? [])];

  const laneLabel = (key: string): string => {
    const found = BURNDOWN_BLUEPRINT.lanes.find((l) => l.key === key);
    return found ? found.label : key;
  };

  const items: SyntheticItemSpec[] = [];
  let seq = 1;
  let nextNum = 200;

  const isoMinutesAgo = (mins: number): string => new Date(NOW - mins * 60_000).toISOString();

  const pushIssue = (params: {
    number?: number;
    statusKey: string | null;
    title: string;
    state?: 'OPEN' | 'CLOSED';
    issueType?: string | null;
    labels?: string[];
    parentNumber?: number | null;
    subIssuesTotal?: number | null;
    blockedBy?: number[];
    prNumber?: number | null;
    minsAgo?: number;
  }): void => {
    const num = params.number ?? nextNum++;
    const id = `PVTI_synth_${seq++}`;
    items.push({
      id,
      statusName: params.statusKey !== null ? laneLabel(params.statusKey) : null,
      statusUpdatedAt: params.statusKey !== null ? isoMinutesAgo(params.minsAgo ?? 30 + seq) : null,
      content: makeIssueContent({
        number: num,
        title: params.title,
        state: params.state,
        issueType: params.issueType,
        labels: params.labels,
        parentNumber: params.parentNumber,
        subIssuesTotal: params.subIssuesTotal,
        blockedBy: params.blockedBy,
        prNumber: params.prNumber,
      }),
    });
  };

  // Epic #101 in C5 (Epic: children in flight) with 10 children:
  // 4 of 8 Inbox, 5 of 6 Ready, 1 of 7 Parked.
  pushIssue({
    number: 101,
    statusKey: 'C5',
    title: 'feat: propulsion telemetry pipeline overhaul',
    issueType: 'Epic',
    subIssuesTotal: 10,
    blockedBy: [290],
    minsAgo: 240,
  });
  // 3 other epics in C5 (total C5 = 4)
  for (let i = 0; i < 3; i += 1) {
    pushIssue({
      statusKey: 'C5',
      title: `feat: subsystem epic batch ${i + 1}`,
      issueType: 'Feature',
      subIssuesTotal: 3,
      minsAgo: 180 + i * 10,
    });
  }

  // Inbox (A1): 8 total = 4 children of #101 + 4 unrelated
  for (let i = 0; i < 4; i += 1) {
    pushIssue({
      number: 110 + i,
      statusKey: 'A1',
      title: `feat: telemetry sensor packet ${i + 1}`,
      issueType: 'Feature',
      parentNumber: 101,
      minsAgo: 90 + i * 15,
    });
  }
  for (let i = 0; i < 4; i += 1) {
    pushIssue({
      statusKey: 'A1',
      title: `docs: operator handbook section ${i + 1}`,
      labels: ['docs'],
      minsAgo: 40 + i * 10,
    });
  }

  // Ready (B1): 6 total = 5 children of #101 + 1 unrelated
  for (let i = 0; i < 5; i += 1) {
    pushIssue({
      number: 120 + i,
      statusKey: 'B1',
      title: `fix: telemetry ring buffer guard ${i + 1}`,
      labels: ['bug'],
      parentNumber: 101,
      blockedBy: i === 0 ? [291] : [],
      minsAgo: 60 + i * 12,
    });
  }
  pushIssue({
    statusKey: 'B1',
    title: 'refactor: standalone scheduler cleanup',
    labels: ['refactor'],
    minsAgo: 50,
  });

  // To carve (C1): 1
  pushIssue({
    statusKey: 'C1',
    title: 'feat: multi-region snapshot compaction',
    issueType: 'Feature',
    minsAgo: 120,
  });

  // Approved (F1): 2
  for (let i = 0; i < 2; i += 1) {
    pushIssue({
      statusKey: 'F1',
      title: `test: regression harness suite ${i + 1}`,
      labels: ['test'],
      minsAgo: 25 + i * 5,
    });
  }

  // Checks pending (F3): 1
  pushIssue({
    statusKey: 'F3',
    title: 'fix: deterministic clock drift clamp',
    issueType: 'Bug',
    minsAgo: 15,
  });

  // Blocked by sibling (W1): 5
  for (let i = 0; i < 5; i += 1) {
    pushIssue({
      statusKey: 'W1',
      title: `feat: downstream adapter part ${i + 1}`,
      blockedBy: [200 + i],
      minsAgo: 75 + i * 5,
    });
  }

  // Paused by epic (W2): 2
  for (let i = 0; i < 2; i += 1) {
    pushIssue({
      statusKey: 'W2',
      title: `feat: deferred migration step ${i + 1}`,
      minsAgo: 100 + i * 10,
    });
  }

  // Carve DLQ (Q2): 1
  pushIssue({
    statusKey: 'Q2',
    title: 'refactor: oversized legacy router split',
    minsAgo: 300,
  });

  // Landing DLQ (Q5): 1
  pushIssue({
    statusKey: 'Q5',
    title: 'fix: flaky integration gate retry',
    minsAgo: 280,
  });

  // Needs decision (H1): 3
  for (let i = 0; i < 3; i += 1) {
    pushIssue({
      statusKey: 'H1',
      title: `feat: architectural trade-off ${i + 1}`,
      minsAgo: 140 + i * 10,
    });
  }

  // Needs human (H2): 2
  for (let i = 0; i < 2; i += 1) {
    pushIssue({
      statusKey: 'H2',
      title: `fix: manual credential rotation guide ${i + 1}`,
      minsAgo: 160 + i * 10,
    });
  }

  // Parked (H3): 7 total = 1 child of #101 (OPEN) + 4 OPEN unrelated + 2 CLOSED discrepancies!
  pushIssue({
    number: 130,
    statusKey: 'H3',
    title: 'feat: optional telemetry export format',
    issueType: 'Feature',
    parentNumber: 101,
    minsAgo: 500,
  });
  for (let i = 0; i < 4; i += 1) {
    pushIssue({
      statusKey: 'H3',
      title: `docs: deferred archive note ${i + 1}`,
      minsAgo: 400 + i * 10,
    });
  }
  for (let i = 0; i < 2; i += 1) {
    pushIssue({
      number: 900 + i,
      statusKey: 'H3',
      title: `fix: already resolved externally ${i + 1}`,
      state: 'CLOSED',
      minsAgo: 600 + i * 30,
    });
  }

  // Unclassified (No status): 2
  for (let i = 0; i < 2; i += 1) {
    pushIssue({
      number: 950 + i,
      statusKey: null,
      title: `feat: newly filed untriaged item ${i + 1}`,
    });
  }

  // Merged (T1): 40 (all CLOSED)
  for (let i = 0; i < 40; i += 1) {
    pushIssue({
      statusKey: 'T1',
      title: `feat: delivered module ${i + 1}`,
      state: 'CLOSED',
      prNumber: 500 + i,
      minsAgo: 1000 + i * 5,
    });
  }

  // Closed without code (T2): 15 (all CLOSED)
  for (let i = 0; i < 15; i += 1) {
    pushIssue({
      statusKey: 'T2',
      title: `docs: superseded proposal ${i + 1}`,
      state: 'CLOSED',
      minsAgo: 1200 + i * 5,
    });
  }

  for (const extra of opts?.extraStatusItems ?? []) {
    items.push(extra);
  }

  const graphqlItems = items.map(makeGraphqlItem);
  const splitAt = Math.min(60, graphqlItems.length);
  const page1Items = graphqlItems.slice(0, splitAt);
  const page2Items = graphqlItems.slice(splitAt);

  return [
    wrapOrgPage(statusOptions, page1Items, {
      hasNextPage: page2Items.length > 0,
      endCursor: page2Items.length > 0 ? 'cursor-page-1' : null,
      totalCount: graphqlItems.length,
    }),
    wrapOrgPage(statusOptions, page2Items, {
      hasNextPage: false,
      endCursor: null,
      totalCount: graphqlItems.length,
    }),
  ];
}

function stationCount(snapshot: Factory, stationId: string): number {
  const station = snapshot.stations.find((s) => s.id === stationId);
  return station ? station.cardIds.length : -1;
}

describe('buildFactorySnapshot: Walkthrough B & Architecture Rules', () => {
  test('Rule 1: reconciles all 100 cards across 2 pages (98 placed + 2 unclassified) with exact lane counts', () => {
    const pages = buildWalkthroughBPages();
    const snapshot = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, NOW);

    expect(snapshot.cards).toHaveLength(100);
    expect(snapshot.unclassifiedCardIds).toHaveLength(2);

    const placedIds = new Set<string>();
    let placedCount = 0;
    for (const station of snapshot.stations) {
      for (const id of station.cardIds) {
        expect(placedIds.has(id)).toBe(false);
        placedIds.add(id);
        placedCount += 1;
      }
    }
    for (const id of snapshot.unclassifiedCardIds) {
      expect(placedIds.has(id)).toBe(false);
    }

    expect(placedCount).toBe(98);
    expect(placedCount + snapshot.unclassifiedCardIds.length).toBe(snapshot.cards.length);

    // Exact Walkthrough B station counts
    expect(stationCount(snapshot, 'A1')).toBe(8);
    expect(stationCount(snapshot, 'B1')).toBe(6);
    expect(stationCount(snapshot, 'C1')).toBe(1);
    expect(stationCount(snapshot, 'C5')).toBe(4);
    expect(stationCount(snapshot, 'F1')).toBe(2);
    expect(stationCount(snapshot, 'F3')).toBe(1);
    expect(stationCount(snapshot, 'W1')).toBe(5);
    expect(stationCount(snapshot, 'W2')).toBe(2);
    expect(stationCount(snapshot, 'Q2')).toBe(1);
    expect(stationCount(snapshot, 'Q5')).toBe(1);
    expect(stationCount(snapshot, 'H1')).toBe(3);
    expect(stationCount(snapshot, 'H2')).toBe(2);
    expect(stationCount(snapshot, 'H3')).toBe(7);
    expect(stationCount(snapshot, 'T1')).toBe(40);
    expect(stationCount(snapshot, 'T2')).toBe(15);

    // Blueprint exits are populated on matched stations & terminal phase is collapsed by default
    const readyStation = snapshot.stations.find((s) => s.id === 'B1');
    expect(readyStation?.exits.some((e) => e.toStationId === 'D1')).toBe(true);
    const donePhase = snapshot.phases.find((p) => p.id === 'phase-terminal');
    expect(donePhase?.collapsedByDefault).toBe(true);
  });

  test('Rule 1: preserves the board own Status option order before appending blueprint-only lanes', () => {
    const customBoardOptions = ['🙋 Parked', '🟢 Ready', '📏 Inbox', '✅ Merged'];
    const pages = [
      wrapOrgPage(customBoardOptions, [
        makeGraphqlItem({
          id: 'item-1',
          statusName: '🟢 Ready',
          statusUpdatedAt: '2026-10-10T10:00:00Z',
          content: makeIssueContent({ number: 1, title: 'feat: first card' }),
        }),
      ]),
    ];

    const snapshot = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, NOW);
    expect(snapshot.stations.slice(0, 4).map((s) => s.id)).toEqual(['H3', 'B1', 'A1', 'T1']);
    expect(snapshot.stations.slice(0, 4).every((s) => s.presence === 'board-and-blueprint')).toBe(
      true,
    );
    expect(snapshot.stations.slice(4).every((s) => s.presence === 'blueprint-only')).toBe(true);
  });

  test('Rule 1: supports user.projectV2, unwrapped projectV2, and deduplicates overlapping item IDs', () => {
    const duplicateItem = makeGraphqlItem({
      id: 'PVTI_dup_1',
      statusName: 'Inbox',
      statusUpdatedAt: '2026-10-10T11:00:00Z',
      content: makeIssueContent({ number: 77, title: 'fix: duplicate across pages' }),
    });
    const userPage = {
      data: {
        user: {
          projectV2: {
            title: 'Personal Burndown',
            url: 'https://github.com/users/demo/projects/3',
            fields: {
              nodes: [{ name: 'Status', options: [{ id: 'o1', name: 'Inbox' }] }],
            },
            items: { totalCount: 1, nodes: [duplicateItem] },
          },
        },
      },
    };
    const unwrappedPage = {
      projectV2: {
        items: { totalCount: 1, nodes: [duplicateItem] },
      },
    };

    const snapshot = buildFactorySnapshot([userPage, unwrappedPage], BURNDOWN_BLUEPRINT, NOW);
    expect(snapshot.name).toBe('Personal Burndown');
    expect(snapshot.cards).toHaveLength(1);
    expect(stationCount(snapshot, 'A1')).toBe(1);
  });

  test('Rule 2: closed cards outside Done stay in their recorded station as discrepancies (57 closed, 55 in Done, 2 in Parked)', () => {
    const pages = buildWalkthroughBPages();
    const snapshot = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, NOW);

    const closedTotal = snapshot.cards.filter((c) => c.trackerState === 'closed').length;
    const doneTotal = snapshot.stations
      .filter((s) => s.role === 'done')
      .reduce((sum, s) => sum + s.cardIds.length, 0);

    expect(closedTotal).toBe(57);
    expect(doneTotal).toBe(55);
    expect(stationCount(snapshot, 'H3')).toBe(7);
    expect(snapshot.discrepancyCount).toBe(2);

    const closedInParked = snapshot.cards.filter(
      (c) => c.stationId === 'H3' && c.trackerState === 'closed',
    );
    expect(closedInParked).toHaveLength(2);
    for (const card of closedInParked) {
      expect(card.discrepancy).toBe('Closed in tracker while recorded outside Done');
    }

    // Never double-counted in Done
    const doneIds = new Set(
      snapshot.stations.filter((s) => s.role === 'done').flatMap((s) => s.cardIds),
    );
    for (const card of closedInParked) {
      expect(doneIds.has(card.id)).toBe(false);
    }
  });

  test('Rule 2: flags open issues recorded in Done as open-in-done discrepancies', () => {
    const pages = [
      wrapOrgPage(
        ['✅ Merged', '✅ Closed without code'],
        [
          makeGraphqlItem({
            id: 'PVTI_open_done',
            statusName: '✅ Merged',
            statusUpdatedAt: '2026-10-10T11:00:00Z',
            content: makeIssueContent({
              number: 404,
              title: 'fix: still open despite merged column',
              state: 'OPEN',
            }),
          }),
        ],
      ),
    ];

    const snapshot = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, NOW);
    expect(snapshot.discrepancyCount).toBe(1);
    const card = snapshot.cards[0];
    expect(card?.stationId).toBe('T1');
    expect(card?.discrepancy).toBe('Open in tracker while recorded in Done');
  });

  test('Rule 3: marks missing Panel review as blueprint-only (distinct from empty) and retains board-only statuses & cards', () => {
    const pages = buildWalkthroughBPages({
      extraStatuses: ['🧪 QA Staging'],
      extraStatusItems: [
        {
          id: 'PVTI_board_only_1',
          statusName: '🧪 QA Staging',
          statusUpdatedAt: '2026-10-10T09:00:00Z',
          content: makeIssueContent({ number: 880, title: 'test: custom board staging check' }),
        },
        {
          // Card with a status matching a blueprint-only lane NOT on the board must be unclassified
          id: 'PVTI_missing_lane_1',
          statusName: '⚖️ Panel review',
          statusUpdatedAt: '2026-10-10T09:30:00Z',
          content: makeIssueContent({ number: 881, title: 'feat: orphan panel status card' }),
        },
      ],
    });

    const snapshot = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, NOW);

    // Panel review is unavailable (`blueprint-only`), distinct from empty `Coding` (`board-and-blueprint`)
    const panelStation = snapshot.stations.find((s) => s.id === 'P1');
    const codingStation = snapshot.stations.find((s) => s.id === 'D1');
    expect(panelStation?.presence).toBe('blueprint-only');
    expect(panelStation?.cardIds).toEqual([]);
    expect(codingStation?.presence).toBe('board-and-blueprint');
    expect(codingStation?.cardIds).toEqual([]);

    // Custom board-only station retains its card with unknown role (no discrepancy check)
    const boardOnly = snapshot.stations.find((s) => s.presence === 'board-only');
    expect(boardOnly).toBeDefined();
    expect(boardOnly?.id).toBe('board:qa-staging');
    expect(boardOnly?.code).toBe('B');
    expect(boardOnly?.role).toBe('unknown');
    expect(boardOnly?.phaseId).toBe('phase-board-only');
    expect(boardOnly?.cardIds).toEqual(['PVTI_board_only_1']);
    expect(snapshot.phases.some((p) => p.id === 'phase-board-only')).toBe(true);

    // Mismatch note names Panel review and board-only status
    expect(snapshot.blueprintMismatchNote).toContain('Panel review');
    expect(snapshot.blueprintMismatchNote).toContain('QA Staging');

    // Card referencing unavailable blueprint-only lane goes to unclassified
    expect(snapshot.unclassifiedCardIds).toContain('PVTI_missing_lane_1');
  });

  test('Family (computeFamily): Epic #101 parent counted separately; 10 children are 4/8 Inbox, 5/6 Ready, 1/7 Parked; blockers kept separate', () => {
    const pages = buildWalkthroughBPages();
    const snapshot = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, NOW);

    const epic = snapshot.cards.find((c) => c.number === 101);
    expect(epic?.isParent).toBe(true);
    expect(epic?.childKeys).toHaveLength(10);

    const family = computeFamily(snapshot, `${BASE_REPO}#101`);
    expect(family.familyKey).toBe(`${BASE_REPO}#101`);
    expect(family.epicNumber).toBe(101);
    expect(family.parentIssueId).toBe(epic?.id ?? null);
    expect(family.parentStationId).toBe('C5');
    expect(family.childIssueIds).toHaveLength(10);
    expect([...family.childIssueIdSet]).toEqual(family.childIssueIds);
    expect(family.memberIssueIdSet.size).toBe(11);
    expect(family.parentIssueId !== null && family.memberIssueIdSet.has(family.parentIssueId)).toBe(
      true,
    );
    // Parent is NEVER inside childIssueIds or childIssueIdSet
    if (family.parentIssueId !== null) {
      expect(family.childIssueIds).not.toContain(family.parentIssueId);
      expect(family.childIssueIdSet.has(family.parentIssueId)).toBe(false);
    }

    // Exact station breakdown
    const inbox = family.byStation.find((b) => b.stationId === 'A1');
    const ready = family.byStation.find((b) => b.stationId === 'B1');
    const carvingEpic = family.byStation.find((b) => b.stationId === 'C5');
    const parked = family.byStation.find((b) => b.stationId === 'H3');

    expect(inbox).toEqual({
      stationId: 'A1',
      stationLabel: 'Inbox',
      highlighted: 4,
      total: 8,
      containsParent: false,
    });
    expect(ready).toEqual({
      stationId: 'B1',
      stationLabel: 'Ready',
      highlighted: 5,
      total: 6,
      containsParent: false,
    });
    expect(carvingEpic).toEqual({
      stationId: 'C5',
      stationLabel: 'Epic: children in flight',
      highlighted: 0,
      total: 4,
      containsParent: true,
    });
    expect(parked).toEqual({
      stationId: 'H3',
      stationLabel: 'Parked',
      highlighted: 1,
      total: 7,
      containsParent: false,
    });
    expect(family.byStation).toHaveLength(4);

    // Blocking dependencies (#290 on parent, #291 on child) are strictly separate from parentage
    expect(family.blockingKeys).toEqual([`${BASE_REPO}#290`, `${BASE_REPO}#291`]);
  });

  test('Family (computeFamily): handles unclassified children, parent.childNumbers fallback, and missing parent', () => {
    const pages = [
      wrapOrgPage(
        ['📏 Inbox', '🔪 Epic: children in flight'],
        [
          makeGraphqlItem({
            id: 'PVTI_parent',
            statusName: '🔪 Epic: children in flight',
            statusUpdatedAt: '2026-10-10T10:00:00Z',
            content: makeIssueContent({ number: 50, title: 'feat: root epic', subIssuesTotal: 2 }),
          }),
          makeGraphqlItem({
            id: 'PVTI_child_unclassified',
            statusName: null,
            statusUpdatedAt: null,
            content: makeIssueContent({
              number: 51,
              title: 'feat: unclassified child',
              parentNumber: 50,
            }),
          }),
          makeGraphqlItem({
            id: 'PVTI_child_orphan_parent',
            statusName: '📏 Inbox',
            statusUpdatedAt: '2026-10-10T11:00:00Z',
            content: makeIssueContent({
              number: 61,
              title: 'fix: child whose parent is off-board',
              parentNumber: 60,
            }),
          }),
        ],
      ),
    ];

    const snapshot = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, NOW);

    const family50 = computeFamily(snapshot, `${BASE_REPO}#50`);
    expect(family50.childIssueIds).toEqual(['PVTI_child_unclassified']);
    expect(family50.byStation).toEqual([
      {
        stationId: 'C5',
        stationLabel: 'Epic: children in flight',
        highlighted: 0,
        total: 1,
        containsParent: true,
      },
      {
        stationId: null,
        stationLabel: 'Unclassified',
        highlighted: 1,
        total: 1,
        containsParent: false,
      },
    ]);

    const family60 = computeFamily(snapshot, `${BASE_REPO}#60`);
    expect(family60.parentIssueId).toBeNull();
    expect(family60.parentStationId).toBeNull();
    expect(family60.childIssueIds).toEqual(['PVTI_child_orphan_parent']);
    expect(family60.byStation).toEqual([
      {
        stationId: 'A1',
        stationLabel: 'Inbox',
        highlighted: 1,
        total: 1,
        containsParent: false,
      },
    ]);
  });

  test('Handles DraftIssue, PullRequest, and null content cards cleanly without dropping any card', () => {
    const pages = [
      wrapOrgPage(
        ['📏 Inbox', '✅ Merged'],
        [
          makeGraphqlItem({
            id: 'PVTI_draft',
            statusName: '📏 Inbox',
            statusUpdatedAt: '2026-10-10T08:00:00Z',
            content: {
              __typename: 'DraftIssue',
              title: 'docs: draft release checklist',
            },
          }),
          makeGraphqlItem({
            id: 'PVTI_pr_merged',
            statusName: '✅ Merged',
            statusUpdatedAt: '2026-10-10T09:00:00Z',
            content: {
              __typename: 'PullRequest',
              number: 712,
              title: 'fix: tighten retry backoff',
              url: `https://github.com/${BASE_REPO}/pull/712`,
              state: 'MERGED',
              labels: { nodes: [{ name: 'bug' }] },
            },
          }),
          makeGraphqlItem({
            id: 'PVTI_null_content',
            statusName: '📏 Inbox',
            statusUpdatedAt: '2026-10-10T08:30:00Z',
            content: null,
          }),
        ],
      ),
    ];

    const snapshot = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, NOW);
    expect(snapshot.cards).toHaveLength(3);

    const draft = snapshot.cards.find((c) => c.id === 'PVTI_draft');
    expect(draft?.itemType).toBe('draft');
    expect(draft?.number).toBeNull();
    expect(draft?.title).toBe('docs: draft release checklist');
    expect(draft?.url).toBeNull();
    expect(draft?.trackerState).toBe('unknown');
    expect(draft?.kind).toBe('docs');
    expect(draft?.kindSource).toBe('title-prefix');
    expect(draft?.stationId).toBe('A1');

    const pr = snapshot.cards.find((c) => c.id === 'PVTI_pr_merged');
    expect(pr?.itemType).toBe('pull-request');
    expect(pr?.number).toBe(712);
    expect(pr?.url).toBe(`https://github.com/${BASE_REPO}/pull/712`);
    expect(pr?.trackerState).toBe('closed');
    expect(pr?.kind).toBe('fix');
    expect(pr?.kindSource).toBe('label');
    expect(pr?.discrepancy).toBeNull();

    const nullCard = snapshot.cards.find((c) => c.id === 'PVTI_null_content');
    expect(nullCard?.itemType).toBe('redacted');
    expect(nullCard?.number).toBeNull();
    expect(nullCard?.title).toBe('Not visible to this account');
    expect(nullCard?.url).toBeNull();
    expect(nullCard?.trackerState).toBe('unknown');
    expect(nullCard?.stationId).toBe('A1');
    // A redacted item must NOT match a lane search for "draft"
    expect(filterLane(snapshot.cards, 'draft').map((c) => c.id)).toEqual(['PVTI_draft']);
    expect(filterLane(snapshot.cards, 'not visible').map((c) => c.id)).toEqual([
      'PVTI_null_content',
    ]);
  });

  test('Rule 6: parses placedAtMs from Status updatedAt and computes oldestPlacedAtMs per station', () => {
    const tOldest = '2026-10-08T06:00:00.000Z';
    const tNewer = '2026-10-10T06:00:00.000Z';

    const pages = [
      wrapOrgPage(
        ['🟢 Ready', '📏 Inbox'],
        [
          makeGraphqlItem({
            id: 'PVTI_r1',
            statusName: '🟢 Ready',
            statusUpdatedAt: tNewer,
            content: makeIssueContent({ number: 10, title: 'feat: newer card' }),
          }),
          makeGraphqlItem({
            id: 'PVTI_r2',
            statusName: '🟢 Ready',
            statusUpdatedAt: tOldest,
            content: makeIssueContent({ number: 11, title: 'feat: older card' }),
          }),
          makeGraphqlItem({
            id: 'PVTI_r3',
            statusName: '🟢 Ready',
            statusUpdatedAt: 'not-a-timestamp',
            content: makeIssueContent({ number: 12, title: 'feat: invalid timestamp card' }),
          }),
        ],
      ),
    ];

    const snapshot = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, NOW);
    const ready = snapshot.stations.find((s) => s.id === 'B1');
    const inbox = snapshot.stations.find((s) => s.id === 'A1');

    expect(snapshot.cards.find((c) => c.id === 'PVTI_r1')?.placedAtMs).toBe(Date.parse(tNewer));
    expect(snapshot.cards.find((c) => c.id === 'PVTI_r2')?.placedAtMs).toBe(Date.parse(tOldest));
    expect(snapshot.cards.find((c) => c.id === 'PVTI_r3')?.placedAtMs).toBeNull();

    expect(ready?.oldestPlacedAtMs).toBe(Date.parse(tOldest));
    expect(inbox?.oldestPlacedAtMs).toBeNull();
  });

  test('Rule 5 (FactoryLoadState): preserves last complete snapshot as stale on refresh failure; distinguishes first-load failure from empty factory', () => {
    let state: FactoryLoadState = { kind: 'never-loaded' };

    // First load fails -> `failed`, distinct from an empty `ready` factory
    state = beginFactoryLoad(state);
    expect(state).toEqual({ kind: 'loading', previous: null });
    state = failFactoryLoad(state, 'gh auth token expired');
    expect(state).toEqual({ kind: 'failed', failure: 'gh auth token expired' });

    // Succeeds with a complete 100-card snapshot
    const fullSnapshot = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);
    state = beginFactoryLoad(state);
    expect(state).toEqual({ kind: 'loading', previous: null });
    state = completeFactoryLoad(fullSnapshot, NOW);
    expect(state.kind).toBe('ready');

    // Subsequent partial/failed refresh preserves previous complete snapshot in `stale`
    state = beginFactoryLoad(state);
    expect(state.kind).toBe('loading');
    if (state.kind === 'loading') {
      expect(state.previous?.factory).toBe(fullSnapshot);
      expect(state.previous?.fetchedAtMs).toBe(NOW);
    }

    state = failFactoryLoad(state, 'page 3 timed out');
    expect(state.kind).toBe('stale');
    if (state.kind === 'stale') {
      expect(state.current.factory).toBe(fullSnapshot);
      expect(state.current.fetchedAtMs).toBe(NOW);
      expect(state.failure).toBe('page 3 timed out');
    }

    // Another failure while stale keeps the same last complete snapshot
    state = beginFactoryLoad(state);
    state = failFactoryLoad(state, 'rate limit exceeded');
    expect(state.kind).toBe('stale');
    if (state.kind === 'stale') {
      expect(state.current.factory).toBe(fullSnapshot);
      expect(state.failure).toBe('rate limit exceeded');
    }

    // Empty board loads as `ready`, distinct from `failed`
    const emptySnapshot = buildFactorySnapshot(
      [wrapOrgPage(['📏 Inbox'], [])],
      BURNDOWN_BLUEPRINT,
      NOW + 60_000,
    );
    const emptyState = completeFactoryLoad(emptySnapshot, NOW + 60_000);
    expect(emptyState.kind).toBe('ready');
    if (emptyState.kind === 'ready') {
      expect(emptyState.current.factory.cards).toHaveLength(0);
    }
  });

  test('Amendment 1: zero invented live fields on Factory, stations, and cards', () => {
    const snapshot = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);

    expect(snapshot.lineState).toBe('unknown');
    expect(snapshot.pauseReason).toBeNull();
    expect(snapshot.driverLabel).toBeNull();
    expect(snapshot.workforceOccupied).toBeNull();
    expect(snapshot.workforceCapacity).toBeNull();
    expect(snapshot.staleError).toBeNull();

    for (const station of snapshot.stations) {
      expect(station.metrics).toEqual({
        arrivals: null,
        departures: null,
        retries: null,
        waitingShare: null,
      });
    }

    for (const card of snapshot.cards) {
      expect(card.seatLabel).toBeNull();
      expect(card.bodyId).toBeNull();
      expect(card.worktreePath).toBeNull();
      expect(card.latestEvidence).toBeNull();
      expect(card.waitReason).toBeNull();
    }
  });

  test('H3 Parked regression: Parked has role parked and is excluded from decisionCount (5, not 12)', () => {
    const snapshot = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);

    const h1 = snapshot.stations.find((s) => s.id === 'H1');
    const h2 = snapshot.stations.find((s) => s.id === 'H2');
    const h3 = snapshot.stations.find((s) => s.id === 'H3');
    const p1 = snapshot.stations.find((s) => s.id === 'P1');

    expect(h1?.role).toBe('decision');
    expect(h2?.role).toBe('decision');
    expect(h3?.role).toBe('parked');
    expect(p1?.role).toBe('work');

    expect(h1?.cardIds).toHaveLength(3);
    expect(h2?.cardIds).toHaveLength(2);
    expect(h3?.cardIds).toHaveLength(7);

    // 3 Needs decision + 2 Needs human = 5 (never includes the 7 Parked cards!)
    expect(snapshot.decisionCount).toBe(5);

    const parkedOpenCards = snapshot.cards.filter(
      (c) => c.stationId === 'H3' && c.discrepancy === null,
    );
    expect(parkedOpenCards).toHaveLength(5);
    expect(parkedOpenCards.every((c) => c.flag === null)).toBe(true);

    const parkedDiscrepancyCards = snapshot.cards.filter(
      (c) => c.stationId === 'H3' && c.discrepancy !== null,
    );
    expect(parkedDiscrepancyCards).toHaveLength(2);
    expect(parkedDiscrepancyCards.every((c) => c.flag === 'discrepancy')).toBe(true);

    const decisionCards = snapshot.cards.filter(
      (c) => c.stationId === 'H1' || c.stationId === 'H2',
    );
    expect(decisionCards.every((c) => c.flag === 'decision')).toBe(true);

    const dlqCards = snapshot.cards.filter((c) => c.stationId === 'Q1' || c.stationId === 'Q2');
    expect(dlqCards.length).toBeGreaterThan(0);
    expect(dlqCards.every((c) => c.flag === 'dead-letter')).toBe(true);
  });

  test('Timestamps: refreshedAtMs (fetch time) and boardUpdatedAtMs (GitHub updatedAt) stay distinct and never substitute', () => {
    const fetchedAtMs = Date.parse('2026-10-10T15:50:00Z');
    const staleBoardUpdatedIso = '2026-10-10T12:00:00Z'; // 3h 50m older
    const staleBoardUpdatedMs = Date.parse(staleBoardUpdatedIso);

    const withUpdatedAt = buildFactorySnapshot(
      [wrapOrgPage(['📏 Inbox'], [], { updatedAt: staleBoardUpdatedIso })],
      BURNDOWN_BLUEPRINT,
      fetchedAtMs,
    );

    expect(withUpdatedAt.refreshedAtMs).toBe(fetchedAtMs);
    expect(withUpdatedAt.boardUpdatedAtMs).toBe(staleBoardUpdatedMs);
    expect(withUpdatedAt.refreshedAtMs - (withUpdatedAt.boardUpdatedAtMs ?? 0)).toBe(
      (3 * 60 + 50) * 60_000,
    );

    const withoutUpdatedAt = buildFactorySnapshot(
      [wrapOrgPage(['📏 Inbox'], [], { updatedAt: null })],
      BURNDOWN_BLUEPRINT,
      fetchedAtMs,
    );

    expect(withoutUpdatedAt.refreshedAtMs).toBe(fetchedAtMs);
    expect(withoutUpdatedAt.boardUpdatedAtMs).toBeNull();
  });
});

describe('Factory pure UI-support helpers', () => {
  test('stationView prioritizes selected and family cards before filling up to limit, counts parent separately, and tallies discrepancies', () => {
    const snapshot = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);
    const family = computeFamily(snapshot, `${BASE_REPO}#101`);

    // Build pre-indexed cardsByStation map (O(1) path)
    const cardById = new Map<string, Card>(snapshot.cards.map((c) => [c.id, c]));
    const cardsByStation = new Map<string, Card[]>();
    for (const st of snapshot.stations) {
      cardsByStation.set(
        st.id,
        st.cardIds.map((id) => cardById.get(id)).filter((c): c is Card => c !== undefined),
      );
    }

    // Inbox (A1) has 8 cards: 4 family children (#110..#113) + 4 unrelated.
    // Pick the LAST unrelated card as selected with limit = 5 -> selected + all 4 family children must stay shown!
    const inbox = snapshot.stations.find((s) => s.id === 'A1');
    expect(inbox).toBeDefined();
    if (!inbox) return;

    const lastUnrelatedId = inbox.cardIds[inbox.cardIds.length - 1] ?? null;
    expect(lastUnrelatedId).not.toBeNull();
    if (lastUnrelatedId === null) return;

    const inboxView = stationView(snapshot, inbox, {
      family,
      selectedCardId: lastUnrelatedId,
      limit: 5,
      cardsByStation,
    });

    expect(inboxView.cards).toHaveLength(8);
    expect(inboxView.shown).toHaveLength(5);
    expect(inboxView.remainder).toBe(3);
    expect(inboxView.familyCount).toBe(4);
    expect(inboxView.hasParent).toBe(false);
    expect(inboxView.discrepancies).toBe(0);
    expect(inboxView.shown.map((c) => c.id)).toContain(lastUnrelatedId);
    for (const childNum of [110, 111, 112, 113]) {
      expect(inboxView.shown.some((c) => c.number === childNum)).toBe(true);
    }

    // C5 holds parent epic #101 + 3 other epics -> hasParent true, familyCount 0 (never counts parent!)
    // Also verify fallback path when cardsByStation is omitted.
    const c5 = snapshot.stations.find((s) => s.id === 'C5');
    expect(c5).toBeDefined();
    if (!c5) return;

    const c5View = stationView(snapshot, c5, {
      family,
      limit: 1,
    });
    expect(c5View.cards).toHaveLength(4);
    expect(c5View.shown).toHaveLength(1);
    expect(c5View.shown[0]?.number).toBe(101);
    expect(c5View.remainder).toBe(3);
    expect(c5View.hasParent).toBe(true);
    expect(c5View.familyCount).toBe(0);

    // H3 Parked holds 7 cards: 1 family child (#130), 4 open unrelated, 2 closed discrepancies
    const h3 = snapshot.stations.find((s) => s.id === 'H3');
    expect(h3).toBeDefined();
    if (!h3) return;

    const h3View = stationView(snapshot, h3, {
      family,
      limit: 2,
      cardsByStation,
    });
    expect(h3View.cards).toHaveLength(7);
    expect(h3View.shown).toHaveLength(2);
    expect(h3View.shown.some((c) => c.number === 130)).toBe(true);
    expect(h3View.remainder).toBe(5);
    expect(h3View.familyCount).toBe(1);
    expect(h3View.hasParent).toBe(false);
    expect(h3View.discrepancies).toBe(2);
  });

  test('filterLane filters by number, title, waitReason, and Draft with and without searchTextById', () => {
    const baseSnapshot = buildFactorySnapshot(
      [
        wrapOrgPage(
          ['📏 Inbox'],
          [
            makeGraphqlItem({
              id: 'c-issue',
              statusName: '📏 Inbox',
              statusUpdatedAt: '2026-10-10T09:00:00Z',
              content: makeIssueContent({ number: 321, title: 'feat: Orbital Sync Pipeline' }),
            }),
            makeGraphqlItem({
              id: 'c-draft',
              statusName: '📏 Inbox',
              statusUpdatedAt: '2026-10-10T09:10:00Z',
              content: { __typename: 'DraftIssue', title: 'Untracked scratch idea' },
            }),
          ],
        ),
      ],
      BURNDOWN_BLUEPRINT,
      NOW,
    );

    const cards: Card[] = baseSnapshot.cards.map((card) =>
      card.id === 'c-issue' ? { ...card, waitReason: 'Waiting on telemetry schema freeze' } : card,
    );

    // Empty / whitespace query returns all cards
    expect(filterLane(cards, '   ')).toHaveLength(2);

    // Without searchTextById: matches #number, number, title, waitReason, and Draft
    expect(filterLane(cards, '#321').map((c) => c.id)).toEqual(['c-issue']);
    expect(filterLane(cards, '321').map((c) => c.id)).toEqual(['c-issue']);
    expect(filterLane(cards, '  ORBITAL sync ').map((c) => c.id)).toEqual(['c-issue']);
    expect(filterLane(cards, 'schema freeze').map((c) => c.id)).toEqual(['c-issue']);
    expect(filterLane(cards, 'Draft').map((c) => c.id)).toEqual(['c-draft']);
    expect(filterLane(cards, 'nonexistent')).toEqual([]);

    // With precomputed searchTextById (O(1) per card, zero per-keystroke allocations)
    const searchTextById = new Map<string, string>(
      cards.map((card) => [
        card.id,
        `${card.number !== null ? `#${card.number}` : 'draft'} ${card.title} ${card.waitReason ?? ''}`.toLowerCase(),
      ]),
    );
    expect(filterLane(cards, 'draft', searchTextById).map((c) => c.id)).toEqual(['c-draft']);
    expect(filterLane(cards, '#321', searchTextById).map((c) => c.id)).toEqual(['c-issue']);
    expect(filterLane(cards, 'TELEMETRY', searchTextById).map((c) => c.id)).toEqual(['c-issue']);
    expect(filterLane(cards, 'missing', searchTextById)).toEqual([]);
  });

  test('factoryTotals, defaultCollapsedPhases, and decisionStations compute accurate model summaries', () => {
    const snapshot = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);

    expect(factoryTotals(snapshot)).toEqual({
      totalCards: 100,
      placedCards: 98,
      unclassifiedCount: 2,
      boardOnlyCards: 0,
      decisionCount: 5,
      discrepancyCount: 2,
    });

    expect(defaultCollapsedPhases(snapshot)).toEqual(new Set(['phase-terminal']));

    // decisionStations lists every decision station (H1/H2 only; excludes H3 Parked and P1 Panel review)
    const decisions = decisionStations(snapshot);
    expect(
      decisions.map((s) => ({ id: s.id, count: s.cardIds.length, presence: s.presence })),
    ).toEqual([
      { id: 'H1', count: 3, presence: 'board-and-blueprint' },
      { id: 'H2', count: 2, presence: 'board-and-blueprint' },
    ]);
    expect(decisions.some((s) => s.id === 'H3')).toBe(false);

    // Preserves board order when Needs human (H2) appears before Needs decision (H1)
    const reordered = buildFactorySnapshot(
      [wrapOrgPage(['🙋 Parked', '🙋 Needs human', '🙋 Needs decision'], [])],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    expect(decisionStations(reordered).map((s) => s.id)).toEqual(['H2', 'H1']);

    // Returns empty array when no station has role === 'decision'
    const noDecisionFactory: Factory = {
      ...reordered,
      stations: reordered.stations.filter((s) => s.role !== 'decision'),
    };
    expect(decisionStations(noDecisionFactory)).toEqual([]);
  });

  test('phaseRoutes aggregates inter-phase exits without duplicates and separates ticket.reconcile', () => {
    const summary = phaseRoutes(BURNDOWN_BLUEPRINT);

    // Zero duplicate (fromPhase, toPhase) pairs and zero intra-phase self-loops
    const routeKeys = new Set<string>();
    for (const route of summary.routes) {
      expect(route.fromPhase).not.toBe(route.toPhase);
      expect(route.fromPhase).not.toBe('ticket.reconcile');
      expect(route.toPhase).not.toBe('ticket.reconcile');
      expect(route.edgeCount).toBeGreaterThan(0);
      expect(route.events.length).toBeGreaterThan(0);
      const key = `${route.fromPhase}->${route.toPhase}`;
      expect(routeKeys.has(key)).toBe(false);
      routeKeys.add(key);
    }

    // Key production pipeline routes exist and group multiple underlying edges
    const workToHuman = summary.routes.find((r) => r.fromPhase === 'work' && r.toPhase === 'human');
    expect(workToHuman).toBeDefined();
    expect(workToHuman?.edgeCount).toBeGreaterThan(1);
    expect(workToHuman?.events).toContain('WORKER_VERDICT');

    expect(summary.routes.some((r) => r.fromPhase === 'ready' && r.toPhase === 'work')).toBe(true);
    expect(summary.routes.some((r) => r.fromPhase === 'work' && r.toPhase === 'review')).toBe(true);
    expect(summary.routes.some((r) => r.fromPhase === 'review' && r.toPhase === 'landing')).toBe(
      true,
    );
    expect(summary.routes.some((r) => r.fromPhase === 'landing' && r.toPhase === 'terminal')).toBe(
      true,
    );
    expect(
      summary.routes.some((r) => r.fromPhase === 'appraisal' && r.toPhase === 'dead-letters'),
    ).toBe(true);

    // ticket.reconcile is preserved separately in toReconcile and fromReconcile
    expect(summary.toReconcile.length).toBeGreaterThan(0);
    expect(summary.toReconcile.every((r) => r.toPhase === 'ticket.reconcile')).toBe(true);
    expect(summary.toReconcile.some((r) => r.fromPhase === 'waits')).toBe(true);
    expect(summary.toReconcile.some((r) => r.fromPhase === 'human')).toBe(true);
    expect(summary.toReconcile.some((r) => r.fromPhase === 'terminal')).toBe(true);

    expect(summary.fromReconcile.length).toBeGreaterThan(0);
    expect(summary.fromReconcile.every((r) => r.fromPhase === 'ticket.reconcile')).toBe(true);
    expect(summary.fromReconcile.some((r) => r.toPhase === 'appraisal')).toBe(true);
    expect(summary.fromReconcile.some((r) => r.toPhase === 'human')).toBe(true);
    expect(summary.fromReconcile.some((r) => r.toPhase === 'terminal')).toBe(true);
  });

  test('findLaneAnchorIndex locates last card in 172-card lane, filtered matches, and missing anchors', () => {
    const cards = Array.from({ length: 172 }, (_, idx) => ({
      id: `card-${idx + 1}`,
      itemType: 'issue' as const,
      repository: BASE_REPO,
      number: 5183 + idx,
      title: idx === 171 ? 'Final ticket in long lane' : `Task ${idx + 1}`,
      url: null,
      kind: 'feature' as const,
      kindSource: 'label' as const,
      trackerState: 'open' as const,
      stationId: 'A1',
      placedAtMs: NOW - idx * 1000,
      parentRepository: null,
      parentNumber: null,
      isParent: false,
      childKeys: [],
      childrenReported: null,
      blockedByKeys: [],
      blockedByTotal: null,
      waitReason: null,
      flag: null,
      discrepancy: null,
      bodyId: null,
      seatLabel: null,
      worktreePath: null,
      prNumber: null,
      prUrl: null,
      latestEvidence: null,
      labels: [],
    }));

    expect(findLaneAnchorIndex(cards, '', 'card-172')).toBe(171);
    expect(findLaneAnchorIndex(cards, 'final ticket', 'card-172')).toBe(0);
    expect(findLaneAnchorIndex(cards, '5354', 'card-172')).toBe(0);
    expect(findLaneAnchorIndex(cards, 'nonexistent', 'card-172')).toBe(-1);
    expect(findLaneAnchorIndex(cards, '', null)).toBe(-1);
  });

  test('computeStationQueueHeight budgets 13 exits at 870x535 and 1600x960, few/compact/Unclassified, and small windows without ever overflowing', () => {
    // 13 exits at 870x535 (canvasHeight = 535 - 46 - 40 = 449): summary shrinks to ~130px so queue keeps 160px target
    const narrow13 = computeStationQueueHeight({
      canvasHeight: 449,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 13,
      totalContentHeight: 8_800,
    });
    expect(narrow13.summaryCap).toBe(130);
    expect(narrow13.availableHeight).toBe(STATION_QUEUE_TARGET_H);
    expect(narrow13.listHeight).toBe(STATION_QUEUE_TARGET_H);
    expect(narrow13.fixedHeight + narrow13.summaryCap + 1 + narrow13.listHeight).toBe(449);

    // 13 exits at 1600x960 (canvasHeight = 960 - 46 - 40 = 874): summary gets up to 240px, queue gets 475px
    const wide13 = computeStationQueueHeight({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 13,
      totalContentHeight: 8_800,
    });
    expect(wide13.summaryCap).toBe(STATION_SUMMARY_MANY_EXITS_MAX_H);
    expect(wide13.availableHeight).toBe(475);
    expect(wide13.listHeight).toBe(475);
    expect(wide13.fixedHeight + wide13.summaryCap + 1 + wide13.listHeight).toBe(874);

    // Few exits (2) at 1600x960: unchanged 156px summary, 559px queue
    const fewExits = computeStationQueueHeight({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 2,
      totalContentHeight: 8_800,
    });
    expect(fewExits.summaryCap).toBe(156);
    expect(fewExits.availableHeight).toBe(559);
    expect(fewExits.listHeight).toBe(559);

    // Compact station (no exits, no presence note): 84px summary, 631px queue
    const compact = computeStationQueueHeight({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 0,
      totalContentHeight: 8_800,
    });
    expect(compact.summaryCap).toBe(84);
    expect(compact.availableHeight).toBe(631);
    expect(compact.listHeight).toBe(631);

    // Short lane clamps down snugly to content height (with 64px floor when room permits)
    const shortLane = computeStationQueueHeight({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 2,
      totalContentHeight: 144,
    });
    expect(shortLane.listHeight).toBe(144);
    const tinyLane = computeStationQueueHeight({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 2,
      totalContentHeight: 20,
    });
    expect(tinyLane.listHeight).toBe(64);

    // Unclassified has no summary strip (summaryCap = 0, full 716px queue)
    const unclassified = computeStationQueueHeight({
      canvasHeight: 874,
      hasStation: false,
      hasPresenceNote: false,
      exitCount: 0,
      totalContentHeight: 2_000,
    });
    expect(unclassified.summaryCap).toBe(0);
    expect(unclassified.availableHeight).toBe(716);
    expect(unclassified.listHeight).toBe(716);

    // Short window 870x390 (canvasHeight = 390 - 46 - 40 = 304): summary holds 60px floor, queue shrinks to 85px
    const short390 = computeStationQueueHeight({
      canvasHeight: 304,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 13,
      totalContentHeight: 8_800,
    });
    expect(short390.summaryCap).toBe(STATION_SUMMARY_MIN_H);
    expect(short390.availableHeight).toBe(85);
    expect(short390.listHeight).toBe(85);
    expect(short390.fixedHeight + short390.summaryCap + 1 + short390.listHeight).toBe(304);

    // Exact minimum room threshold (room = 60 + 1 + 48 = 109 -> canvasHeight = 267): 60px summary + 48px (1 row) queue
    const atThreshold = computeStationQueueHeight({
      canvasHeight: 267,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 13,
      totalContentHeight: 8_800,
    });
    expect(atThreshold.summaryCap).toBe(STATION_SUMMARY_MIN_H);
    expect(atThreshold.availableHeight).toBe(STATION_QUEUE_ONE_ROW_H);
    expect(atThreshold.listHeight).toBe(STATION_QUEUE_ONE_ROW_H);

    // Degenerate window below 60 + 1 + 48 room (canvasHeight = 260 -> room = 102): summary drops to 0, queue takes all 102px
    const tight = computeStationQueueHeight({
      canvasHeight: 260,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 13,
      totalContentHeight: 8_800,
    });
    expect(tight.summaryCap).toBe(0);
    expect(tight.availableHeight).toBe(102);
    expect(tight.listHeight).toBe(102);
    expect(tight.fixedHeight + tight.summaryCap + tight.listHeight).toBe(260);

    // Invariant sweep: never negative, never overflows, and keeps >= 60px summary whenever room >= 60 + 1 + 48
    const minSummaryRoom = STATION_SUMMARY_MIN_H + 1 + STATION_QUEUE_ONE_ROW_H;
    for (const canvasHeight of [1, 50, 158, 180, 260, 266, 267, 304, 320, 449, 600, 874, 1200]) {
      for (const hasStation of [false, true]) {
        for (const exitCount of [0, 2, 13]) {
          for (const totalContentHeight of [0, 20, 144, 8_800]) {
            const r = computeStationQueueHeight({
              canvasHeight,
              hasStation,
              hasPresenceNote: false,
              exitCount,
              totalContentHeight,
            });
            const divider = r.summaryCap > 0 ? 1 : 0;
            const room = Math.max(0, canvasHeight - r.fixedHeight);
            expect(r.summaryCap).toBeGreaterThanOrEqual(0);
            expect(r.availableHeight).toBeGreaterThanOrEqual(0);
            expect(r.listHeight).toBeGreaterThanOrEqual(0);
            expect(r.listHeight).toBeLessThanOrEqual(r.availableHeight);
            if (hasStation && room >= minSummaryRoom) {
              expect(r.summaryCap).toBeGreaterThanOrEqual(STATION_SUMMARY_MIN_H);
              expect(r.availableHeight).toBeGreaterThanOrEqual(STATION_QUEUE_ONE_ROW_H);
            } else {
              expect(r.summaryCap).toBe(0);
            }
            if (canvasHeight >= r.fixedHeight) {
              expect(r.fixedHeight + r.summaryCap + divider + r.listHeight).toBeLessThanOrEqual(
                canvasHeight,
              );
            } else {
              expect(r.summaryCap).toBe(0);
              expect(r.availableHeight).toBe(0);
              expect(r.listHeight).toBe(0);
            }
          }
        }
      }
    }
  });
});

describe('Factory deterministic diagram routing (orderedDiagramPhases & selectDiagramEdges)', () => {
  function makeSyntheticFactory(phases: Factory['phases'], stations: Factory['stations']): Factory {
    return {
      id: 'factory:synthetic',
      name: 'Synthetic Board',
      repository: 'example/synthetic',
      boardLabel: 'https://github.com/orgs/example/projects/1',
      blueprintVersion: 'burndown (test)',
      blueprintMismatchNote: null,
      sourceLabel: 'Test',
      refreshedAtMs: NOW,
      boardUpdatedAtMs: NOW,
      staleError: null,
      lineState: 'unknown',
      pauseReason: null,
      driverLabel: null,
      workforceOccupied: null,
      workforceCapacity: null,
      phases,
      stations,
      cards: [],
      unclassifiedCardIds: [],
      decisionCount: 0,
      discrepancyCount: 0,
    };
  }

  function makeStation(
    id: string,
    phaseId: string,
    column: Factory['phases'][number]['column'],
    exits: Factory['stations'][number]['exits'],
    presence: Factory['stations'][number]['presence'] = 'board-and-blueprint',
  ): Factory['stations'][number] {
    return {
      id,
      code: id,
      label: id,
      phaseId,
      column,
      presence,
      role: 'work',
      cardIds: [],
      oldestPlacedAtMs: null,
      exits,
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
  }

  test('orderedDiagramPhases puts right column in Human -> Panel -> Dead letters order while preserving left and center', () => {
    const snapshot = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);
    const ordered = orderedDiagramPhases(snapshot);
    expect(ordered.filter((p) => p.column === 'carving').map((p) => p.id)).toEqual([
      'phase-carving',
      'phase-waits',
    ]);
    expect(ordered.filter((p) => p.column === 'delivery').map((p) => p.id)).toEqual([
      'phase-appraisal',
      'phase-ready',
      'phase-work',
      'phase-review',
      'phase-landing',
      'phase-terminal',
    ]);
    expect(ordered.filter((p) => p.column === 'decisions').map((p) => p.id)).toEqual([
      'phase-human',
      'phase-panel',
      'phase-dead-letters',
    ]);
  });

  test('Walkthrough B blueprint overview matches deterministic policy and marks Panel route subdued when blueprint-only', () => {
    const snapshot = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);
    const edges = selectDiagramEdges(snapshot);

    expect(edges).toEqual([
      // Consecutive delivery path
      { from: 'phase-appraisal', to: 'phase-ready', stationPairs: 2, subdued: false },
      { from: 'phase-ready', to: 'phase-work', stationPairs: 1, subdued: false },
      { from: 'phase-work', to: 'phase-review', stationPairs: 2, subdued: false },
      { from: 'phase-review', to: 'phase-landing', stationPairs: 4, subdued: false },
      { from: 'phase-landing', to: 'phase-terminal', stationPairs: 1, subdued: false },
      // Left side: Carving (in + out), Waits (in only; exits via ticket.reconcile)
      { from: 'phase-appraisal', to: 'phase-carving', stationPairs: 3, subdued: false },
      { from: 'phase-carving', to: 'phase-ready', stationPairs: 3, subdued: false },
      { from: 'phase-ready', to: 'phase-waits', stationPairs: 2, subdued: false },
      // Right side: Human (in + out), Panel (blueprint-only -> subdued), Dead letters (in + out)
      { from: 'phase-work', to: 'phase-human', stationPairs: 4, subdued: false },
      { from: 'phase-human', to: 'phase-appraisal', stationPairs: 1, subdued: false },
      { from: 'phase-work', to: 'phase-panel', stationPairs: 2, subdued: true },
      { from: 'phase-landing', to: 'phase-dead-letters', stationPairs: 5, subdued: false },
      { from: 'phase-dead-letters', to: 'phase-work', stationPairs: 6, subdued: false },
    ]);

    // When a board actually includes Panel review (not blueprint-only), Panel routes are not subdued
    const allPresentPages = [
      wrapOrgPage(
        BURNDOWN_BLUEPRINT.lanes.map((l) => l.label),
        [],
      ),
    ];
    const allPresent = buildFactorySnapshot(allPresentPages, BURNDOWN_BLUEPRINT, NOW);
    const panelIn = selectDiagramEdges(allPresent).find(
      (e) => e.from === 'phase-work' && e.to === 'phase-panel',
    );
    const panelOut = selectDiagramEdges(allPresent).find(
      (e) => e.from === 'phase-panel' && e.to === 'phase-appraisal',
    );
    expect(panelIn).toEqual({
      from: 'phase-work',
      to: 'phase-panel',
      stationPairs: 2,
      subdued: false,
    });
    expect(panelOut).toEqual({
      from: 'phase-panel',
      to: 'phase-appraisal',
      stationPairs: 1,
      subdued: false,
    });
  });

  test('Rule 1-3: dedups multi-guard station pairs, never bridges delivery gaps, breaks ties by earliest delivery phase, allows same-phase return', () => {
    const phases: Factory['phases'] = [
      {
        id: 'd1',
        label: 'D1',
        column: 'delivery',
        stationIds: ['a1', 'a2'],
        collapsedByDefault: false,
      },
      { id: 'd2', label: 'D2', column: 'delivery', stationIds: ['b1'], collapsedByDefault: false },
      {
        id: 'd3',
        label: 'D3',
        column: 'delivery',
        stationIds: ['c1', 'c2'],
        collapsedByDefault: false,
      },
      {
        id: 'side',
        label: 'Side',
        column: 'carving',
        stationIds: ['s1'],
        collapsedByDefault: false,
      },
      {
        id: 'orphan',
        label: 'Orphan',
        column: 'decisions',
        stationIds: ['o1'],
        collapsedByDefault: false,
      },
    ];
    const stations = [
      // d1 has 2 stations feeding s1 (2 distinct pairs), and d1 -> d3 skips d2 (must NOT bridge d1->d2 or d2->d3!)
      makeStation('a1', 'd1', 'delivery', [
        { toStationId: 'a1', label: 'self', condition: 'SELF' }, // self-loop ignored
        { toStationId: 'a2', label: 'same-phase', condition: 'INTRA' }, // same-phase ignored
        { toStationId: 'ticket.reconcile', label: 'Reconcile', condition: 'REC' }, // internal ignored
        { toStationId: 'c1', label: 'skip', condition: 'SKIP' }, // non-consecutive delivery
        { toStationId: 's1', label: 'g1', condition: 'EV (g1)' },
        { toStationId: 's1', label: 'g2', condition: 'EV (g2)' },
        { toStationId: 's1', label: 'g3', condition: 'EV (g3)' }, // 3 guards = 1 pair!
      ]),
      makeStation('a2', 'd1', 'delivery', [
        { toStationId: 's1', label: 'from a2', condition: 'EV' }, // 2nd distinct pair d1 -> side
      ]),
      // d2 is disconnected from d1, connects forward to d3
      makeStation('b1', 'd2', 'delivery', [
        { toStationId: 'c1', label: 'forward', condition: 'NEXT' },
      ]),
      // d3 ALSO has 2 distinct pairs feeding s1 (ties d1 at 2 -> earliest delivery phase d1 MUST win!)
      makeStation('c1', 'd3', 'delivery', [
        { toStationId: 's1', label: 'c1->s1', condition: 'EV' },
      ]),
      makeStation('c2', 'd3', 'delivery', [
        { toStationId: 's1', label: 'c2->s1', condition: 'EV' },
      ]),
      // s1 returns to d1 (same phase that supplied entry) and d3 (tie at 1 -> earliest d1 wins)
      makeStation('s1', 'side', 'carving', [
        { toStationId: 'a1', label: 'back d1', condition: 'RET' },
        { toStationId: 'c1', label: 'back d3', condition: 'RET' },
      ]),
      // orphan has no delivery links at all -> omitted in both directions
      makeStation('o1', 'orphan', 'decisions', [
        { toStationId: 'ticket.reconcile', label: 'Reconcile', condition: 'REC' },
      ]),
    ];

    const factory = makeSyntheticFactory(phases, stations);
    const overview = selectDiagramEdges(factory);

    expect(overview).toEqual([
      // Only d2->d3 is directly connected; d1->d2 is NOT bridged even though d1->d3 exists
      { from: 'd2', to: 'd3', stationPairs: 1, subdued: false },
      // Tie (2 vs 2) between d1 and d3 broken by earliest delivery phase (d1)
      { from: 'd1', to: 'side', stationPairs: 2, subdued: false },
      // Return to same phase d1 allowed; tie (1 vs 1) with d3 broken by earliest (d1)
      { from: 'side', to: 'd1', stationPairs: 1, subdued: false },
    ]);
  });

  test('Rule 4 (delivery-to-delivery subdued): consecutive delivery route is subdued when all pairs hit blueprint-only, not subdued when any pair is available', () => {
    const phases: Factory['phases'] = [
      {
        id: 'd1',
        label: 'D1',
        column: 'delivery',
        stationIds: ['a1', 'a2'],
        collapsedByDefault: false,
      },
      {
        id: 'd2',
        label: 'D2',
        column: 'delivery',
        stationIds: ['b1', 'b2'],
        collapsedByDefault: false,
      },
    ];

    // All target stations in d2 are blueprint-only (Unavailable) -> delivery connector must be subdued
    const allUnavailable = makeSyntheticFactory(phases, [
      makeStation('a1', 'd1', 'delivery', [{ toStationId: 'b1', label: 'B1', condition: 'NEXT' }]),
      makeStation('a2', 'd1', 'delivery', [{ toStationId: 'b2', label: 'B2', condition: 'NEXT' }]),
      makeStation('b1', 'd2', 'delivery', [], 'blueprint-only'),
      makeStation('b2', 'd2', 'delivery', [], 'blueprint-only'),
    ]);
    expect(selectDiagramEdges(allUnavailable)).toEqual([
      { from: 'd1', to: 'd2', stationPairs: 2, subdued: true },
    ]);

    // A single available (board-and-blueprint) station pair alongside a blueprint-only pair makes it not subdued
    const mixed = makeSyntheticFactory(phases, [
      makeStation('a1', 'd1', 'delivery', [{ toStationId: 'b1', label: 'B1', condition: 'NEXT' }]),
      makeStation('a2', 'd1', 'delivery', [{ toStationId: 'b2', label: 'B2', condition: 'NEXT' }]),
      makeStation('b1', 'd2', 'delivery', [], 'blueprint-only'),
      makeStation('b2', 'd2', 'delivery', [], 'board-and-blueprint'),
    ]);
    expect(selectDiagramEdges(mixed)).toEqual([
      { from: 'd1', to: 'd2', stationPairs: 2, subdued: false },
    ]);
  });

  test('Rule 4-5: routes stay invariant across card counts; phase focus shows all phase exits; station focus restricts to that station only', () => {
    const emptyBoard = buildFactorySnapshot(
      [
        wrapOrgPage(
          BURNDOWN_BLUEPRINT.lanes.filter((l) => l.key !== 'P1').map((l) => l.label),
          [],
        ),
      ],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    const loadedBoard = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);
    expect(selectDiagramEdges(emptyBoard)).toEqual(selectDiagramEdges(loadedBoard));

    // Phase focus on phase-appraisal returns every distinct outgoing inter-phase destination
    const appraisalPhaseEdges = selectDiagramEdges(loadedBoard, {
      focusPhaseId: 'phase-appraisal',
    });
    const appraisalTargets = appraisalPhaseEdges.map((e) => e.to).sort();
    expect(appraisalTargets).toContain('phase-carving');
    expect(appraisalTargets).toContain('phase-ready');
    expect(appraisalTargets).toContain('phase-terminal');
    expect(appraisalTargets).toContain('phase-human');
    expect(appraisalTargets).toContain('phase-dead-letters');
    expect(appraisalPhaseEdges.every((e) => e.from === 'phase-appraisal')).toBe(true);

    // Station focus on A1 (Inbox) restricts strictly to A1's single inter-phase exit (phase-work),
    // excluding sibling A2/A3 exits (carving, ready, terminal, human, panel, dead-letters).
    const a1Edges = selectDiagramEdges(loadedBoard, { focusStationId: 'A1' });
    expect(a1Edges).toEqual([
      { from: 'phase-appraisal', to: 'phase-work', stationPairs: 1, subdued: false },
    ]);

    // Station focus on A3 (Confirming close) includes terminal/carving/human/ready/dead-letters,
    // and excludes A1's exit (phase-work) and A2's exit (phase-panel).
    const a3Edges = selectDiagramEdges(loadedBoard, { focusStationId: 'A3' });
    const a3Targets = a3Edges.map((e) => e.to);
    expect(a3Targets).toContain('phase-terminal');
    expect(a3Targets).not.toContain('phase-work');
    expect(a3Targets).not.toContain('phase-panel');

    // Unknown station returns empty list
    expect(selectDiagramEdges(loadedBoard, { focusStationId: 'DOES_NOT_EXIST' })).toEqual([]);
  });

  test('demo factory produces valid branching overview edges with all endpoints in orderedDiagramPhases', () => {
    const demo = buildDemoSnapshot(NOW);
    const demoFactory = demo.factories[0];
    expect(demoFactory).toBeDefined();
    if (!demoFactory) return;

    const phaseIds = new Set(orderedDiagramPhases(demoFactory).map((p) => p.id));
    const edges = selectDiagramEdges(demoFactory);
    expect(edges.length).toBeGreaterThanOrEqual(5);
    for (const edge of edges) {
      expect(phaseIds.has(edge.from)).toBe(true);
      expect(phaseIds.has(edge.to)).toBe(true);
      expect(edge.from).not.toBe(edge.to);
      expect(edge.stationPairs).toBeGreaterThan(0);
    }
  });

  test('partitionPhaseStations and estimatePhaseBlockHeight compute exact heights for collapsed, unavailable, active, empty, and promoted stations', () => {
    const headerPlusBorder = PHASE_HEADER_H + 2;
    const sActive = { ...makeStation('A1', 'phase-a', 'delivery', []), cardIds: ['c1', 'c2'] };
    const sEmpty1 = makeStation('A2', 'phase-a', 'delivery', []);
    const sEmpty2 = makeStation('A3', 'phase-a', 'delivery', []);
    const sBoardOnly = makeStation('B_EXTRA', 'phase-a', 'delivery', [], 'board-only');
    const sUnavail = makeStation('P1', 'phase-p', 'decisions', [], 'blueprint-only');

    // Collapsed phase -> header + border only
    expect(
      estimatePhaseBlockHeight([sActive, sEmpty1], undefined, {
        collapsed: true,
        selection: { kind: 'none' },
        family: null,
      }),
    ).toBe(headerPlusBorder);

    // Empty station list -> header + border only
    expect(
      estimatePhaseBlockHeight([], undefined, {
        collapsed: false,
        selection: { kind: 'none' },
        family: null,
      }),
    ).toBe(headerPlusBorder);

    // All blueprint-only (Unavailable) phase -> header + border only
    const unavailPart = partitionPhaseStations([sUnavail], undefined, { kind: 'none' }, null);
    expect(unavailPart.allUnavailable).toBe(true);
    expect(
      estimatePhaseBlockHeight([sUnavail], undefined, {
        collapsed: false,
        selection: { kind: 'none' },
        family: null,
      }),
    ).toBe(headerPlusBorder);

    // 1 active + 2 empty stations -> 1 full row + 1 compact empty strip
    const normalPart = partitionPhaseStations(
      [sActive, sEmpty1, sEmpty2],
      undefined,
      { kind: 'none' },
      null,
    );
    expect(normalPart.fullStations.map((s) => s.id)).toEqual(['A1']);
    expect(normalPart.emptyStations.map((s) => s.id)).toEqual(['A2', 'A3']);
    expect(
      estimatePhaseBlockHeight([sActive, sEmpty1, sEmpty2], undefined, {
        collapsed: false,
        selection: { kind: 'none' },
        family: null,
      }),
    ).toBe(headerPlusBorder + PHASE_BODY_PAD_Y + STATION_ROW_H + EMPTY_STRIP_H);

    // Selecting an empty station promotes it from empty strip to a full row
    const promoted = partitionPhaseStations(
      [sActive, sEmpty1, sEmpty2],
      undefined,
      { kind: 'station', factoryId: 'f', stationId: 'A2' },
      null,
    );
    expect(promoted.fullStations.map((s) => s.id)).toEqual(['A1', 'A2']);
    expect(promoted.emptyStations.map((s) => s.id)).toEqual(['A3']);
    expect(
      estimatePhaseBlockHeight([sActive, sEmpty1, sEmpty2], undefined, {
        collapsed: false,
        selection: { kind: 'station', factoryId: 'f', stationId: 'A2' },
        family: null,
      }),
    ).toBe(headerPlusBorder + PHASE_BODY_PAD_Y + 2 * STATION_ROW_H + EMPTY_STRIP_H);

    // Board-only empty station always renders as a full row; no empty strip when no other empty stations remain
    expect(
      estimatePhaseBlockHeight([sActive, sBoardOnly], undefined, {
        collapsed: false,
        selection: { kind: 'none' },
        family: null,
      }),
    ).toBe(headerPlusBorder + PHASE_BODY_PAD_Y + 2 * STATION_ROW_H);
  });

  test('resolveStationExitTarget classifies board stations as clickable, blueprint-only as unavailable, and internal steps as routing-step', () => {
    const sBoard = makeStation('B1', 'phase-ready', 'delivery', [], 'board-and-blueprint');
    const sBoardOnly = makeStation(
      'board:custom',
      'phase-board-only',
      'decisions',
      [],
      'board-only',
    );
    const sUnavail = makeStation('P1', 'phase-panel', 'decisions', [], 'blueprint-only');
    const byId = new Map([
      [sBoard.id, sBoard],
      [sBoardOnly.id, sBoardOnly],
      [sUnavail.id, sUnavail],
    ]);

    expect(
      resolveStationExitTarget({ toStationId: 'B1', label: 'Ready', condition: 'NEXT' }, byId),
    ).toEqual({ kind: 'station', station: sBoard });

    expect(
      resolveStationExitTarget(
        { toStationId: 'board:custom', label: 'Custom', condition: 'CUSTOM' },
        byId,
      ),
    ).toEqual({ kind: 'station', station: sBoardOnly });

    expect(
      resolveStationExitTarget(
        { toStationId: 'P1', label: 'Panel review', condition: 'PANEL' },
        byId,
      ),
    ).toEqual({ kind: 'unavailable', station: sUnavail });

    expect(
      resolveStationExitTarget(
        { toStationId: 'ticket.reconcile', label: 'Reconcile', condition: 'REC' },
        byId,
      ),
    ).toEqual({ kind: 'routing-step', targetId: 'ticket.reconcile' });
  });

  test('refresh policy enforces open, 5-minute cadence while visible, never while checking, never overlapping, and activeLoadedFactory extracts only complete snapshots', () => {
    const base = {
      hasConfig: true,
      demoMode: false,
      isChecking: false,
      isVisible: true,
      inFlight: false,
      lastAttemptAtMs: null as number | null,
      nowMs: NOW,
    };

    // Opens cleanly on first check
    expect(shouldAutoRefreshFactory(base)).toBe(true);
    // Blocks under 5 minutes
    expect(
      shouldAutoRefreshFactory({ ...base, lastAttemptAtMs: NOW - FACTORY_REFRESH_INTERVAL_MS + 1 }),
    ).toBe(false);
    // Allows at exactly 5 minutes
    expect(
      shouldAutoRefreshFactory({ ...base, lastAttemptAtMs: NOW - FACTORY_REFRESH_INTERVAL_MS }),
    ).toBe(true);
    // Blocks when hidden, checking, inFlight, demo, or unconfigured
    expect(shouldAutoRefreshFactory({ ...base, isVisible: false })).toBe(false);
    expect(shouldAutoRefreshFactory({ ...base, isChecking: true })).toBe(false);
    expect(shouldAutoRefreshFactory({ ...base, inFlight: true })).toBe(false);
    expect(shouldAutoRefreshFactory({ ...base, demoMode: true })).toBe(false);
    expect(shouldAutoRefreshFactory({ ...base, hasConfig: false })).toBe(false);

    // Manual refresh policy
    expect(
      canStartManualFactoryRefresh({
        hasConfig: true,
        demoMode: false,
        isChecking: false,
        inFlight: false,
      }),
    ).toBe(true);
    expect(
      canStartManualFactoryRefresh({
        hasConfig: true,
        demoMode: false,
        isChecking: true,
        inFlight: false,
      }),
    ).toBe(false);
    expect(
      canStartManualFactoryRefresh({
        hasConfig: true,
        demoMode: false,
        isChecking: false,
        inFlight: true,
      }),
    ).toBe(false);
    expect(
      canStartManualFactoryRefresh({
        hasConfig: false,
        demoMode: false,
        isChecking: false,
        inFlight: false,
      }),
    ).toBe(false);

    // activeLoadedFactory
    const snap = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);
    expect(activeLoadedFactory({ kind: 'never-loaded' })).toBeNull();
    expect(activeLoadedFactory({ kind: 'failed', failure: 'boom' })).toBeNull();
    expect(activeLoadedFactory({ kind: 'loading', previous: null })).toBeNull();
    expect(
      activeLoadedFactory({ kind: 'loading', previous: { factory: snap, fetchedAtMs: NOW } }),
    ).toBe(snap);
    expect(
      activeLoadedFactory({ kind: 'ready', current: { factory: snap, fetchedAtMs: NOW } }),
    ).toBe(snap);
    expect(
      activeLoadedFactory({
        kind: 'stale',
        current: { factory: snap, fetchedAtMs: NOW },
        failure: 'timeout',
      }),
    ).toBe(snap);
  });

  test('matches leading-emoji variants, fieldValueByName fallback, colliding board-only slugs, multi-repo derivation, subIssuesSummary parent flag, and deduped blockers', () => {
    const page = {
      data: {
        organization: {
          projectV2: {
            title: 'Multi Repo Board',
            url: BOARD_URL,
            updatedAt: '2026-12-29T12:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Status',
                  options: [
                    // Leading emoji differs from blueprint label; matched via stripLeadingEmoji
                    { id: 'o1', name: '🚀 Inbox', color: 'BLUE' },
                    // Two distinct board-only statuses that normalize to the same slug
                    { id: 'o2', name: 'Hotfix!', color: 'RED' },
                    { id: 'o3', name: 'Hotfix?', color: 'ORANGE' },
                  ],
                },
              ],
            },
            items: {
              totalCount: 3,
              nodes: [
                {
                  id: 'item-1',
                  // Uses fieldValueByName fallback (no status alias)
                  fieldValueByName: { name: '🚀 Inbox', updatedAt: '2026-12-29T10:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 10,
                    title: 'Parent with external children',
                    url: `https://github.com/${BASE_ORG}/repo-a/issues/10`,
                    state: 'OPEN',
                    subIssuesSummary: { total: 3, completed: 1 },
                    blockedBy: {
                      nodes: [
                        {
                          number: 99,
                          state: 'OPEN',
                          repository: { nameWithOwner: `${BASE_ORG}/repo-a` },
                        },
                        {
                          number: 99,
                          state: 'OPEN',
                          repository: { nameWithOwner: `${BASE_ORG}/repo-a` },
                        },
                        {
                          number: 100,
                          state: 'OPEN',
                          repository: { nameWithOwner: `${BASE_ORG}/repo-b` },
                        },
                        // Missing repository on blocker is ignored (never guessed as local)
                        { number: 101, state: 'OPEN' },
                      ],
                    },
                  },
                },
                {
                  id: 'item-2',
                  status: { name: 'Hotfix!', updatedAt: '2026-12-29T11:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 11,
                    title: 'Second repo card',
                    url: `https://github.com/${BASE_ORG}/repo-b/issues/11`,
                    state: 'OPEN',
                  },
                },
                {
                  id: 'item-3',
                  status: { name: 'Hotfix?', updatedAt: '2026-12-29T11:30:00Z' },
                  content: { __typename: 'DraftIssue', title: 'Draft in colliding status' },
                },
              ],
            },
          },
        },
      },
    };

    const factory = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);

    // Stripped emoji matched blueprint lane A1 (Inbox)
    const a1 = factory.stations.find((s) => s.id === 'A1');
    expect(a1?.presence).toBe('board-and-blueprint');
    expect(a1?.cardIds).toEqual(['item-1']);

    // Board-only slug collision disambiguated cleanly
    const boardOnly = factory.stations.filter((s) => s.presence === 'board-only');
    expect(boardOnly.map((s) => s.id)).toEqual(['board:hotfix', 'board:hotfix-2']);
    expect(boardOnly[0]?.cardIds).toEqual(['item-2']);
    expect(boardOnly[1]?.cardIds).toEqual(['item-3']);

    // Multi-repo count formatting
    expect(factory.repository).toBe(`${BASE_ORG} (2 repos)`);

    // subIssuesSummary.total > 0 marks isParent even when no children are on this board
    const card1 = factory.cards.find((c) => c.id === 'item-1');
    expect(card1?.isParent).toBe(true);
    expect(card1?.childKeys).toEqual([]);
    expect(card1?.blockedByKeys).toEqual([`${BASE_ORG}/repo-a#99`, `${BASE_ORG}/repo-b#100`]);
  });

  test('stationView prioritizes family cards within limit, partitionPhaseStations promotes empty parent station, and computeStationQueueHeight applies many-exits cap at exactly 4 exits', () => {
    const snap = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);
    const a1 = snap.stations.find((s) => s.id === 'A1');
    const a2 = snap.stations.find((s) => s.id === 'A2');
    expect(a1).toBeDefined();
    expect(a2).toBeDefined();
    if (!(a1 && a2)) return;

    // Synthesize 4 cards in A1 where the 4th card belongs to a highlighted family
    const cards: Card[] = [1, 2, 3, 4].map((n) => ({
      id: `c-${n}`,
      itemType: 'issue',
      repository: BASE_REPO,
      number: n,
      title: `Card ${n}`,
      kind: 'feature',
      kindSource: null,
      stationId: a1.id,
      trackerState: 'open',
      discrepancy: null,
      flag: null,
      isParent: false,
      parentRepository: n === 4 ? BASE_REPO : null,
      parentNumber: n === 4 ? 900 : null,
      childKeys: [],
      childrenReported: null,
      blockedByKeys: [],
      blockedByTotal: null,
      waitReason: null,
      placedAtMs: NOW,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber: null,
      prUrl: null,
      url: null,
      latestEvidence: null,
    }));
    const stationWith4 = { ...a1, cardIds: cards.map((c) => c.id) };
    const family = {
      familyKey: `${BASE_REPO}#900`,
      epicNumber: 900,
      epicRepository: BASE_REPO,
      parentIssueId: null,
      parentStationId: a2.id,
      childIssueIds: ['c-4'],
      childIssueIdSet: new Set(['c-4']),
      memberIssueIdSet: new Set(['c-4']),
      blockingKeys: [],
      byStation: [],
    };

    // With limit=2, family child c-4 is prioritized ahead of unrelated cards
    const view = stationView({ ...snap, cards, stations: [stationWith4] }, stationWith4, {
      limit: 2,
      family,
    });
    expect(view.shown.map((c) => c.id)).toEqual(['c-4', 'c-1']);
    expect(view.familyCount).toBe(1);

    // H3: stationView and partitionPhaseStations read family.childIssueIdSet directly without rebuilding a Set
    const setOnlyFamily = {
      ...family,
      parentStationId: null,
      childIssueIds: [],
      childIssueIdSet: new Set(['c-4']),
    };
    const setOnlyView = stationView({ ...snap, cards, stations: [stationWith4] }, stationWith4, {
      limit: 2,
      family: setOnlyFamily,
    });
    expect(setOnlyView.shown.map((c) => c.id)).toEqual(['c-4', 'c-1']);
    expect(setOnlyView.familyCount).toBe(1);
    const setOnlyStation = { ...a2, presence: 'board-and-blueprint' as const, cardIds: ['c-4'] };
    const setOnlyPart = partitionPhaseStations(
      [setOnlyStation],
      new Map([[setOnlyStation.id, []]]),
      { kind: 'none' },
      setOnlyFamily,
    );
    expect(setOnlyPart.fullStations.map((s) => s.id)).toEqual([a2.id]);

    // Empty station A2 is promoted to fullStations when family.parentStationId matches it
    const emptyA2 = { ...a2, presence: 'board-and-blueprint' as const, cardIds: [] };
    const part = partitionPhaseStations(
      [emptyA2],
      new Map([[emptyA2.id, []]]),
      { kind: 'none' },
      family,
    );
    expect(part.fullStations.map((s) => s.id)).toEqual([emptyA2.id]);
    expect(part.emptyStations).toEqual([]);

    // Exact boundary: exitCount === 4 triggers many-exits 240px summary cap (3 stays 156px)
    const threeExits = computeStationQueueHeight({
      canvasHeight: 900,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 3,
      totalContentHeight: 400,
    });
    const fourExits = computeStationQueueHeight({
      canvasHeight: 900,
      hasStation: true,
      hasPresenceNote: false,
      exitCount: 4,
      totalContentHeight: 400,
    });
    expect(threeExits.summaryCap).toBe(156);
    expect(fourExits.summaryCap).toBe(STATION_SUMMARY_MANY_EXITS_MAX_H);
  });

  test('Polish P6, P8 & F2: computeStationSummaryLayout uses exact measured block heights, pages overflowing exits into whole rows, and demo recovery phase reads "Recovery"', () => {
    // Pin single-source exported block heights matching real-window measurements
    expect([
      STATION_METRICS_ROW_H,
      STATION_UNAVAILABLE_LINE_H,
      STATION_PRESENCE_NOTE_TITLE_H,
      STATION_PRESENCE_NOTE_BODY_LINES,
      STATION_PRESENCE_NOTE_BODY_LINE_H,
      STATION_PRESENCE_NOTE_BODY_H,
      STATION_PRESENCE_NOTE_H,
      STATION_EXITS_HEADER_H,
      STATION_EXIT_ROW_H,
    ]).toEqual([45, 19, 18, 3, 19, 57, 94, 22, 22]);

    // 1. None when cap is 0 or no summary content exists
    expect(
      computeStationSummaryLayout({
        summaryCap: 0,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'none', visibleExitRows: 0, naturalHeight: 0 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 130,
        hasPresenceNote: false,
        hasMetricCells: false,
        hasUnavailableLine: false,
        exitCount: 0,
      }),
    ).toEqual({ mode: 'none', visibleExitRows: 0, naturalHeight: 0 });

    // 2. Five exact measured natural-height totals: 122 (1 exit), 146 (2 exits), 242 (6 exits),
    // 161 (long note + metrics), 184 (long note + metrics + missing line) with +/- 1px boundaries
    expect(
      computeStationSummaryLayout({
        summaryCap: 130,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'fit', visibleExitRows: 1, naturalHeight: 122 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 122,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'fit', visibleExitRows: 1, naturalHeight: 122 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 121,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'scroll-all', visibleExitRows: 1, naturalHeight: 122 });

    expect(
      computeStationSummaryLayout({
        summaryCap: 146,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 2,
      }),
    ).toEqual({ mode: 'fit', visibleExitRows: 2, naturalHeight: 146 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 145,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 2,
      }),
    ).toEqual({ mode: 'paged-exits', visibleExitRows: 1, naturalHeight: 146 });

    expect(
      computeStationSummaryLayout({
        summaryCap: 242,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 6,
      }),
    ).toEqual({ mode: 'fit', visibleExitRows: 6, naturalHeight: 242 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 241,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 6,
      }),
    ).toEqual({ mode: 'paged-exits', visibleExitRows: 5, naturalHeight: 242 });

    expect(
      computeStationSummaryLayout({
        summaryCap: 161,
        hasPresenceNote: true,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 0,
      }),
    ).toEqual({ mode: 'fit', visibleExitRows: 0, naturalHeight: 161 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 160,
        hasPresenceNote: true,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 0,
      }),
    ).toEqual({ mode: 'scroll-all', visibleExitRows: 0, naturalHeight: 161 });

    expect(
      computeStationSummaryLayout({
        summaryCap: 184,
        hasPresenceNote: true,
        hasMetricCells: true,
        hasUnavailableLine: true,
        exitCount: 0,
      }),
    ).toEqual({ mode: 'fit', visibleExitRows: 0, naturalHeight: 184 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 183,
        hasPresenceNote: true,
        hasMetricCells: true,
        hasUnavailableLine: true,
        exitCount: 0,
      }),
    ).toEqual({ mode: 'scroll-all', visibleExitRows: 0, naturalHeight: 184 });

    // 3. 13 exits: 650x535 (cap 130 -> 1 row), 1600x960 Demo 3 metrics (cap 240 -> 5 rows), Live unavailableLine (cap 216 -> 6 rows)
    expect(
      computeStationSummaryLayout({
        summaryCap: 130,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 13,
      }),
    ).toEqual({ mode: 'paged-exits', visibleExitRows: 1, naturalHeight: 410 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 240,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 13,
      }),
    ).toEqual({ mode: 'paged-exits', visibleExitRows: 5, naturalHeight: 410 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 216,
        hasPresenceNote: false,
        hasMetricCells: false,
        hasUnavailableLine: true,
        exitCount: 13,
      }),
    ).toEqual({ mode: 'paged-exits', visibleExitRows: 6, naturalHeight: 384 });

    // 4. F3 scroll-all rule: whole summary scrolls, and when exits > 1 visibleExitRows is capped to 1
    // so computeStationExitWindow pages exits 1 whole row at a time (both at 870x390 cap 60 with 13 exits
    // and any scroll-all overflow with multiple exits, e.g. note + metrics + 2 exits at cap 156);
    // single exit in scroll-all keeps visibleExitRows 1 (unpaged in computeStationExitWindow)
    expect(
      computeStationSummaryLayout({
        summaryCap: 60,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 13,
      }),
    ).toEqual({ mode: 'scroll-all', visibleExitRows: 1, naturalHeight: 410 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 60,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'scroll-all', visibleExitRows: 1, naturalHeight: 122 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 156,
        hasPresenceNote: true,
        hasMetricCells: true,
        hasUnavailableLine: false,
        exitCount: 2,
      }),
    ).toEqual({ mode: 'scroll-all', visibleExitRows: 1, naturalHeight: 246 });

    // 5. Presence note (94) + unavailable line (19) + 1 exit: 16 + (94 + 6 + 19) + 13 + 26 + 22 = 196
    expect(
      computeStationSummaryLayout({
        summaryCap: 196,
        hasPresenceNote: true,
        hasMetricCells: false,
        hasUnavailableLine: true,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'fit', visibleExitRows: 1, naturalHeight: 196 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 195,
        hasPresenceNote: true,
        hasMetricCells: false,
        hasUnavailableLine: true,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'scroll-all', visibleExitRows: 1, naturalHeight: 196 });

    // 6. Partial metrics (45 + 4 + 19 = 68) + 1 exit: 16 + 68 + 13 + 26 + 22 = 145
    expect(
      computeStationSummaryLayout({
        summaryCap: 145,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: true,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'fit', visibleExitRows: 1, naturalHeight: 145 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 144,
        hasPresenceNote: false,
        hasMetricCells: true,
        hasUnavailableLine: true,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'scroll-all', visibleExitRows: 1, naturalHeight: 145 });

    // 7. Exits only (no top content -> no divider): 16 + 26 + 22 = 64
    expect(
      computeStationSummaryLayout({
        summaryCap: 64,
        hasPresenceNote: false,
        hasMetricCells: false,
        hasUnavailableLine: false,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'fit', visibleExitRows: 1, naturalHeight: 64 });
    expect(
      computeStationSummaryLayout({
        summaryCap: 63,
        hasPresenceNote: false,
        hasMetricCells: false,
        hasUnavailableLine: false,
        exitCount: 1,
      }),
    ).toEqual({ mode: 'scroll-all', visibleExitRows: 1, naturalHeight: 64 });

    // 8. Pure exit window & stepping (F2): 13 exits at 1 row and 6 rows (first, middle, last, clamped)
    expect(computeStationExitWindow(0, 1, 13)).toEqual({
      start: 0,
      end: 1,
      count: 1,
      total: 13,
      paged: true,
      rangeText: '1 to 1 of 13',
      canPrev: false,
      canNext: true,
    });
    expect(computeStationExitWindow(6, 1, 13)).toEqual({
      start: 6,
      end: 7,
      count: 1,
      total: 13,
      paged: true,
      rangeText: '7 to 7 of 13',
      canPrev: true,
      canNext: true,
    });
    expect(computeStationExitWindow(12, 1, 13)).toEqual({
      start: 12,
      end: 13,
      count: 1,
      total: 13,
      paged: true,
      rangeText: '13 to 13 of 13',
      canPrev: true,
      canNext: false,
    });
    expect(computeStationExitWindow(0, 6, 13)).toEqual({
      start: 0,
      end: 6,
      count: 6,
      total: 13,
      paged: true,
      rangeText: '1 to 6 of 13',
      canPrev: false,
      canNext: true,
    });
    expect(computeStationExitWindow(3, 6, 13)).toEqual({
      start: 3,
      end: 9,
      count: 6,
      total: 13,
      paged: true,
      rangeText: '4 to 9 of 13',
      canPrev: true,
      canNext: true,
    });
    expect(computeStationExitWindow(7, 6, 13)).toEqual({
      start: 7,
      end: 13,
      count: 6,
      total: 13,
      paged: true,
      rangeText: '8 to 13 of 13',
      canPrev: true,
      canNext: false,
    });
    // Out-of-bounds clamp (e.g. widened from 1 row at start 10 to 6 rows -> clamps to 7; negative clamps to 0)
    expect(computeStationExitWindow(10, 6, 13)).toEqual({
      start: 7,
      end: 13,
      count: 6,
      total: 13,
      paged: true,
      rangeText: '8 to 13 of 13',
      canPrev: true,
      canNext: false,
    });
    expect(computeStationExitWindow(-5, 6, 13).start).toBe(0);
    // Unpaged and empty cases
    expect(computeStationExitWindow(0, 2, 2)).toEqual({
      start: 0,
      end: 2,
      count: 2,
      total: 2,
      paged: false,
      rangeText: null,
      canPrev: false,
      canNext: false,
    });
    expect(computeStationExitWindow(0, 1, 0)).toEqual({
      start: 0,
      end: 0,
      count: 0,
      total: 0,
      paged: false,
      rangeText: null,
      canPrev: false,
      canNext: false,
    });
    // Page stepping (Prev/Next): 13 exits at 6 rows steps 0 -> 6 -> 7 (1 to 6, 7 to 12, 8 to 13) and back 7 -> 1 -> 0
    expect(stepStationExitStart(0, 1, 'page', 6, 13)).toBe(6);
    expect(computeStationExitWindow(6, 6, 13).rangeText).toBe('7 to 12 of 13');
    expect(stepStationExitStart(6, 1, 'page', 6, 13)).toBe(7);
    expect(computeStationExitWindow(7, 6, 13).rangeText).toBe('8 to 13 of 13');
    expect(stepStationExitStart(7, 1, 'page', 6, 13)).toBe(7);
    expect(stepStationExitStart(7, -1, 'page', 6, 13)).toBe(1);
    expect(stepStationExitStart(1, -1, 'page', 6, 13)).toBe(0);
    expect(stepStationExitStart(0, -1, 'page', 6, 13)).toBe(0);
    // Page stepping at 1 row = 1 row
    expect(stepStationExitStart(0, 1, 'page', 1, 13)).toBe(1);
    expect(stepStationExitStart(12, 1, 'page', 1, 13)).toBe(12);
    expect(stepStationExitStart(12, -1, 'page', 1, 13)).toBe(11);
    // Single-row stepping (wheel) with boundary clamping
    expect(stepStationExitStart(0, -1, 'row', 6, 13)).toBe(0);
    expect(stepStationExitStart(0, 1, 'row', 6, 13)).toBe(1);
    expect(stepStationExitStart(1, 1, 'row', 6, 13)).toBe(2);
    expect(stepStationExitStart(10, -1, 'row', 6, 13)).toBe(6); // clamped from 10 -> 7 before stepping -1 -> 6
    expect(stepStationExitStart(0, 1, 'row', 1, 0)).toBe(0);

    // P8: Demo recovery phase is labeled 'Recovery' (not 'Recovery (DLQ)')
    const demo = buildDemoSnapshot(1_760_000_000_000);
    const dlqPhase = demo.factories[0]?.phases.find((p) => p.id === 'phase-dlq');
    expect(dlqPhase?.label).toBe('Recovery');
  });

  test('F4 cap-raise rule: resolveStationInspectorLayout raises cap to naturalHeight for non-exit-overflow summaries when >= 132px (2 detail rows) remains for queue, and never grows cap for paged exits', () => {
    expect(STATION_QUEUE_DETAIL_ROW_H).toBe(66);
    expect(STATION_QUEUE_TWO_DETAIL_ROWS_H).toBe(132);

    // 1. Tall board-only note + metrics (natural 161 vs 156 cap at 1600x960, canvasHeight = 874) -> raises to 161, fit
    const tallNote = resolveStationInspectorLayout({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: true,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 0,
      totalContentHeight: 1000,
    });
    expect(tallNote.summaryCap).toBe(161);
    expect(tallNote.availableHeight).toBe(874 - 158 - 161 - 1);
    expect(tallNote.listHeight).toBe(554);
    expect(tallNote.summaryLayout).toEqual({
      mode: 'fit',
      visibleExitRows: 0,
      naturalHeight: 161,
    });

    // 2. Tall board-only note + metrics + missing line (natural 184 vs 156 cap at 1600x960) -> raises to 184, fit
    const tallNoteMissing = resolveStationInspectorLayout({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: true,
      hasMetricCells: true,
      hasUnavailableLine: true,
      exitCount: 0,
      totalContentHeight: 1000,
    });
    expect(tallNoteMissing.summaryCap).toBe(184);
    expect(tallNoteMissing.availableHeight).toBe(874 - 158 - 184 - 1);
    expect(tallNoteMissing.summaryLayout).toEqual({
      mode: 'fit',
      visibleExitRows: 0,
      naturalHeight: 184,
    });

    // 3. 650x535 (canvasHeight = 449, room = 291, baseCap = 130): 1 exit + partial metrics + missing line
    // needs 145 -> leaves 291 - 145 - 1 = 145 >= 132 for the queue -> raises to 145, fit
    const narrowSingleMissing = resolveStationInspectorLayout({
      canvasHeight: 449,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: true,
      exitCount: 1,
      totalContentHeight: 1000,
    });
    expect(narrowSingleMissing.summaryCap).toBe(145);
    expect(narrowSingleMissing.availableHeight).toBe(145);
    expect(narrowSingleMissing.listHeight).toBe(145);
    expect(narrowSingleMissing.summaryLayout).toEqual({
      mode: 'fit',
      visibleExitRows: 1,
      naturalHeight: 145,
    });
    // Short lane content inside raised cap still honors STATION_QUEUE_SHORT_FLOOR_H (64)
    const narrowShortLane = resolveStationInspectorLayout({
      canvasHeight: 449,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: true,
      exitCount: 1,
      totalContentHeight: 0,
    });
    expect(narrowShortLane.listHeight).toBe(64);

    // 4. Exact 132 / 131 queue-room boundary (naturalHeight = 145: canvasHeight 436 -> queue room 132 raises; 435 -> 131 does not)
    const atBoundary132 = resolveStationInspectorLayout({
      canvasHeight: 436,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: true,
      exitCount: 1,
      totalContentHeight: 1000,
    });
    expect(atBoundary132.summaryCap).toBe(145);
    expect(atBoundary132.availableHeight).toBe(132);
    expect(atBoundary132.listHeight).toBe(132);
    expect(atBoundary132.summaryLayout.mode).toBe('fit');

    const belowBoundary131 = resolveStationInspectorLayout({
      canvasHeight: 435,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: true,
      exitCount: 1,
      totalContentHeight: 1000,
    });
    expect(belowBoundary131.summaryCap).toBe(116);
    expect(belowBoundary131.availableHeight).toBe(160);
    expect(belowBoundary131.summaryLayout).toEqual({
      mode: 'scroll-all',
      visibleExitRows: 1,
      naturalHeight: 145,
    });

    // 5. Never raises cap to show more exits:
    // 5a. 13-exit station at 650 (canvasHeight 449) and 1600 (canvasHeight 874) stay unchanged: 1 row / 130 and 5 rows / 240
    const thirteenNarrow = resolveStationInspectorLayout({
      canvasHeight: 449,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 13,
      totalContentHeight: 1000,
    });
    expect(thirteenNarrow.summaryCap).toBe(130);
    expect(thirteenNarrow.summaryLayout).toEqual({
      mode: 'paged-exits',
      visibleExitRows: 1,
      naturalHeight: 410,
    });

    const thirteenWide = resolveStationInspectorLayout({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 13,
      totalContentHeight: 1000,
    });
    expect(thirteenWide.summaryCap).toBe(240);
    expect(thirteenWide.summaryLayout).toEqual({
      mode: 'paged-exits',
      visibleExitRows: 5,
      naturalHeight: 410,
    });

    // 5b. F5: 2 or 3 exits with tall note + metrics at 1600x960 raise cap to fit all exits (no paging/scroll);
    // 2 exits at 650x535 (base mode paged-exits, natural 146, queue room 144 >= 132) also raises to fit;
    // exact 132/131 boundary for 2 exits; 2 exits in short 870x390 keeps scroll-all + 1 paged exit;
    // 4+ exits NEVER raise cap (keep paging / fallback unchanged)
    const tallNoteTwoExits = resolveStationInspectorLayout({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: true,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 2,
      totalContentHeight: 1000,
    });
    expect(tallNoteTwoExits.summaryCap).toBe(246);
    expect(tallNoteTwoExits.availableHeight).toBe(469);
    expect(tallNoteTwoExits.summaryLayout).toEqual({
      mode: 'fit',
      visibleExitRows: 2,
      naturalHeight: 246,
    });

    const tallNoteThreeExits = resolveStationInspectorLayout({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: true,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 3,
      totalContentHeight: 1000,
    });
    expect(tallNoteThreeExits.summaryCap).toBe(270);
    expect(tallNoteThreeExits.availableHeight).toBe(445);
    expect(tallNoteThreeExits.summaryLayout).toEqual({
      mode: 'fit',
      visibleExitRows: 3,
      naturalHeight: 270,
    });

    const twoExitsPagedToFit = resolveStationInspectorLayout({
      canvasHeight: 449,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 2,
      totalContentHeight: 1000,
    });
    expect(twoExitsPagedToFit.summaryCap).toBe(146);
    expect(twoExitsPagedToFit.availableHeight).toBe(144);
    expect(twoExitsPagedToFit.summaryLayout).toEqual({
      mode: 'fit',
      visibleExitRows: 2,
      naturalHeight: 146,
    });

    // Exact 132 / 131 boundary for a 2-exit station (naturalHeight = 146: canvasHeight 437 -> 132 raises; 436 -> 131 does not)
    const twoExitsBoundary132 = resolveStationInspectorLayout({
      canvasHeight: 437,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 2,
      totalContentHeight: 1000,
    });
    expect(twoExitsBoundary132.summaryCap).toBe(146);
    expect(twoExitsBoundary132.availableHeight).toBe(132);
    expect(twoExitsBoundary132.summaryLayout).toEqual({
      mode: 'fit',
      visibleExitRows: 2,
      naturalHeight: 146,
    });

    const twoExitsBoundary131 = resolveStationInspectorLayout({
      canvasHeight: 436,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 2,
      totalContentHeight: 1000,
    });
    expect(twoExitsBoundary131.summaryCap).toBe(117);
    expect(twoExitsBoundary131.availableHeight).toBe(160);
    expect(twoExitsBoundary131.summaryLayout).toEqual({
      mode: 'scroll-all',
      visibleExitRows: 1,
      naturalHeight: 146,
    });

    // 2-exit station in short 870x390 window stays scroll-all with 1 exit paged
    const twoExitsShort390 = resolveStationInspectorLayout({
      canvasHeight: 304,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 2,
      totalContentHeight: 1000,
    });
    expect(twoExitsShort390.summaryCap).toBe(60);
    expect(twoExitsShort390.summaryLayout).toEqual({
      mode: 'scroll-all',
      visibleExitRows: 1,
      naturalHeight: 146,
    });

    // 4 exits (at STATION_SUMMARY_MANY_EXITS_THRESHOLD): keeps paging, cap unchanged even with 421px queue room
    const tallNoteFourExits = resolveStationInspectorLayout({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: true,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 4,
      totalContentHeight: 1000,
    });
    expect(tallNoteFourExits.summaryCap).toBe(240);
    expect(tallNoteFourExits.summaryLayout).toEqual({
      mode: 'paged-exits',
      visibleExitRows: 1,
      naturalHeight: 294,
    });

    const thirteenNoteWide = resolveStationInspectorLayout({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: true,
      hasMetricCells: true,
      hasUnavailableLine: true,
      exitCount: 13,
      totalContentHeight: 1000,
    });
    expect(thirteenNoteWide.summaryCap).toBe(240);
    expect(thirteenNoteWide.summaryLayout).toEqual({
      mode: 'scroll-all',
      visibleExitRows: 1,
      naturalHeight: 533,
    });

    // 5c. 6 exits at 1600x960 (natural 242 vs 240 cap) keeps paging 5 rows at 240
    const sixWide = resolveStationInspectorLayout({
      canvasHeight: 874,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 6,
      totalContentHeight: 1000,
    });
    expect(sixWide.summaryCap).toBe(240);
    expect(sixWide.summaryLayout).toEqual({
      mode: 'paged-exits',
      visibleExitRows: 5,
      naturalHeight: 242,
    });

    // 5d. Already-fitting station (Demo H1 1 exit, natural 122 vs cap 130) keeps base cap 130;
    // Unclassified (!hasStation) keeps summaryCap 0 and full room
    const demoFit = resolveStationInspectorLayout({
      canvasHeight: 449,
      hasStation: true,
      hasPresenceNote: false,
      hasMetricCells: true,
      hasUnavailableLine: false,
      exitCount: 1,
      totalContentHeight: 1000,
    });
    expect(demoFit.summaryCap).toBe(130);
    expect(demoFit.availableHeight).toBe(160);
    expect(demoFit.summaryLayout.mode).toBe('fit');

    const unclassified = resolveStationInspectorLayout({
      canvasHeight: 449,
      hasStation: false,
      hasPresenceNote: false,
      hasMetricCells: false,
      hasUnavailableLine: false,
      exitCount: 0,
      totalContentHeight: 1000,
    });
    expect(unclassified.summaryCap).toBe(0);
    expect(unclassified.availableHeight).toBe(291);
    expect(unclassified.summaryLayout.mode).toBe('none');
  });

  test('computeBoardConfigLayout bounds card strictly between bars across all heights including 870x390 and 650x340', () => {
    // 1600x960 -> canvasHeight = 874: natural full body height without clipping
    const tall = computeBoardConfigLayout(874);
    expect(tall.bodyHeight).toBe(BOARD_CONFIG_NATURAL_BODY_H);
    expect(tall.headerHeight).toBe(BOARD_CONFIG_HEADER_H);
    expect(tall.footerHeight).toBe(BOARD_CONFIG_FOOTER_H);
    expect(tall.outerPadY * 2 + tall.cardHeight).toBeLessThanOrEqual(874);

    // 870x390 -> canvasHeight = 304: body shrinks and scrolls, Save & load footer stays visible
    const short390 = computeBoardConfigLayout(304);
    expect(short390.bodyHeight).toBeGreaterThan(150);
    expect(short390.bodyHeight).toBeLessThan(BOARD_CONFIG_NATURAL_BODY_H);
    expect(short390.outerPadY * 2 + short390.cardHeight).toBeLessThanOrEqual(304);

    // 650x340 -> canvasHeight = 254: body shrinks further, Save & load footer stays completely reachable
    const short340 = computeBoardConfigLayout(254);
    expect(short340.bodyHeight).toBeGreaterThan(110);
    expect(short340.bodyHeight).toBeLessThan(short390.bodyHeight);
    expect(short340.outerPadY * 2 + short340.cardHeight).toBeLessThanOrEqual(254);

    // Exhaustive invariant sweep: outer margins + cardHeight never exceed canvasHeight
    for (let h = 0; h <= 1200; h += 7) {
      const b = computeBoardConfigLayout(h);
      expect(b.bodyHeight).toBeGreaterThanOrEqual(0);
      expect(b.cardHeight).toBeGreaterThanOrEqual(0);
      expect(b.outerPadY * 2 + b.cardHeight).toBeLessThanOrEqual(h === 0 ? 20 : Math.max(h, 20));
      if (h >= 20) {
        expect(b.outerPadY * 2 + b.cardHeight).toBeLessThanOrEqual(h);
      }
    }
  });

  test('M2 completeness: buildFactorySnapshot rejects incomplete reads and never replaces a valid board', () => {
    // Empty pages array
    expect(() => buildFactorySnapshot([], BURNDOWN_BLUEPRINT, NOW)).toThrow('no pages received');

    // Page missing projectV2
    expect(() => buildFactorySnapshot([{ data: {} }], BURNDOWN_BLUEPRINT, NOW)).toThrow(
      'missing projectV2 data',
    );

    // Non-array items.nodes
    const badNodesPage = {
      data: {
        organization: {
          projectV2: {
            title: 'Short',
            url: BOARD_URL,
            items: { totalCount: 2, nodes: null },
          },
        },
      },
    };
    expect(() => buildFactorySnapshot([badNodesPage], BURNDOWN_BLUEPRINT, NOW)).toThrow(
      'items.nodes is not an array',
    );

    // Null entry inside items.nodes
    const nullNodePage = {
      data: {
        organization: {
          projectV2: {
            title: 'Short',
            url: BOARD_URL,
            items: {
              totalCount: 2,
              nodes: [
                makeGraphqlItem({
                  id: 'PVTI_1',
                  statusName: 'Inbox',
                  statusUpdatedAt: null,
                  content: makeIssueContent({ number: 1, title: 'One' }),
                }),
                null,
              ],
            },
          },
        },
      },
    };
    expect(() => buildFactorySnapshot([nullNodePage], BURNDOWN_BLUEPRINT, NOW)).toThrow(
      'null or malformed item',
    );

    // Missing totalCount
    const noTotalPage = {
      data: {
        organization: {
          projectV2: {
            title: 'Short',
            url: BOARD_URL,
            items: { nodes: [] },
          },
        },
      },
    };
    expect(() => buildFactorySnapshot([noTotalPage], BURNDOWN_BLUEPRINT, NOW)).toThrow(
      'missing a valid items.totalCount',
    );

    // totalCount mismatch (received 1, expected 5) -> throws so reducer falls back to stale/failed
    const shortReadPage = wrapOrgPage(
      ['📏 Inbox'],
      [
        makeGraphqlItem({
          id: 'PVTI_1',
          statusName: '📏 Inbox',
          statusUpdatedAt: null,
          content: makeIssueContent({ number: 1, title: 'One' }),
        }),
      ],
      { totalCount: 5 },
    );
    expect(() => buildFactorySnapshot([shortReadPage], BURNDOWN_BLUEPRINT, NOW)).toThrow(
      'received 1 cards, expected totalCount 5',
    );

    // Verify reducer semantics: a short read during refresh yields stale with previous board, never ready
    const completeBoard = buildFactorySnapshot(buildWalkthroughBPages(), BURNDOWN_BLUEPRINT, NOW);
    const loading = beginFactoryLoad(completeFactoryLoad(completeBoard, NOW));
    let failedState: FactoryLoadState = loading;
    try {
      buildFactorySnapshot([shortReadPage], BURNDOWN_BLUEPRINT, NOW + 1_000);
    } catch (err) {
      failedState = failFactoryLoad(loading, err instanceof Error ? err.message : String(err));
    }
    expect(failedState.kind).toBe('stale');
    if (failedState.kind === 'stale') {
      expect(failedState.current.factory).toBe(completeBoard);
      expect(failedState.failure).toContain('expected totalCount 5');
    }
  });

  test('M1 multi-repo identity: two repositories sharing #7 keep separate families, parent links, cardByKey entries, and cross-repo sub-issues', () => {
    const repoA = `${BASE_ORG}/repo-a`;
    const repoB = `${BASE_ORG}/repo-b`;
    const page = {
      data: {
        organization: {
          projectV2: {
            title: 'Org Multi-Repo Board',
            url: BOARD_URL,
            updatedAt: '2026-12-29T12:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Status',
                  options: [
                    { id: 'o1', name: '📏 Inbox', color: 'BLUE' },
                    { id: 'o2', name: '🔪 Epic: children in flight', color: 'PURPLE' },
                  ],
                },
              ],
            },
            items: {
              totalCount: 5,
              nodes: [
                {
                  id: 'item-a7',
                  status: {
                    name: '🔪 Epic: children in flight',
                    updatedAt: '2026-12-29T10:00:00Z',
                  },
                  content: {
                    __typename: 'Issue',
                    number: 7,
                    title: 'Repo A Epic #7',
                    url: `https://github.com/${repoA}/issues/7`,
                    repository: { nameWithOwner: repoA },
                    state: 'OPEN',
                  },
                },
                {
                  id: 'item-b7',
                  status: {
                    name: '🔪 Epic: children in flight',
                    updatedAt: '2026-12-29T10:05:00Z',
                  },
                  content: {
                    __typename: 'Issue',
                    number: 7,
                    title: 'Repo B Epic #7',
                    url: `https://github.com/${repoB}/issues/7`,
                    repository: { nameWithOwner: repoB },
                    state: 'OPEN',
                  },
                },
                {
                  id: 'item-a10',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T10:10:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 10,
                    title: 'Child of Repo A #7',
                    url: `https://github.com/${repoA}/issues/10`,
                    repository: { nameWithOwner: repoA },
                    state: 'OPEN',
                    parent: { number: 7, repository: { nameWithOwner: repoA } },
                  },
                },
                {
                  id: 'item-b10',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T10:15:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 10,
                    title: 'Child of Repo B #7',
                    url: `https://github.com/${repoB}/issues/10`,
                    repository: { nameWithOwner: repoB },
                    state: 'OPEN',
                    parent: { number: 7, repository: { nameWithOwner: repoB } },
                  },
                },
                {
                  id: 'item-b11-cross',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T10:20:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 11,
                    title: 'Cross-repo child in Repo B belonging to Repo A #7',
                    url: `https://github.com/${repoB}/issues/11`,
                    repository: { nameWithOwner: repoB },
                    state: 'OPEN',
                    parent: { number: 7, repository: { nameWithOwner: repoA } },
                  },
                },
              ],
            },
          },
        },
      },
    };

    const factory = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);
    expect(factory.repository).toBe(`${BASE_ORG} (2 repos)`);

    const cardA7 = factory.cards.find((c) => c.id === 'item-a7');
    const cardB7 = factory.cards.find((c) => c.id === 'item-b7');
    expect(cardA7 && cardIdentityKey(cardA7)).toBe(`${repoA}#7`);
    expect(cardB7 && cardIdentityKey(cardB7)).toBe(`${repoB}#7`);
    expect(cardA7?.childKeys).toEqual([`${repoA}#10`, `${repoB}#11`]);
    expect(cardB7?.childKeys).toEqual([`${repoB}#10`]);

    // Separate families: repo-a#7 gets repo-a#10 + cross-repo repo-b#11, NEVER repo-b#7 or repo-b#10
    const famA = computeFamily(factory, `${repoA}#7`);
    expect(famA.parentIssueId).toBe('item-a7');
    expect(famA.childIssueIds).toEqual(['item-a10', 'item-b11-cross']);

    const famB = computeFamily(factory, `${repoB}#7`);
    expect(famB.parentIssueId).toBe('item-b7');
    expect(famB.childIssueIds).toEqual(['item-b10']);

    // SnapshotIndex cardByKey keeps both #7 and both #10 distinct without overwriting
    const index = indexSnapshot({
      mode: 'live',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [factory],
      events: [],
    });
    const fi = index.factoryIndexById.get(factory.id);
    expect(fi?.cardByKey.get(cardRefKey(repoA, 7) ?? '')?.id).toBe('item-a7');
    expect(fi?.cardByKey.get(cardRefKey(repoB, 7) ?? '')?.id).toBe('item-b7');
    expect(fi?.cardByKey.get(cardRefKey(repoA, 10) ?? '')?.id).toBe('item-a10');
    expect(fi?.cardByKey.get(cardRefKey(repoB, 10) ?? '')?.id).toBe('item-b10');

    // Ref label formatting omits repo when same repo, qualifies when cross-repo
    expect(formatCardRefLabel(`${repoA}#10`, repoA)).toBe('#10');
    expect(formatCardRefLabel(`${repoB}#11`, repoA)).toBe(`${repoB}#11`);

    // Ambiguous numbers on this two-repo board: #7 and #10 exist in both repos; #11 only in repo-b
    expect(fi?.ambiguousNumbers).toEqual(new Set([7, 10]));
    expect(formatCardRefLabel(`${repoA}#10`, repoA, fi?.ambiguousNumbers)).toBe(`${repoA}#10`);
    expect(formatCardRefLabel(`${repoB}#10`, repoB, fi?.ambiguousNumbers)).toBe(`${repoB}#10`);
    expect(formatCardRefLabel(`${repoB}#11`, repoB, fi?.ambiguousNumbers)).toBe('#11');
    // Cross-repo parent (repo-a#7 viewed from repo-b#11) always qualifies even without ambiguous set
    expect(formatCardRefLabel(`${repoA}#7`, repoB, new Set())).toBe(`${repoA}#7`);
    // Case-insensitive match stays compact when unambiguous
    expect(formatCardRefLabel(`${repoA.toUpperCase()}#12`, repoA, fi?.ambiguousNumbers)).toBe(
      '#12',
    );
    expect(formatCardRefLabel('draft', repoA, fi?.ambiguousNumbers)).toBe('draft');

    // Family banner singular/plural child count and qualified parent ref
    expect(formatFamilyBannerText(famB, factory.repository, fi?.ambiguousNumbers)).toBe(
      `⑂ Family filter · Parent ${repoB}#7 (1 child highlighted; unrelated work dimmed)`,
    );
    expect(formatFamilyBannerText(famA, factory.repository, fi?.ambiguousNumbers)).toBe(
      `⑂ Family filter · Parent ${repoA}#7 (2 children highlighted; unrelated work dimmed)`,
    );
    expect(
      formatFamilyBannerText(
        { familyKey: `${repoA}#7`, childIssueIds: [] },
        repoA,
        new Set<number>(),
      ),
    ).toBe('⑂ Family filter · Parent #7 (0 children highlighted; unrelated work dimmed)');

    // Single-repo board has empty ambiguousNumbers and keeps compact '#N' labels
    const singleRepoFactory = buildFactorySnapshot(
      buildWalkthroughBPages(),
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    const singleIndex = indexSnapshot({
      mode: 'live',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [singleRepoFactory],
      events: [],
    });
    const singleFi = singleIndex.factoryIndexById.get(singleRepoFactory.id);
    expect(singleFi?.ambiguousNumbers.size).toBe(0);
    expect(formatCardRefLabel(`${BASE_REPO}#101`, BASE_REPO, singleFi?.ambiguousNumbers)).toBe(
      '#101',
    );
  });

  test('M1b: cross-repo blockers stay repo-qualified (never collide with local issue #10) and missing parent repository is never guessed as local', () => {
    const repoA = `${BASE_ORG}/repo-a`;
    const repoB = `${BASE_ORG}/repo-b`;
    const page = {
      data: {
        organization: {
          projectV2: {
            title: 'Org Multi-Repo Blockers',
            url: BOARD_URL,
            updatedAt: '2026-12-29T12:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Status',
                  options: [{ id: 'o1', name: '📏 Inbox', color: 'BLUE' }],
                },
              ],
            },
            items: {
              totalCount: 3,
              nodes: [
                {
                  id: 'item-a7',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T10:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 7,
                    title: 'Repo A Epic #7',
                    url: `https://github.com/${repoA}/issues/7`,
                    repository: { nameWithOwner: repoA },
                    state: 'OPEN',
                    blockedBy: {
                      nodes: [
                        // Blocker in repo-b shares number 10 with repo-a's child #10!
                        { number: 10, state: 'OPEN', repository: { nameWithOwner: repoB } },
                        { number: 10, state: 'OPEN', repository: { nameWithOwner: repoA } },
                      ],
                    },
                  },
                },
                {
                  id: 'item-a10',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T10:05:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 10,
                    title: 'Child #10 of Repo A #7',
                    url: `https://github.com/${repoA}/issues/10`,
                    repository: { nameWithOwner: repoA },
                    state: 'OPEN',
                    parent: { number: 7, repository: { nameWithOwner: repoA } },
                  },
                },
                {
                  id: 'item-a12-no-parent-repo',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T10:10:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 12,
                    title: 'Issue whose parent lacks repository',
                    url: `https://github.com/${repoA}/issues/12`,
                    repository: { nameWithOwner: repoA },
                    state: 'OPEN',
                    // Parent omits repository -> MUST NOT be guessed as repoA#7
                    parent: { number: 7 },
                  },
                },
              ],
            },
          },
        },
      },
    };

    const factory = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);
    const cardA7 = factory.cards.find((c) => c.id === 'item-a7');
    const cardA12 = factory.cards.find((c) => c.id === 'item-a12-no-parent-repo');

    // Missing parent repository leaves parent unknown (no assumed local link)
    expect(cardA12?.parentNumber).toBeNull();
    expect(cardA12?.parentRepository).toBeNull();
    expect(cardA7?.childKeys).toEqual([`${repoA}#10`]);

    // Both repo-a#10 and repo-b#10 blockers are kept distinct under owner/repo#n
    const famA = computeFamily(factory, `${repoA}#7`);
    expect(famA.childIssueIds).toEqual(['item-a10']);
    expect(famA.blockingKeys).toEqual([`${repoA}#10`, `${repoB}#10`]);
  });

  test('Blocked by: parses blockedBy.totalCount, links on-board blockers with reported state only, renders off-board plain text, qualifies refs, and reports showing 10 of N when truncated', () => {
    const repoA = `${BASE_ORG}/repo-a`;
    const repoB = `${BASE_ORG}/repo-b`;
    const page = {
      data: {
        organization: {
          projectV2: {
            title: 'Blocked By Resolution Board',
            url: BOARD_URL,
            updatedAt: '2026-12-29T12:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Status',
                  options: [
                    { id: 'o1', name: '📏 Inbox', color: 'BLUE' },
                    { id: 'o2', name: '✅ Done', color: 'GREEN' },
                  ],
                },
              ],
            },
            items: {
              totalCount: 5,
              nodes: [
                {
                  id: 'item-blocked',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T10:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 20,
                    title: 'Card blocked by mix of board and off-board issues',
                    url: `https://github.com/${repoA}/issues/20`,
                    repository: { nameWithOwner: repoA },
                    state: 'OPEN',
                    blockedBy: {
                      totalCount: 14,
                      nodes: [
                        { number: 10, state: 'OPEN', repository: { nameWithOwner: repoA } },
                        { number: 10, state: 'CLOSED', repository: { nameWithOwner: repoB } },
                        { number: 15, state: 'CLOSED', repository: { nameWithOwner: repoA } },
                        { number: 99, state: 'OPEN', repository: { nameWithOwner: repoB } },
                      ],
                    },
                  },
                },
                {
                  id: 'item-a10',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T09:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 10,
                    title: 'Open blocker in Repo A',
                    url: `https://github.com/${repoA}/issues/10`,
                    repository: { nameWithOwner: repoA },
                    state: 'OPEN',
                  },
                },
                {
                  id: 'item-b10',
                  status: { name: '✅ Done', updatedAt: '2026-12-29T09:05:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 10,
                    title: 'Closed blocker in Repo B',
                    url: `https://github.com/${repoB}/issues/10`,
                    repository: { nameWithOwner: repoB },
                    state: 'CLOSED',
                  },
                },
                {
                  id: 'item-a15',
                  status: { name: '✅ Done', updatedAt: '2026-12-29T09:10:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 15,
                    title: 'Unique closed blocker in Repo A',
                    url: `https://github.com/${repoA}/issues/15`,
                    repository: { nameWithOwner: repoA },
                    state: 'CLOSED',
                  },
                },
                {
                  id: 'item-clean',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T09:15:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 21,
                    title: 'Card with zero blockers',
                    url: `https://github.com/${repoA}/issues/21`,
                    repository: { nameWithOwner: repoA },
                    state: 'OPEN',
                    blockedBy: { totalCount: 0, nodes: [] },
                  },
                },
              ],
            },
          },
        },
      },
    };

    const factory = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);
    const index = indexSnapshot({
      mode: 'live',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [factory],
      events: [],
    });
    const fi = index.factoryIndexById.get(factory.id);
    expect(fi).toBeDefined();
    if (!fi) return;

    const blockedCard = factory.cards.find((c) => c.id === 'item-blocked');
    const cleanCard = factory.cards.find((c) => c.id === 'item-clean');
    expect(blockedCard?.blockedByTotal).toBe(14);
    expect(cleanCard?.blockedByTotal).toBe(0);
    if (!(blockedCard && cleanCard)) return;

    // Zero blockers returns null (no section rendered)
    expect(resolveCardBlockers(cleanCard, fi.cardByKey, fi.ambiguousNumbers)).toBeNull();

    // Mixed on-board (qualified when ambiguous, compact when unique) + off-board + truncated count
    const summary = resolveCardBlockers(blockedCard, fi.cardByKey, fi.ambiguousNumbers);
    expect(summary).not.toBeNull();
    expect(summary?.truncated).toBe(true);
    expect(summary?.countLabel).toBe('showing 4 of 14');
    expect(summary?.entries).toEqual([
      {
        kind: 'card',
        key: `${repoA}#10`,
        label: `${repoA}#10`,
        card: fi.cardById.get('item-a10') as Card,
        stateLabel: 'Open',
      },
      {
        kind: 'card',
        key: `${repoB}#10`,
        label: `${repoB}#10`,
        card: fi.cardById.get('item-b10') as Card,
        stateLabel: 'Closed',
      },
      {
        kind: 'card',
        key: `${repoA}#15`,
        label: '#15',
        card: fi.cardById.get('item-a15') as Card,
        stateLabel: 'Closed',
      },
      {
        kind: 'off-board',
        key: `${repoB}#99`,
        label: `${repoB}#99`,
      },
    ]);

    // Exact 10-of-14 truncation message matches 'showing 10 of 14'
    const tenKeys = Array.from({ length: 10 }, (_, i) => `${repoA}#${300 + i}`);
    const truncatedTen = resolveCardBlockers(
      { repository: repoA, blockedByKeys: tenKeys, blockedByTotal: 14 },
      fi.cardByKey,
      new Set(),
    );
    expect(truncatedTen?.countLabel).toBe('showing 10 of 14');
    expect(truncatedTen?.truncated).toBe(true);

    // Exact match total === shown reports count without 'showing'
    const exactMatch = resolveCardBlockers(
      { repository: repoA, blockedByKeys: [`${repoA}#15`], blockedByTotal: 1 },
      fi.cardByKey,
      new Set(),
    );
    expect(exactMatch?.countLabel).toBe('1');
    expect(exactMatch?.truncated).toBe(false);

    // Unknown totalCount never implies completeness
    const unknownTotal = resolveCardBlockers(
      { repository: repoA, blockedByKeys: [`${repoA}#15`], blockedByTotal: null },
      fi.cardByKey,
      new Set(),
    );
    expect(unknownTotal?.countLabel).toBe('1 shown');
    expect(unknownTotal?.truncated).toBe(false);

    // On-board blocker with unknown trackerState emits stateLabel: null (never claims open)
    const unknownStateCard: Card = {
      ...(fi.cardById.get('item-a15') as Card),
      id: 'item-a16',
      number: 16,
      trackerState: 'unknown',
    };
    const unknownMap = new Map(fi.cardByKey);
    unknownMap.set(`${repoA}#16`, unknownStateCard);
    const unknownStateBlocker = resolveCardBlockers(
      { repository: repoA, blockedByKeys: [`${repoA}#16`], blockedByTotal: 1 },
      unknownMap,
      new Set(),
    );
    expect(unknownStateBlocker?.entries).toEqual([
      {
        kind: 'card',
        key: `${repoA}#16`,
        label: '#16',
        card: unknownStateCard,
        stateLabel: null,
      },
    ]);

    // Reported totalCount > 0 with 0 visible keys still renders honestly
    const hiddenOnly = resolveCardBlockers(
      { repository: repoA, blockedByKeys: [], blockedByTotal: 3 },
      fi.cardByKey,
      new Set(),
    );
    expect(hiddenOnly?.countLabel).toBe('showing 0 of 3');
    expect(hiddenOnly?.entries).toEqual([]);
    expect(hiddenOnly?.truncated).toBe(true);
  });

  test('S10 (F13 & F08): two board statuses cannot claim one blueprint lane, and subIssuesSummary.total === 0 with no children is not a parent', () => {
    const page = {
      data: {
        organization: {
          projectV2: {
            title: 'Duplicate Lane Normalization & Zero Sub-Issues',
            url: BOARD_URL,
            updatedAt: '2026-12-29T12:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Status',
                  options: [
                    // Both normalize to blueprint lane 'Inbox' (A1) after emoji stripping
                    { id: 'o1', name: '📏 Inbox', color: 'BLUE' },
                    { id: 'o2', name: '📥 Inbox', color: 'GREEN' },
                  ],
                },
              ],
            },
            items: {
              totalCount: 3,
              nodes: [
                {
                  id: 'item-first-inbox',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T10:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 1,
                    title: 'Card in first Inbox lane with zero sub-issues',
                    url: `https://github.com/${BASE_REPO}/issues/1`,
                    repository: { nameWithOwner: BASE_REPO },
                    state: 'OPEN',
                    subIssuesSummary: { total: 0, completed: 0 },
                  },
                },
                {
                  id: 'item-second-inbox',
                  status: { name: '📥 Inbox', updatedAt: '2026-12-29T10:05:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 2,
                    title: 'Card in second colliding Inbox lane with 1 reported sub-issue',
                    url: `https://github.com/${BASE_REPO}/issues/2`,
                    repository: { nameWithOwner: BASE_REPO },
                    state: 'OPEN',
                    subIssuesSummary: { total: 1, completed: 0 },
                  },
                },
                {
                  id: 'item-no-summary',
                  status: { name: '📏 Inbox', updatedAt: '2026-12-29T10:10:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 3,
                    title: 'Card with no subIssuesSummary',
                    url: `https://github.com/${BASE_REPO}/issues/3`,
                    repository: { nameWithOwner: BASE_REPO },
                    state: 'OPEN',
                  },
                },
              ],
            },
          },
        },
      },
    };

    const factory = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);

    // F13: every station has a unique id; first Inbox claims A1, second becomes a distinct board-only station
    const stationIds = factory.stations.map((s) => s.id);
    expect(new Set(stationIds).size).toBe(stationIds.length);
    const a1Stations = factory.stations.filter((s) => s.id === 'A1');
    expect(a1Stations).toHaveLength(1);
    expect(a1Stations[0]?.presence).toBe('board-and-blueprint');
    expect(a1Stations[0]?.cardIds).toEqual(['item-first-inbox', 'item-no-summary']);

    const boardOnlyInbox = factory.stations.filter((s) => s.presence === 'board-only');
    expect(boardOnlyInbox).toHaveLength(1);
    expect(boardOnlyInbox[0]?.id).not.toBe('A1');
    expect(boardOnlyInbox[0]?.cardIds).toEqual(['item-second-inbox']);

    // F08: subIssuesSummary.total === 0 with no children is NOT a parent; total === 1 IS a parent
    const cardZero = factory.cards.find((c) => c.id === 'item-first-inbox');
    const cardOne = factory.cards.find((c) => c.id === 'item-second-inbox');
    const cardNone = factory.cards.find((c) => c.id === 'item-no-summary');
    expect(cardZero?.childrenReported).toBe(0);
    expect(cardZero?.isParent).toBe(false);
    expect(cardOne?.childrenReported).toBe(1);
    expect(cardOne?.isParent).toBe(true);
    expect(cardNone?.childrenReported).toBeNull();
    expect(cardNone?.isParent).toBe(false);
  });

  test('formatFamilyBannerText uses short compact copy at 650 px narrow canvas widths and full copy at 870+ px', () => {
    // 650 px window -> canvasWidth 454 (< 600); 870 px window -> canvasWidth 674 (>= 600)
    expect(isCompactFamilyBanner(454)).toBe(true);
    expect(isCompactFamilyBanner(599)).toBe(true);
    expect(isCompactFamilyBanner(600)).toBe(false);
    expect(isCompactFamilyBanner(674)).toBe(false);

    const family = { familyKey: 'example/repo-a#7', childIssueIds: ['c1'] };
    expect(formatFamilyBannerText(family, 'example/repo-b', undefined, true)).toBe(
      '⑂ Parent example/repo-a#7 · 1 child',
    );
    expect(formatFamilyBannerText(family, 'example/repo-a', undefined, true)).toBe(
      '⑂ Parent #7 · 1 child',
    );
    expect(
      formatFamilyBannerText(
        { familyKey: 'example/repo-a#7', childIssueIds: ['c1', 'c2'] },
        'example/repo-a',
        undefined,
        true,
      ),
    ).toBe('⑂ Parent #7 · 2 children');
    expect(formatFamilyBannerText(family, 'example/repo-b', undefined, false)).toBe(
      '⑂ Family filter · Parent example/repo-a#7 (1 child highlighted; unrelated work dimmed)',
    );
  });

  test('summarizeNarrowBranches derives third-branch parts by station role, includes zeroes and singulars, handles board-only other, and always sums to label total', () => {
    const makeItems = (prefix: string, status: string, count: number) =>
      Array.from({ length: count }, (_, idx) =>
        makeGraphqlItem({
          id: `${prefix}-${idx}`,
          statusName: status,
          statusUpdatedAt: '2026-10-10T08:00:00Z',
          content: makeIssueContent({ number: idx + 1, title: `${prefix} ${idx}` }),
        }),
      );

    // 29 decisions (15 H1 + 14 H2), 74 parked (H3), 3 dead letters (Q1/Q2/Q3 -> 1 each) = 106 total
    const page106 = wrapOrgPage(
      [
        '📏 Inbox',
        '👤 Needs decision',
        '🙋 Needs human',
        '⏸️ Parked',
        '☠️ Appraisal DLQ',
        '☠️ Carve DLQ',
        '☠️ Work DLQ',
      ],
      [
        ...makeItems('inbox', '📏 Inbox', 5),
        ...makeItems('h1', '👤 Needs decision', 15),
        ...makeItems('h2', '🙋 Needs human', 14),
        ...makeItems('h3', '⏸️ Parked', 74),
        ...makeItems('q1', '☠️ Appraisal DLQ', 1),
        ...makeItems('q2', '☠️ Carve DLQ', 1),
        ...makeItems('q3', '☠️ Work DLQ', 1),
      ],
    );
    const factory106 = buildFactorySnapshot([page106], BURNDOWN_BLUEPRINT, NOW);
    const summary106 = summarizeNarrowBranches(factory106);

    expect(summary106.delivery).toEqual({
      active: 5,
      done: 0,
      count: 5,
      label: 'Delivery (5)',
      tooltip: '5 active · 0 Done',
      familyChildCount: 0,
      hasFamilyParent: false,
      familyBadge: null,
    });
    expect(summary106.carving).toEqual({
      count: 0,
      label: 'Carving (0)',
      familyChildCount: 0,
      hasFamilyParent: false,
      familyBadge: null,
    });
    expect(summary106.decisions).toEqual({
      decisions: 29,
      parked: 74,
      deadLetters: 3,
      panel: 0,
      other: 0,
      total: 106,
      label: 'Decisions, parked + recovery (106)',
      tooltip: '29 decisions · 74 parked · 3 dead letters',
      familyChildCount: 0,
      hasFamilyParent: false,
      familyBadge: null,
    });
    expect(
      summary106.decisions.decisions +
        summary106.decisions.parked +
        summary106.decisions.deadLetters +
        summary106.decisions.other,
    ).toBe(summary106.decisions.total);
    expect(summary106.decisions.label).toContain(`(${summary106.decisions.total})`);
    // Top Decisions count remains separate (29, excluding 74 parked and 3 dead letters)
    expect(factory106.decisionCount).toBe(29);

    // Singulars + zeroes (1 decision, 0 parked, 1 dead letter)
    const pageSingular = wrapOrgPage(
      ['👤 Needs decision', '⏸️ Parked', '☠️ Appraisal DLQ'],
      [...makeItems('sh1', '👤 Needs decision', 1), ...makeItems('sd1', '☠️ Appraisal DLQ', 1)],
    );
    const summarySingular = summarizeNarrowBranches(
      buildFactorySnapshot([pageSingular], BURNDOWN_BLUEPRINT, NOW),
    );
    expect(summarySingular.decisions).toEqual({
      decisions: 1,
      parked: 0,
      deadLetters: 1,
      panel: 0,
      other: 0,
      total: 2,
      label: 'Decisions, parked + recovery (2)',
      tooltip: '1 decision · 0 parked · 1 dead letter',
      familyChildCount: 0,
      hasFamilyParent: false,
      familyBadge: null,
    });

    // Board-only status lands in phase-board-only on the decisions column -> "+ other"
    const pageWithOther = wrapOrgPage(
      ['👤 Needs decision', '⏸️ Parked', '☠️ Appraisal DLQ', '🧪 Custom board status'],
      [
        ...makeItems('oh1', '👤 Needs decision', 2),
        ...makeItems('oh3', '⏸️ Parked', 1),
        ...makeItems('ob1', '🧪 Custom board status', 4),
      ],
    );
    const summaryWithOther = summarizeNarrowBranches(
      buildFactorySnapshot([pageWithOther], BURNDOWN_BLUEPRINT, NOW),
    );
    expect(summaryWithOther.decisions).toEqual({
      decisions: 2,
      parked: 1,
      deadLetters: 0,
      panel: 0,
      other: 4,
      total: 7,
      label: 'Decisions, parked, recovery + other (7)',
      tooltip: '2 decisions · 1 parked · 0 dead letters · 4 other',
      familyChildCount: 0,
      hasFamilyParent: false,
      familyBadge: null,
    });
    expect(
      summaryWithOther.decisions.decisions +
        summaryWithOther.decisions.parked +
        summaryWithOther.decisions.deadLetters +
        summaryWithOther.decisions.other,
    ).toBe(summaryWithOther.decisions.total);
  });

  test('H9: summarizeNarrowBranches keeps Delivery Done share visible in label/tooltip and reports family child counts separately from parent per branch', () => {
    const page = wrapOrgPage(
      [
        '📏 Inbox',
        '🔨 Coding',
        '🔪 Epic: children in flight',
        '🙋 Needs decision',
        '✅ Merged',
        '✅ Closed without code',
      ],
      [
        // 4 active Delivery items (2 Inbox + 2 Coding), plus 12 Done items (9 Merged + 3 Closed without code)
        ...Array.from({ length: 2 }, (_, idx) =>
          makeGraphqlItem({
            id: `act-in-${idx}`,
            statusName: '📏 Inbox',
            statusUpdatedAt: '2026-10-10T08:00:00Z',
            content: makeIssueContent({
              number: 10 + idx,
              title: `Fictional inbox item ${idx}`,
            }),
          }),
        ),
        ...Array.from({ length: 2 }, (_, idx) =>
          makeGraphqlItem({
            id: `act-code-${idx}`,
            statusName: '🔨 Coding',
            statusUpdatedAt: '2026-10-10T08:00:00Z',
            content: makeIssueContent({
              number: 20 + idx,
              title: `Fictional coding item ${idx}`,
            }),
          }),
        ),
        // Epic parent in Carving
        makeGraphqlItem({
          id: 'fam-parent',
          statusName: '🔪 Epic: children in flight',
          statusUpdatedAt: '2026-10-10T08:00:00Z',
          content: makeIssueContent({
            number: 900,
            title: 'Fictional epic parent',
          }),
        }),
        // 6 family children inside collapsed Done (Delivery) + 6 unrelated Done items
        ...Array.from({ length: 6 }, (_, idx) =>
          makeGraphqlItem({
            id: `fam-done-${idx}`,
            statusName: '✅ Merged',
            statusUpdatedAt: '2026-10-10T08:00:00Z',
            content: makeIssueContent({
              number: 901 + idx,
              title: `Fictional shipped child ${idx}`,
              state: 'CLOSED',
              parentNumber: 900,
            }),
          }),
        ),
        ...Array.from({ length: 3 }, (_, idx) =>
          makeGraphqlItem({
            id: `other-merged-${idx}`,
            statusName: '✅ Merged',
            statusUpdatedAt: '2026-10-10T08:00:00Z',
            content: makeIssueContent({
              number: 500 + idx,
              title: `Fictional unrelated merged ${idx}`,
              state: 'CLOSED',
            }),
          }),
        ),
        ...Array.from({ length: 3 }, (_, idx) =>
          makeGraphqlItem({
            id: `other-closed-${idx}`,
            statusName: '✅ Closed without code',
            statusUpdatedAt: '2026-10-10T08:00:00Z',
            content: makeIssueContent({
              number: 510 + idx,
              title: `Fictional unrelated closed ${idx}`,
              state: 'CLOSED',
            }),
          }),
        ),
        // 1 unrelated decision card (zero family matches in Decisions)
        makeGraphqlItem({
          id: 'other-dec-1',
          statusName: '🙋 Needs decision',
          statusUpdatedAt: '2026-10-10T08:00:00Z',
          content: makeIssueContent({
            number: 600,
            title: 'Fictional unrelated decision',
          }),
        }),
      ],
    );

    const factory = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);
    const family = computeFamily(factory, `${BASE_REPO}#900`);
    expect(family).not.toBeNull();

    const summary = summarizeNarrowBranches(factory, family);
    // Delivery keeps Done share visible in label and tooltip, plus gold child count for collapsed Done
    expect(summary.delivery).toEqual({
      active: 4,
      done: 12,
      count: 16,
      label: 'Delivery (4 · 12 Done)',
      tooltip: '4 active · 12 Done',
      familyChildCount: 6,
      hasFamilyParent: false,
      familyBadge: '⑂ 6',
    });
    // Carving holds the parent separately (never counted as a child)
    expect(summary.carving).toEqual({
      count: 1,
      label: 'Carving (1)',
      familyChildCount: 0,
      hasFamilyParent: true,
      familyBadge: '⑂ parent',
    });
    // Decisions has zero family matches -> null badge
    expect(summary.decisions.familyChildCount).toBe(0);
    expect(summary.decisions.hasFamilyParent).toBe(false);
    expect(summary.decisions.familyBadge).toBeNull();

    // Parent + child in the same branch renders '⑂ parent + N'
    const sameBranchPage = wrapOrgPage(
      ['📏 Inbox'],
      [
        makeGraphqlItem({
          id: 'same-parent',
          statusName: '📏 Inbox',
          statusUpdatedAt: '2026-10-10T08:00:00Z',
          content: makeIssueContent({
            number: 900,
            title: 'Fictional parent in delivery',
          }),
        }),
        makeGraphqlItem({
          id: 'same-child-1',
          statusName: '📏 Inbox',
          statusUpdatedAt: '2026-10-10T08:00:00Z',
          content: makeIssueContent({
            number: 901,
            title: 'Fictional child 1',
            parentNumber: 900,
          }),
        }),
        makeGraphqlItem({
          id: 'same-child-2',
          statusName: '📏 Inbox',
          statusUpdatedAt: '2026-10-10T08:00:00Z',
          content: makeIssueContent({
            number: 902,
            title: 'Fictional child 2',
            parentNumber: 900,
          }),
        }),
      ],
    );
    const sameBranchFactory = buildFactorySnapshot([sameBranchPage], BURNDOWN_BLUEPRINT, NOW);
    const sameFamily = computeFamily(sameBranchFactory, `${BASE_REPO}#900`);
    const sameSummary = summarizeNarrowBranches(sameBranchFactory, sameFamily);
    expect(sameSummary.delivery.hasFamilyParent).toBe(true);
    expect(sameSummary.delivery.familyChildCount).toBe(2);
    expect(sameSummary.delivery.familyBadge).toBe('⑂ parent + 2');
  });

  test('MF1: ordinary Todo / In Progress / Done board gives unknown roles, 0 discrepancies, and reports board-only card count', () => {
    const items: SyntheticItemSpec[] = [
      {
        id: 'todo-1',
        statusName: 'Todo',
        statusUpdatedAt: '2026-10-10T08:00:00Z',
        content: makeIssueContent({ number: 1, title: 'feat: plan release', state: 'OPEN' }),
      },
      {
        id: 'inprog-1',
        statusName: 'In Progress',
        statusUpdatedAt: '2026-10-10T09:00:00Z',
        content: makeIssueContent({ number: 2, title: 'fix: tighten parser', state: 'OPEN' }),
      },
      ...Array.from({ length: 40 }, (_, i) => ({
        id: `done-${i + 1}`,
        statusName: 'Done',
        statusUpdatedAt: '2026-10-09T12:00:00Z',
        content: makeIssueContent({
          number: 100 + i,
          title: `feat: shipped item ${i + 1}`,
          state: 'CLOSED',
        }),
      })),
    ];

    const snapshot = buildFactorySnapshot(
      [wrapOrgPage(['Todo', 'In Progress', 'Done'], items.map(makeGraphqlItem))],
      BURNDOWN_BLUEPRINT,
      NOW,
    );

    const boardOnlyStations = snapshot.stations.filter((s) => s.presence === 'board-only');
    expect(boardOnlyStations.map((s) => [s.id, s.label, s.role, s.cardIds.length])).toEqual([
      ['board:todo', 'Todo', 'unknown', 1],
      ['board:in-progress', 'In Progress', 'unknown', 1],
      ['board:done', 'Done', 'unknown', 40],
    ]);

    // Zero discrepancies: no role is guessed from "Done", and no discrepancy is claimed for role 'unknown'
    expect(snapshot.discrepancyCount).toBe(0);
    expect(snapshot.cards).toHaveLength(42);
    for (const card of snapshot.cards) {
      expect(card.discrepancy).toBeNull();
      expect(card.flag).toBeNull();
    }

    // Role-dependent totals exclude unknown-role board-only cards and report boardOnlyCards explicitly
    expect(factoryTotals(snapshot)).toEqual({
      totalCards: 42,
      placedCards: 42,
      unclassifiedCount: 0,
      boardOnlyCards: 42,
      decisionCount: 0,
      discrepancyCount: 0,
    });

    const narrow = summarizeNarrowBranches(snapshot);
    expect(narrow.decisions.other).toBe(42);
    expect(narrow.decisions.label).toBe('Decisions, parked, recovery + other (42)');
    expect(narrow.decisions.tooltip).toBe('0 decisions · 0 parked · 0 dead letters · 42 other');
  });

  test('MF1: mixed board still flags closed cards in blueprint work lanes while leaving board-only cards unmarked', () => {
    const items: SyntheticItemSpec[] = [
      {
        id: 'bp-closed-in-work',
        statusName: '📏 Inbox',
        statusUpdatedAt: '2026-10-10T08:00:00Z',
        content: makeIssueContent({ number: 10, title: 'fix: closed in inbox', state: 'CLOSED' }),
      },
      {
        id: 'board-only-closed',
        statusName: 'Done',
        statusUpdatedAt: '2026-10-10T08:00:00Z',
        content: makeIssueContent({
          number: 11,
          title: 'feat: closed in board Done',
          state: 'CLOSED',
        }),
      },
      {
        id: 'board-only-open',
        statusName: 'Done',
        statusUpdatedAt: '2026-10-10T08:00:00Z',
        content: makeIssueContent({ number: 12, title: 'feat: open in board Done', state: 'OPEN' }),
      },
    ];

    const snapshot = buildFactorySnapshot(
      [wrapOrgPage(['📏 Inbox', 'Done'], items.map(makeGraphqlItem))],
      BURNDOWN_BLUEPRINT,
      NOW,
    );

    const inWork = snapshot.cards.find((c) => c.id === 'bp-closed-in-work');
    const inBoardDoneClosed = snapshot.cards.find((c) => c.id === 'board-only-closed');
    const inBoardDoneOpen = snapshot.cards.find((c) => c.id === 'board-only-open');

    expect(inWork?.discrepancy).toBe('Closed in tracker while recorded outside Done');
    expect(inWork?.flag).toBe('discrepancy');
    expect(inBoardDoneClosed?.discrepancy).toBeNull();
    expect(inBoardDoneClosed?.flag).toBeNull();
    expect(inBoardDoneOpen?.discrepancy).toBeNull();
    expect(inBoardDoneOpen?.flag).toBeNull();
    expect(snapshot.discrepancyCount).toBe(1);
    expect(factoryTotals(snapshot)).toEqual({
      totalCards: 3,
      placedCards: 3,
      unclassifiedCount: 0,
      boardOnlyCards: 2,
      decisionCount: 0,
      discrepancyCount: 1,
    });
  });

  test('SF1: places each card by its exact status option so emoji Ready and plain Ready never steal each other in either order', () => {
    const items: SyntheticItemSpec[] = [
      {
        id: 'card-emoji-ready',
        statusName: '🟢 Ready',
        statusUpdatedAt: '2026-10-10T08:00:00Z',
        content: makeIssueContent({ number: 201, title: 'feat: emoji ready card', state: 'OPEN' }),
      },
      {
        id: 'card-plain-ready',
        statusName: 'Ready',
        statusUpdatedAt: '2026-10-10T09:00:00Z',
        content: makeIssueContent({ number: 202, title: 'feat: plain ready card', state: 'OPEN' }),
      },
    ];

    // Order 1: emoji option first, plain option second
    const emojiFirst = buildFactorySnapshot(
      [wrapOrgPage(['🟢 Ready', 'Ready'], items.map(makeGraphqlItem))],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    const b1EmojiFirst = emojiFirst.stations.find((s) => s.id === 'B1');
    const boardReadyEmojiFirst = emojiFirst.stations.find((s) => s.id === 'board:ready');
    expect(b1EmojiFirst?.presence).toBe('board-and-blueprint');
    expect(b1EmojiFirst?.cardIds).toEqual(['card-emoji-ready']);
    expect(boardReadyEmojiFirst?.presence).toBe('board-only');
    expect(boardReadyEmojiFirst?.role).toBe('unknown');
    expect(boardReadyEmojiFirst?.cardIds).toEqual(['card-plain-ready']);
    expect(emojiFirst.unclassifiedCardIds).toEqual([]);

    // Order 2: plain option first, exact blueprint label second (M2: exact label '🟢 Ready' still claims B1)
    const plainFirst = buildFactorySnapshot(
      [wrapOrgPage(['Ready', '🟢 Ready'], items.map(makeGraphqlItem))],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    const b1PlainFirst = plainFirst.stations.find((s) => s.id === 'B1');
    const boardReadyPlainFirst = plainFirst.stations.find((s) => s.id === 'board:ready');
    expect(b1PlainFirst?.presence).toBe('board-and-blueprint');
    expect(b1PlainFirst?.cardIds).toEqual(['card-emoji-ready']);
    expect(boardReadyPlainFirst?.presence).toBe('board-only');
    expect(boardReadyPlainFirst?.role).toBe('unknown');
    expect(boardReadyPlainFirst?.cardIds).toEqual(['card-plain-ready']);
    expect(plainFirst.unclassifiedCardIds).toEqual([]);

    // Same invariant for Inbox pair (`📏 Inbox` then `Inbox`)
    const inboxItems: SyntheticItemSpec[] = [
      {
        id: 'card-emoji-inbox',
        statusName: '📏 Inbox',
        statusUpdatedAt: '2026-10-10T08:00:00Z',
        content: makeIssueContent({ number: 203, title: 'feat: emoji inbox card', state: 'OPEN' }),
      },
      {
        id: 'card-plain-inbox',
        statusName: 'Inbox',
        statusUpdatedAt: '2026-10-10T09:00:00Z',
        content: makeIssueContent({ number: 204, title: 'feat: plain inbox card', state: 'OPEN' }),
      },
    ];
    const inboxSnap = buildFactorySnapshot(
      [wrapOrgPage(['📏 Inbox', 'Inbox'], inboxItems.map(makeGraphqlItem))],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    expect(inboxSnap.stations.find((s) => s.id === 'A1')?.cardIds).toEqual(['card-emoji-inbox']);
    expect(inboxSnap.stations.find((s) => s.id === 'board:inbox')?.cardIds).toEqual([
      'card-plain-inbox',
    ]);

    // A card whose status string does not match any exact board Status option is unclassified
    const orphanSnap = buildFactorySnapshot(
      [
        wrapOrgPage(
          ['🟢 Ready'],
          [
            makeGraphqlItem({
              id: 'card-unlisted-plain',
              statusName: 'Ready',
              statusUpdatedAt: '2026-10-10T09:00:00Z',
              content: makeIssueContent({
                number: 205,
                title: 'feat: stale status',
                state: 'OPEN',
              }),
            }),
          ],
        ),
      ],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    expect(orphanSnap.stations.find((s) => s.id === 'B1')?.cardIds).toEqual([]);
    expect(orphanSnap.unclassifiedCardIds).toEqual(['card-unlisted-plain']);
  });

  test('SF5 (P09, LY1, F16, ST5): ignores non-Status single-select fields, keeps mixed available/unavailable phases open, and gives discrepancy precedence over decision role', () => {
    // P09: second single-select field ("Priority") options must never become stations
    const pageWithPriority = {
      data: {
        organization: {
          projectV2: {
            title: 'Multi-Field Board',
            url: BOARD_URL,
            updatedAt: '2026-10-10T12:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Priority',
                  options: [
                    { id: 'prio-0', name: 'P0 Critical', color: 'RED' },
                    { id: 'prio-1', name: 'P1 Normal', color: 'BLUE' },
                  ],
                },
                {
                  name: 'Status',
                  options: [
                    { id: 'st-1', name: '📏 Inbox', color: 'GRAY' },
                    { id: 'st-2', name: '👤 Needs decision', color: 'YELLOW' },
                  ],
                },
              ],
            },
            items: {
              totalCount: 2,
              nodes: [
                makeGraphqlItem({
                  id: 'card-closed-decision',
                  statusName: '👤 Needs decision',
                  statusUpdatedAt: '2026-10-10T08:00:00Z',
                  content: makeIssueContent({
                    number: 301,
                    title: 'fix: closed while in decision lane',
                    state: 'CLOSED',
                  }),
                }),
                makeGraphqlItem({
                  id: 'card-open-decision',
                  statusName: '👤 Needs decision',
                  statusUpdatedAt: '2026-10-10T09:00:00Z',
                  content: makeIssueContent({
                    number: 302,
                    title: 'feat: open decision card',
                    state: 'OPEN',
                  }),
                }),
              ],
            },
          },
        },
      },
    };

    const snap = buildFactorySnapshot([pageWithPriority], BURNDOWN_BLUEPRINT, NOW);

    // P09: Priority options did NOT become board-only stations
    expect(snap.stations.some((s) => s.label === 'P0 Critical' || s.label === 'P1 Normal')).toBe(
      false,
    );
    expect(snap.stations.filter((s) => s.presence === 'board-only')).toEqual([]);

    // F16: closed card in H1 (role 'decision') gets flag 'discrepancy', taking precedence over 'decision'
    const closedDecision = snap.cards.find((c) => c.id === 'card-closed-decision');
    const openDecision = snap.cards.find((c) => c.id === 'card-open-decision');
    expect(closedDecision?.discrepancy).toBe('Closed in tracker while recorded outside Done');
    expect(closedDecision?.flag).toBe('discrepancy');
    expect(openDecision?.discrepancy).toBeNull();
    expect(openDecision?.flag).toBe('decision');

    // ST5: stationView reports discrepancies === 1 on H1
    const h1 = snap.stations.find((s) => s.id === 'H1');
    const h2 = snap.stations.find((s) => s.id === 'H2');
    expect(h1).toBeDefined();
    expect(h2).toBeDefined();
    if (!(h1 && h2)) return;
    expect(h1.presence).toBe('board-and-blueprint');
    expect(h2.presence).toBe('blueprint-only');
    const view = stationView(snap, h1, { family: null, selectedCardId: null, limit: 7 });
    expect(view.discrepancies).toBe(1);
    expect(view.cards).toHaveLength(2);

    // LY1: phase containing both a blueprint-only station (H2) and a populated station (H1) is NOT allUnavailable
    const partition = partitionPhaseStations([h1, h2], undefined, { kind: 'none' }, null);
    expect(partition.allUnavailable).toBe(false);
    expect(partition.fullStations.map((s) => s.id)).toEqual(['H1', 'H2']);
    expect(partition.emptyStations).toEqual([]);
  });

  test('S3: estimateConfigNoticeHeight deducts wrapped notice height at 650x340 while keeping Board settings Save & load reachable', () => {
    expect(estimateConfigNoticeHeight(null, 454)).toBe(0);
    expect(estimateConfigNoticeHeight('   ', 454)).toBe(0);

    const longNotice =
      'Settings apply only to this session. Move data/simian-space/board-config.json aside in your Herdr home, then save again.';
    const narrowNoticeH = estimateConfigNoticeHeight(longNotice, 454);
    const wideNoticeH = estimateConfigNoticeHeight(longNotice, 1368);
    expect(narrowNoticeH).toBeGreaterThan(wideNoticeH);
    expect(wideNoticeH).toBeGreaterThan(0);

    // At 650x340 (canvas 454x254), deducting the wrapped strip leaves a bounded scrollable body + full header/footer
    const remainingH = 254 - narrowNoticeH;
    const budget = computeBoardConfigLayout(remainingH);
    expect(budget.headerHeight).toBe(BOARD_CONFIG_HEADER_H);
    expect(budget.footerHeight).toBe(BOARD_CONFIG_FOOTER_H);
    expect(budget.bodyHeight).toBeGreaterThan(40);
    expect(budget.cardHeight + budget.outerPadY * 2).toBeLessThanOrEqual(remainingH);
  });

  test('Review 8 step 4 (M2 + gaps 4 & 12): exact blueprint label claims lane before normalized match, case-distinct options stay separate, and card placement refuses case-insensitive fallback', () => {
    // M2: 'MERGED' appears before exact blueprint label '✅ Merged'; '✅ Merged' must claim T1 (role 'done')
    // while 'MERGED' becomes board-only (role 'unknown') with no false discrepancy on its open card.
    const m2Items: SyntheticItemSpec[] = [
      {
        id: 'open-in-merged-upper',
        statusName: 'MERGED',
        statusUpdatedAt: '2026-10-10T08:00:00Z',
        content: makeIssueContent({
          number: 401,
          title: 'feat: open in board-only MERGED',
          state: 'OPEN',
        }),
      },
      {
        id: 'closed-in-exact-merged',
        statusName: '✅ Merged',
        statusUpdatedAt: '2026-10-10T08:30:00Z',
        content: makeIssueContent({
          number: 402,
          title: 'feat: closed in exact Merged',
          state: 'CLOSED',
        }),
      },
      {
        id: 'open-in-exact-merged',
        statusName: '✅ Merged',
        statusUpdatedAt: '2026-10-10T09:00:00Z',
        content: makeIssueContent({
          number: 403,
          title: 'fix: open in exact Merged',
          state: 'OPEN',
        }),
      },
    ];
    const m2Snap = buildFactorySnapshot(
      [wrapOrgPage(['MERGED', '✅ Merged'], m2Items.map(makeGraphqlItem))],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    const t1 = m2Snap.stations.find((s) => s.id === 'T1');
    const boardMerged = m2Snap.stations.find((s) => s.id === 'board:merged');
    expect(t1?.presence).toBe('board-and-blueprint');
    expect(t1?.role).toBe('done');
    expect(t1?.cardIds).toEqual(['closed-in-exact-merged', 'open-in-exact-merged']);
    expect(boardMerged?.presence).toBe('board-only');
    expect(boardMerged?.role).toBe('unknown');
    expect(boardMerged?.cardIds).toEqual(['open-in-merged-upper']);

    expect(m2Snap.cards.find((c) => c.id === 'open-in-merged-upper')?.discrepancy).toBeNull();
    expect(m2Snap.cards.find((c) => c.id === 'closed-in-exact-merged')?.discrepancy).toBeNull();
    expect(m2Snap.cards.find((c) => c.id === 'open-in-exact-merged')?.discrepancy).toBe(
      'Open in tracker while recorded in Done',
    );
    expect(m2Snap.discrepancyCount).toBe(1);

    // Review 9 row 15: exact-label pass is strictly case-sensitive ('✅ MERGED' listed before
    // '✅ Merged' must NOT steal blueprint lane T1; only exact '✅ Merged' claims T1).
    const exactCaseSnap = buildFactorySnapshot(
      [
        wrapOrgPage(
          ['✅ MERGED', '✅ Merged'],
          [
            makeGraphqlItem({
              id: 'open-in-upper-emoji-merged',
              statusName: '✅ MERGED',
              statusUpdatedAt: '2026-10-10T08:00:00Z',
              content: makeIssueContent({
                number: 404,
                title: 'feat: open in uppercase emoji MERGED',
                state: 'OPEN',
              }),
            }),
            makeGraphqlItem({
              id: 'closed-in-exact-emoji-merged',
              statusName: '✅ Merged',
              statusUpdatedAt: '2026-10-10T08:30:00Z',
              content: makeIssueContent({
                number: 405,
                title: 'feat: closed in exact emoji Merged',
                state: 'CLOSED',
              }),
            }),
          ],
        ),
      ],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    const exactCaseT1 = exactCaseSnap.stations.find((s) => s.id === 'T1');
    const exactCaseBoardOnly = exactCaseSnap.stations.find((s) => s.id === 'board:merged');
    expect(exactCaseT1?.presence).toBe('board-and-blueprint');
    expect(exactCaseT1?.role).toBe('done');
    expect(exactCaseT1?.cardIds).toEqual(['closed-in-exact-emoji-merged']);
    expect(exactCaseBoardOnly?.presence).toBe('board-only');
    expect(exactCaseBoardOnly?.role).toBe('unknown');
    expect(exactCaseBoardOnly?.cardIds).toEqual(['open-in-upper-emoji-merged']);
    expect(exactCaseSnap.discrepancyCount).toBe(0);

    // Gap 4: case-distinct options ('Ready' and 'ready') stay separate in parseBoardPages and both receive their cards
    const caseItems: SyntheticItemSpec[] = [
      {
        id: 'card-upper-ready',
        statusName: 'Ready',
        statusUpdatedAt: '2026-10-10T08:00:00Z',
        content: makeIssueContent({ number: 410, title: 'feat: upper Ready', state: 'OPEN' }),
      },
      {
        id: 'card-lower-ready',
        statusName: 'ready',
        statusUpdatedAt: '2026-10-10T09:00:00Z',
        content: makeIssueContent({ number: 411, title: 'feat: lower ready', state: 'OPEN' }),
      },
    ];
    const caseSnap = buildFactorySnapshot(
      [wrapOrgPage(['Ready', 'ready'], caseItems.map(makeGraphqlItem))],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    expect(caseSnap.stations.find((s) => s.id === 'B1')?.cardIds).toEqual(['card-upper-ready']);
    expect(caseSnap.stations.find((s) => s.id === 'board:ready')?.cardIds).toEqual([
      'card-lower-ready',
    ]);
    expect(caseSnap.unclassifiedCardIds).toEqual([]);

    // Gap 12: card placement uses exact status option ONLY (no .toLowerCase() fallback)
    const strictCaseSnap = buildFactorySnapshot(
      [
        wrapOrgPage(
          ['ready'],
          [
            makeGraphqlItem({
              id: 'card-mismatch-case',
              statusName: 'Ready',
              statusUpdatedAt: '2026-10-10T09:00:00Z',
              content: makeIssueContent({
                number: 412,
                title: 'feat: mismatched case',
                state: 'OPEN',
              }),
            }),
          ],
        ),
      ],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    expect(strictCaseSnap.stations.find((s) => s.id === 'B1')?.cardIds).toEqual([]);
    expect(strictCaseSnap.unclassifiedCardIds).toEqual(['card-mismatch-case']);
  });

  test('A1: orderedDiagramPhases treats Object.prototype property names as unranked decision phases', () => {
    const prototypeIds = [
      'constructor',
      '__proto__',
      'toString',
      'valueOf',
      'hasOwnProperty',
    ] as const;

    const baseFactory = buildFactorySnapshot(
      [wrapOrgPage(['📏 Inbox'], [])],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    const factoryWithProtoPhases: Factory = {
      ...baseFactory,
      phases: [
        // Put prototype-named decision phases AHEAD of ranked decision phases
        ...prototypeIds.map((id) => ({
          id,
          label: `Custom ${id}`,
          column: 'decisions' as const,
          stationIds: [],
          collapsedByDefault: false,
        })),
        {
          id: 'phase-dead-letters',
          label: 'Dead letters',
          column: 'decisions',
          stationIds: [],
          collapsedByDefault: false,
        },
        {
          id: 'phase-panel',
          label: 'Panel',
          column: 'decisions',
          stationIds: [],
          collapsedByDefault: false,
        },
        {
          id: 'phase-human',
          label: 'Human',
          column: 'decisions',
          stationIds: [],
          collapsedByDefault: false,
        },
      ],
    };

    const orderedIds = orderedDiagramPhases(factoryWithProtoPhases).map((p) => p.id);
    expect(orderedIds).toEqual([
      'phase-human',
      'phase-panel',
      'phase-dead-letters',
      ...prototypeIds,
    ]);
  });

  test('H13 (B4): Panel review (P1) is work in Live, excluded from Decisions, kept in its branch total with separate Panel subtotal in tooltip alongside board-only work', () => {
    const allLaneLabels = BURNDOWN_BLUEPRINT.lanes.map((l) => l.label);
    const labelOf = (key: string): string => {
      const found = BURNDOWN_BLUEPRINT.lanes.find((l) => l.key === key);
      if (!found) throw new Error(`Missing lane ${key}`);
      return found.label;
    };
    const mkItem = (id: string, num: number, statusName: string) => ({
      id,
      status: { name: statusName, updatedAt: '2026-10-09T12:00:00Z' },
      content: {
        __typename: 'Issue',
        number: num,
        title: `feat: item ${num}`,
        url: `https://github.com/example/app/issues/${num}`,
        state: 'OPEN',
        labels: { nodes: [] },
      },
    });

    const page = wrapOrgPage(
      [...allLaneLabels, 'Custom Triage'],
      [
        mkItem('PVTI_p1_1', 201, labelOf('P1')),
        mkItem('PVTI_p1_2', 202, labelOf('P1')),
        mkItem('PVTI_p1_3', 203, labelOf('P1')),
        mkItem('PVTI_h1_1', 204, labelOf('H1')),
        mkItem('PVTI_h1_2', 205, labelOf('H1')),
        mkItem('PVTI_h2_1', 206, labelOf('H2')),
        mkItem('PVTI_h3_1', 207, labelOf('H3')),
        mkItem('PVTI_q2_1', 208, labelOf('Q2')),
        mkItem('PVTI_bo_1', 209, 'Custom Triage'),
        mkItem('PVTI_bo_2', 210, 'Custom Triage'),
      ],
    );
    const snap = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);
    const p1 = snap.stations.find((s) => s.id === 'P1');
    expect(p1?.role).toBe('work');
    expect(p1?.cardIds).toHaveLength(3);

    // Decisions counts only H1 (2) + H2 (1) = 3, strictly excluding P1 (3)
    expect(snap.decisionCount).toBe(3);
    expect(factoryTotals(snap).decisionCount).toBe(3);
    expect(decisionStations(snap).map((s) => s.id)).toEqual(['H1', 'H2']);

    // Narrow decisions branch keeps P1 in its total (3+1+1+3+2 = 10) with separate Panel subtotal alongside other
    const branches = summarizeNarrowBranches(snap);
    expect(branches.decisions.decisions).toBe(3);
    expect(branches.decisions.parked).toBe(1);
    expect(branches.decisions.deadLetters).toBe(1);
    expect(branches.decisions.panel).toBe(3);
    expect(branches.decisions.other).toBe(2);
    expect(branches.decisions.total).toBe(10);
    expect(branches.decisions.label).toBe('Decisions, panel, parked, recovery + other (10)');
    expect(branches.decisions.tooltip).toBe(
      '3 decisions · 1 parked · 1 dead letter · 3 panel · 2 other',
    );

    // H13b (item 6): when Panel review holds cards and there are no board-only statuses,
    // the narrow branch tab reads "Decisions, panel, parked + recovery (N)"; unchanged when Panel is empty.
    const pagePanelOnly = wrapOrgPage(allLaneLabels, [
      mkItem('PVTI_p1_a', 301, labelOf('P1')),
      mkItem('PVTI_p1_b', 302, labelOf('P1')),
      mkItem('PVTI_p1_c', 303, labelOf('P1')),
      mkItem('PVTI_h1_a', 304, labelOf('H1')),
      mkItem('PVTI_h2_a', 305, labelOf('H2')),
      mkItem('PVTI_h2_b', 306, labelOf('H2')),
    ]);
    const panelOnlyBranches = summarizeNarrowBranches(
      buildFactorySnapshot([pagePanelOnly], BURNDOWN_BLUEPRINT, NOW),
    );
    expect(panelOnlyBranches.decisions.decisions).toBe(3);
    expect(panelOnlyBranches.decisions.panel).toBe(3);
    expect(panelOnlyBranches.decisions.total).toBe(6);
    expect(panelOnlyBranches.decisions.label).toBe('Decisions, panel, parked + recovery (6)');
    expect(panelOnlyBranches.decisions.tooltip).toBe(
      '3 decisions · 0 parked · 0 dead letters · 3 panel',
    );
  });
});

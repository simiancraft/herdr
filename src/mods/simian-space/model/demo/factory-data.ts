import { openDecisions } from '../factory/totals.ts';
import { cardRefKey } from '../family.ts';
import type { Card, CardFlag, Factory, IssueKind, KindSource, Phase, Station } from '../types.ts';

interface SyntheticFactoryResult {
  factory: Factory;
  epicCard: Card;
  schemaCheckCard: Card;
  designerCard: Card;
  reviewerCard: Card;
  landingCard: Card;
}

interface CardPushSpec {
  stationId: string | null;
  title: string;
  kind: IssueKind;
  kindSource: KindSource;
  trackerState?: 'open' | 'closed';
  discrepancy?: string | null;
  flag?: CardFlag | null;
  isParent?: boolean;
  parentNumber?: number | null;
  childrenReported?: number | null;
  waitReason?: string | null;
  placedMins?: number | null;
  prNumber?: number | null;
  evidence?: string | null;
  explicitNumber?: number;
}

interface CardBuilder {
  epicNumber: number;
  cards: Card[];
  epicChildKeys: string[];
  pushCard: (spec: CardPushSpec) => Card;
}

type StationTemplate = Omit<Station, 'cardIds' | 'oldestPlacedAtMs'> & {
  omitOldestPlacedAt?: boolean;
};

export const DEMO_REPO = 'example/nebula-factory';
const CARD_KINDS: readonly IssueKind[] = ['feature', 'fix', 'test', 'refactor', 'docs', 'unknown'];
const CARD_KIND_SOURCES: readonly KindSource[] = [
  'issue-type',
  'label',
  'title-prefix',
  'label',
  'title-prefix',
  null,
];

const DEMO_PHASES: readonly Phase[] = [
  {
    id: 'phase-carving',
    label: 'Carving & Epics',
    column: 'carving',
    stationIds: ['C1', 'C5'],
    collapsedByDefault: false,
  },
  {
    id: 'phase-waits',
    label: 'Dependency Waits',
    column: 'carving',
    stationIds: ['W1', 'W2'],
    collapsedByDefault: false,
  },
  {
    id: 'phase-intake',
    label: 'Intake & Dispatch',
    column: 'delivery',
    stationIds: ['A1', 'B1'],
    collapsedByDefault: false,
  },
  {
    id: 'phase-build',
    label: 'Build & Proof',
    column: 'delivery',
    stationIds: ['D1'],
    collapsedByDefault: false,
  },
  {
    id: 'phase-review',
    label: 'Review',
    column: 'delivery',
    stationIds: ['E1', 'E3'],
    collapsedByDefault: false,
  },
  {
    id: 'phase-landing',
    label: 'Serial Landing',
    column: 'delivery',
    stationIds: ['F1', 'F3'],
    collapsedByDefault: false,
  },
  {
    id: 'phase-done',
    label: 'Done',
    column: 'delivery',
    stationIds: ['T1', 'T2'],
    collapsedByDefault: true,
  },
  {
    id: 'phase-human',
    label: 'Human Decisions',
    column: 'decisions',
    stationIds: ['H1', 'H2'],
    collapsedByDefault: false,
  },
  {
    id: 'phase-dlq',
    label: 'Recovery',
    column: 'decisions',
    stationIds: ['Q1', 'Q2'],
    collapsedByDefault: false,
  },
  {
    id: 'phase-parked',
    label: 'Parked Holds',
    column: 'decisions',
    stationIds: ['P1'],
    collapsedByDefault: false,
  },
];

const DEMO_STATION_TEMPLATES: readonly StationTemplate[] = [
  {
    id: 'C1',
    code: 'C1',
    label: 'To carve',
    phaseId: 'phase-carving',
    column: 'carving',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [{ toStationId: 'C5', label: 'Carve & spawn', condition: 'Cut confirmed' }],
    metrics: { arrivals: 3, departures: 2, retries: 0, waitingShare: '68% wait' },
  },
  {
    id: 'C5',
    code: 'C5',
    label: 'Epic in flight',
    phaseId: 'phase-carving',
    column: 'carving',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [{ toStationId: 'T2', label: 'Roll up', condition: 'All children done' }],
    metrics: { arrivals: 4, departures: 1, retries: 0, waitingShare: '82% wait' },
  },
  {
    id: 'W1',
    code: 'W1',
    label: 'Blocked by sibling',
    phaseId: 'phase-waits',
    column: 'carving',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [{ toStationId: 'B1', label: 'Unblock', condition: 'Blocking sibling merged' }],
    metrics: { arrivals: 7, departures: 2, retries: 0, waitingShare: '100% wait' },
  },
  {
    id: 'W2',
    code: 'W2',
    label: 'Paused by epic',
    phaseId: 'phase-waits',
    column: 'carving',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [{ toStationId: 'B1', label: 'Resume', condition: 'Parent epic resumed' }],
    metrics: { arrivals: 2, departures: 0, retries: 0, waitingShare: '100% wait' },
  },
  {
    id: 'A1',
    code: 'A1',
    label: 'Inbox',
    phaseId: 'phase-intake',
    column: 'delivery',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [
      { toStationId: 'B1', label: 'Appraise -> Ready', condition: 'Scoped single issue' },
      { toStationId: 'C1', label: 'Appraise -> To carve', condition: 'Needs epic split' },
    ],
    metrics: { arrivals: 14, departures: 6, retries: 0, waitingShare: '74% wait' },
  },
  {
    id: 'B1',
    code: 'B1',
    label: 'Ready',
    phaseId: 'phase-intake',
    column: 'delivery',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [
      { toStationId: 'D1', label: 'Dispatch to Coding', condition: 'WIP slot available' },
      { toStationId: 'W1', label: 'Blocked by sibling', condition: 'Dependency unmet' },
    ],
    metrics: { arrivals: 12, departures: 6, retries: 1, waitingShare: '61% wait' },
  },
  {
    id: 'D1',
    code: 'D1',
    label: 'Coding & Proving',
    phaseId: 'phase-build',
    column: 'delivery',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [{ toStationId: 'E1', label: 'Submit proof', condition: 'Tests & evidence green' }],
    metrics: { arrivals: 9, departures: 9, retries: 2, waitingShare: '14% wait' },
  },
  {
    id: 'E1',
    code: 'E1',
    label: 'Review',
    phaseId: 'phase-review',
    column: 'delivery',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [
      { toStationId: 'F1', label: 'Approve', condition: 'Reviewer signs off' },
      { toStationId: 'D1', label: 'Send back (rework)', condition: 'Proof or fix requested' },
    ],
    metrics: { arrivals: 10, departures: 10, retries: 2, waitingShare: '22% wait' },
  },
  {
    id: 'E3',
    code: 'E3',
    label: 'Panel review',
    phaseId: 'phase-review',
    column: 'delivery',
    presence: 'blueprint-only',
    role: 'work',
    exits: [],
    metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    omitOldestPlacedAt: true,
  },
  {
    id: 'F1',
    code: 'F1',
    label: 'Approved',
    phaseId: 'phase-landing',
    column: 'delivery',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [
      { toStationId: 'F3', label: 'Enter merge checks', condition: 'Serial merge slot free' },
    ],
    metrics: { arrivals: 8, departures: 6, retries: 1, waitingShare: '54% wait' },
  },
  {
    id: 'F3',
    code: 'F3',
    label: 'Checks pending',
    phaseId: 'phase-landing',
    column: 'delivery',
    presence: 'board-and-blueprint',
    role: 'work',
    exits: [
      { toStationId: 'T1', label: 'Merge', condition: 'Checks green & up to date' },
      { toStationId: 'Q2', label: 'Landing DLQ', condition: 'Retries exhausted' },
    ],
    metrics: { arrivals: 6, departures: 5, retries: 1, waitingShare: '31% wait' },
  },
  {
    id: 'T1',
    code: 'T1',
    label: 'Merged',
    phaseId: 'phase-done',
    column: 'delivery',
    presence: 'board-and-blueprint',
    role: 'done',
    exits: [],
    metrics: { arrivals: 40, departures: 0, retries: 0, waitingShare: null },
    omitOldestPlacedAt: true,
  },
  {
    id: 'T2',
    code: 'T2',
    label: 'Closed without code',
    phaseId: 'phase-done',
    column: 'delivery',
    presence: 'board-and-blueprint',
    role: 'done',
    exits: [],
    metrics: { arrivals: 15, departures: 0, retries: 0, waitingShare: null },
    omitOldestPlacedAt: true,
  },
  {
    id: 'H1',
    code: 'H1',
    label: 'Needs decision',
    phaseId: 'phase-human',
    column: 'decisions',
    presence: 'board-and-blueprint',
    role: 'decision',
    exits: [{ toStationId: 'A1', label: 'Return with ruling', condition: 'Operator decides' }],
    metrics: { arrivals: 4, departures: 1, retries: 0, waitingShare: '100% wait' },
  },
  {
    id: 'H2',
    code: 'H2',
    label: 'Needs human',
    phaseId: 'phase-human',
    column: 'decisions',
    presence: 'board-and-blueprint',
    role: 'decision',
    exits: [{ toStationId: 'B1', label: 'Resume automation', condition: 'Manual step done' }],
    metrics: { arrivals: 3, departures: 1, retries: 0, waitingShare: '100% wait' },
  },
  {
    id: 'Q1',
    code: 'Q1',
    label: 'Carve DLQ',
    phaseId: 'phase-dlq',
    column: 'decisions',
    presence: 'board-and-blueprint',
    role: 'dlq',
    exits: [{ toStationId: 'C1', label: 'Retry carve', condition: 'Scope clarified' }],
    metrics: { arrivals: 1, departures: 0, retries: 3, waitingShare: '100% wait' },
  },
  {
    id: 'Q2',
    code: 'Q2',
    label: 'Landing DLQ',
    phaseId: 'phase-dlq',
    column: 'decisions',
    presence: 'board-and-blueprint',
    role: 'dlq',
    exits: [{ toStationId: 'F1', label: 'Re-queue landing', condition: 'Conflict resolved' }],
    metrics: { arrivals: 1, departures: 0, retries: 3, waitingShare: '100% wait' },
  },
  {
    id: 'P1',
    code: 'P1',
    label: 'Parked',
    phaseId: 'phase-parked',
    column: 'decisions',
    presence: 'board-and-blueprint',
    role: 'parked',
    exits: [{ toStationId: 'A1', label: 'Unpark', condition: 'Reprioritized' }],
    metrics: { arrivals: 7, departures: 0, retries: 0, waitingShare: '100% wait' },
  },
];

/**
 * Builds the 100-card synthetic factory fixture with 10-child epic family,
 * unavailable blueprint lane, closed-in-parked discrepancies, and unclassified cards.
 */
export function buildSynthetic100Factory(nowMs: number): SyntheticFactoryResult {
  const builder = createCardBuilder(nowMs);
  const epicCard = addEpicAndIntakeCards(builder);
  const { schemaCheckCard, designerCard, reviewerCard } = addReadyCards(builder);
  const landingCard = addCarveDeliveryAndWaitCards(builder);
  const unclassifiedCardIds = addDecisionParkedAndDoneCards(builder);

  epicCard.childKeys = builder.epicChildKeys;
  epicCard.childrenReported = builder.epicChildKeys.length;

  const stations = buildStations(builder.cards);
  const phases = DEMO_PHASES.map((phase) => ({ ...phase, stationIds: [...phase.stationIds] }));
  const decisionCount = openDecisions(stations, builder.cards);
  const discrepancyCount = builder.cards.filter((card) => card.discrepancy !== null).length;

  return {
    factory: {
      id: 'fac-nebula',
      name: 'Aurora Loom',
      repository: DEMO_REPO,
      boardLabel: 'Synthetic Board · 100 cards',
      blueprintVersion: 'burndown v2 (comparison)',
      blueprintMismatchNote:
        'Board lacks Panel review lane from blueprint v2; shown distinctly as unavailable.',
      sourceLabel: 'Synthetic GitHub snapshot (read-only)',
      refreshedAtMs: nowMs - 45_000,
      boardUpdatedAtMs: nowMs - 300_000,
      staleError: null,
      lineState: 'active',
      pauseReason: null,
      driverLabel: 'Landing Driver · forge-east/t9',
      workforceOccupied: 3,
      workforceCapacity: 4,
      phases,
      stations,
      cards: builder.cards,
      unclassifiedCardIds,
      decisionCount,
      discrepancyCount,
    },
    epicCard,
    schemaCheckCard,
    designerCard,
    reviewerCard,
    landingCard,
  };
}

export function buildSatelliteFactory(
  nowMs: number,
  kind: 'ember' | 'tidal' | 'zephyr' | 'solstice',
): Factory {
  const spec = satelliteSpec(kind);
  const { id, name, boardLabel, ageMins, cached, jobs, sites, doneCount } = spec;
  const repository = `example/${id}`;
  const refreshedAtMs = nowMs - ageMins * 60_000;
  const builder = createCardBuilder(refreshedAtMs, repository, `${id}-`);
  for (const site of sites) {
    for (const job of jobs) {
      const i = builder.cards.length;
      const review = (cached && i < 2) || (kind === 'zephyr' && i === 0);
      const stationId = review
        ? 'H1'
        : kind === 'zephyr'
          ? i % 3 === 0
            ? 'A1'
            : i % 3 === 1
              ? 'D1'
              : 'E1'
          : kind === 'solstice'
            ? i % 2 === 0
              ? 'B1'
              : 'F1'
            : i % 3 === 0
              ? 'A1'
              : i % 3 === 1
                ? 'B1'
                : 'F3';
      builder.pushCard({
        title: `${site} · ${job}`,
        kind: kind === 'zephyr' ? 'feature' : kind === 'solstice' ? 'refactor' : 'test',
        kindSource: 'label',
        stationId,
        flag: review ? 'decision' : null,
        placedMins: 10 + i * 3,
      });
    }
  }
  for (let d = 0; d < doneCount; d += 1) {
    builder.pushCard({
      title: `Completed validation #${d + 1}`,
      kind: 'docs',
      kindSource: 'title-prefix',
      stationId: 'T1',
      trackerState: 'closed',
    });
  }
  const stations = buildStations(builder.cards);
  return {
    id,
    name,
    repository,
    boardLabel,
    blueprintVersion: 'burndown v2',
    blueprintMismatchNote: null,
    sourceLabel: 'Synthetic GitHub snapshot (read-only)',
    refreshedAtMs,
    boardUpdatedAtMs: refreshedAtMs - 60_000,
    staleError: cached ? 'Unavailable. Showing the last complete read.' : null,
    lineState: cached ? 'unknown' : 'active',
    pauseReason: null,
    driverLabel: null,
    workforceOccupied: null,
    workforceCapacity: null,
    phases: DEMO_PHASES.map((phase) => ({ ...phase, stationIds: [...phase.stationIds] })),
    stations,
    cards: builder.cards,
    unclassifiedCardIds: [],
    decisionCount: openDecisions(stations, builder.cards),
    discrepancyCount: 0,
  };
}

function satelliteSpec(kind: 'ember' | 'tidal' | 'zephyr' | 'solstice') {
  switch (kind) {
    case 'ember':
      return {
        id: 'ember-kiln',
        name: 'Ember Kiln',
        boardLabel: 'Thermal shield trials',
        ageMins: 4,
        cached: false,
        doneCount: 0,
        jobs: ['Inspect ceramic seams', 'Calibrate heat sensors', 'Measure shield erosion'],
        sites: ['Bow', 'Port', 'Starboard', 'Stern'],
      };
    case 'tidal':
      return {
        id: 'tidal-archive',
        name: 'Tidal Archive',
        boardLabel: 'Deep ocean recordings',
        ageMins: 120,
        cached: true,
        doneCount: 0,
        jobs: [
          'Remove propeller noise',
          'Identify whale calls',
          'Align hydrophone clocks',
          'Map the reef boundary',
        ],
        sites: ['North trench', 'Reef shelf', 'South channel', 'Lagoon', 'Seamount', 'Deep basin'],
      };
    case 'zephyr':
      return {
        id: 'zephyr-foundry',
        name: 'Zephyr Foundry',
        boardLabel: 'Wind tunnel telemetry',
        ageMins: 2,
        cached: false,
        doneCount: 6,
        jobs: ['Balance rotor pitch', 'Sample wake pressure', 'Verify stall margin'],
        sites: ['Bay A', 'Bay B', 'Bay C', 'Bay D', 'Bay E'],
      };
    case 'solstice':
      return {
        id: 'solstice-array',
        name: 'Solstice Array',
        boardLabel: 'Solar mirror alignment',
        ageMins: 9,
        cached: false,
        doneCount: 10,
        jobs: ['Track azimuth drift', 'Clean heliostat facet', 'Log flux density'],
        sites: ['Ring 1', 'Ring 2', 'Ring 3'],
      };
  }
}
function createCardBuilder(nowMs: number, repository = DEMO_REPO, idPrefix = 'iss-'): CardBuilder {
  const mins = (m: number) => nowMs - m * 60_000;
  const cards: Card[] = [];
  const epicChildKeys: string[] = [];
  const epicNumber = 101;
  let nextNum = 102;

  const pushCard = (spec: CardPushSpec): Card => {
    const num = spec.explicitNumber ?? nextNum++;
    const key = cardRefKey(repository, num);
    if (spec.parentNumber === epicNumber && key !== null) {
      epicChildKeys.push(key);
    }
    const prNumber = spec.prNumber ?? null;
    const parentNumber = spec.parentNumber ?? null;
    const card: Card = {
      id: `${idPrefix}${num}`,
      itemType: 'issue',
      repository: repository,
      number: num,
      title: spec.title,
      kind: spec.kind,
      kindSource: spec.kindSource,
      stationId: spec.stationId,
      trackerState: spec.trackerState ?? 'open',
      discrepancy: spec.discrepancy ?? null,
      flag: spec.flag ?? (spec.discrepancy ? 'discrepancy' : null),
      isParent: spec.isParent ?? false,
      parentRepository: parentNumber !== null ? repository : null,
      parentNumber,
      childKeys: [],
      childrenReported: spec.childrenReported ?? null,
      blockedByKeys: [],
      blockedByTotal: null,
      waitReason: spec.waitReason ?? null,
      placedAtMs:
        spec.placedMins !== undefined && spec.placedMins !== null ? mins(spec.placedMins) : null,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber,
      prUrl: prNumber !== null ? `https://github.com/${repository}/pull/${prNumber}` : null,
      url: `https://github.com/${repository}/issues/${num}`,
      latestEvidence: spec.evidence ?? null,
    };
    cards.push(card);
    return card;
  };

  return { epicNumber, cards, epicChildKeys, pushCard };
}

function addEpicAndIntakeCards(builder: CardBuilder): Card {
  const epicCard = builder.pushCard({
    explicitNumber: builder.epicNumber,
    stationId: 'C5',
    title: 'Epic: Reconcile factory statechart lanes and family views',
    kind: 'feature',
    kindSource: 'issue-type',
    isParent: true,
    waitReason: '10 child issues active across Inbox, Ready, and Parked',
    placedMins: 46,
    evidence: 'Carved into 10 tracked work orders; 5 ready for coding dispatch.',
  });

  for (let i = 0; i < 3; i += 1) {
    builder.pushCard({
      stationId: 'C5',
      title: `Epic: Parallel telemetry collector phase ${i + 2}`,
      kind: 'feature',
      kindSource: 'title-prefix',
      isParent: false,
      waitReason: 'Waiting on child rollups',
      placedMins: 90 + i * 25,
    });
  }

  const inboxEpicTitles = [
    'feat: surface unavailable stations distinctly from empty lanes',
    'test: verify family filter counts parent separately from children',
    'docs: document burndown blueprint version comparison rules',
    'refactor: isolate board discrepancy reporting from alerts',
  ];
  for (let i = 0; i < 4; i += 1) {
    builder.pushCard({
      stationId: 'A1',
      title: inboxEpicTitles[i] ?? 'Child intake item',
      kind: CARD_KINDS[i % 4] ?? 'feature',
      kindSource: CARD_KIND_SOURCES[i % 4] ?? 'title-prefix',
      parentNumber: builder.epicNumber,
      waitReason: 'Awaiting appraisal',
      placedMins: 18 + i * 7,
    });
  }
  for (let i = 0; i < 4; i += 1) {
    builder.pushCard({
      stationId: 'A1',
      title: `Intake work order #${i + 1}: evaluate remote machine reconnection`,
      kind: CARD_KINDS[(i + 1) % CARD_KINDS.length] ?? 'unknown',
      kindSource: CARD_KIND_SOURCES[(i + 1) % CARD_KIND_SOURCES.length] ?? null,
      waitReason: 'Unappraised',
      placedMins: 35 + i * 9,
    });
  }
  return epicCard;
}

function addReadyCards(builder: CardBuilder): {
  schemaCheckCard: Card;
  designerCard: Card;
  reviewerCard: Card;
} {
  const schemaCheckCard = builder.pushCard({
    stationId: 'B1',
    title: 'fix: preserve unavailable blueprint lanes on 36-status boards',
    kind: 'fix',
    kindSource: 'title-prefix',
    parentNumber: builder.epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 12,
    evidence: 'Reproduced mismatch between 36-lane board and 37-lane blueprint.',
  });
  const designerCard = builder.pushCard({
    stationId: 'B1',
    title: 'feat: render stellar canvas and rail shell for overlay',
    kind: 'feature',
    kindSource: 'title-prefix',
    parentNumber: builder.epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 18,
    evidence: 'Appraised and ready for dispatch.',
  });
  const reviewerCard = builder.pushCard({
    stationId: 'B1',
    title: 'test: verify reduced-motion visual indicators across cards',
    kind: 'test',
    kindSource: 'title-prefix',
    parentNumber: builder.epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 24,
    evidence: 'Appraised and ready for dispatch.',
  });
  builder.pushCard({
    stationId: 'B1',
    title: 'feat: add searchable lane drawer with filtered totals',
    kind: 'feature',
    kindSource: 'title-prefix',
    parentNumber: builder.epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 30,
    evidence: 'Appraised and ready for dispatch.',
  });
  builder.pushCard({
    stationId: 'B1',
    title: 'refactor: keep closed parked issues in recorded lane',
    kind: 'refactor',
    kindSource: 'title-prefix',
    parentNumber: builder.epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 36,
    evidence: 'Appraised and ready for dispatch.',
  });
  builder.pushCard({
    stationId: 'B1',
    title: 'fix: trim trailing whitespace in terminal copy helper',
    kind: 'fix',
    kindSource: 'label',
    waitReason: 'Unrelated ready item',
    placedMins: 28,
  });
  return { schemaCheckCard, designerCard, reviewerCard };
}

function addCarveDeliveryAndWaitCards(builder: CardBuilder): Card {
  builder.pushCard({
    stationId: 'C1',
    title: 'feat: multi-machine event replay compaction',
    kind: 'feature',
    kindSource: 'label',
    isParent: false,
    waitReason: 'Queued for carving',
    placedMins: 52,
  });
  builder.pushCard({
    stationId: 'F1',
    title: 'feat: serial merge queue check runner',
    kind: 'feature',
    kindSource: 'title-prefix',
    prNumber: 412,
    waitReason: 'Queued for serial merge',
    placedMins: 14,
  });
  builder.pushCard({
    stationId: 'F1',
    title: 'fix: keep pane focus after dismissing peek overlay',
    kind: 'fix',
    kindSource: 'title-prefix',
    prNumber: 415,
    waitReason: 'Waiting behind #412 in merge queue',
    placedMins: 9,
  });
  const landingCard = builder.pushCard({
    stationId: 'F3',
    title: 'feat: hardware-accelerated canvas background layer',
    kind: 'feature',
    kindSource: 'title-prefix',
    prNumber: 410,
    waitReason: 'CI checks running on forge-east',
    placedMins: 6,
    evidence: '18 of 20 checks green; integration suite active.',
  });

  for (let i = 0; i < 5; i += 1) {
    builder.pushCard({
      stationId: 'W1',
      title: `feat: downstream consumer step ${i + 1}`,
      kind: i % 2 === 0 ? 'feature' : 'test',
      kindSource: 'label',
      waitReason: 'Waiting on sibling PR merge',
      placedMins: 40 + i * 11,
    });
  }
  for (let i = 0; i < 2; i += 1) {
    builder.pushCard({
      stationId: 'W2',
      title: `refactor: follow-up cleanup batch ${i + 1}`,
      kind: 'refactor',
      kindSource: 'title-prefix',
      waitReason: 'Paused while parent epic revisits cut',
      placedMins: 65 + i * 15,
    });
  }
  return landingCard;
}

function addDecisionParkedAndDoneCards(builder: CardBuilder): string[] {
  builder.pushCard({
    stationId: 'Q1',
    title: 'feat: ambiguous scope split on legacy sync',
    kind: 'unknown',
    kindSource: null,
    flag: 'dead-letter',
    waitReason: 'Carve retries exhausted (3/3)',
    placedMins: 112,
  });
  builder.pushCard({
    stationId: 'Q2',
    title: 'fix: flaky race during concurrent checkout cleanup',
    kind: 'fix',
    kindSource: 'label',
    flag: 'dead-letter',
    prNumber: 398,
    waitReason: 'Catch-up retries exhausted after base conflict',
    placedMins: 84,
  });
  for (let i = 0; i < 3; i += 1) {
    builder.pushCard({
      stationId: 'H1',
      title: `Decision: retention policy for event bodies #${i + 1}`,
      kind: 'docs',
      kindSource: 'label',
      flag: 'decision',
      waitReason: 'Operator policy choice required',
      placedMins: 55 + i * 20,
    });
  }
  for (let i = 0; i < 2; i += 1) {
    builder.pushCard({
      stationId: 'H2',
      title: `Manual check: external webhook credentials #${i + 1}`,
      kind: 'fix',
      kindSource: 'label',
      flag: 'decision',
      waitReason: 'Requires manual credential rotation',
      placedMins: 70 + i * 18,
    });
  }

  builder.pushCard({
    stationId: 'P1',
    title: 'feat: optional animated shuttle trails for high-DPI displays',
    kind: 'feature',
    kindSource: 'title-prefix',
    parentNumber: builder.epicNumber,
    waitReason: 'Deferred until static mode verified',
    placedMins: 240,
  });
  for (let i = 0; i < 2; i += 1) {
    builder.pushCard({
      stationId: 'P1',
      title: `fix: legacy layout workaround #${i + 1} (closed on GitHub)`,
      kind: 'fix',
      kindSource: 'label',
      trackerState: 'closed',
      discrepancy:
        'Issue is Closed in GitHub tracker but still recorded in Parked on the board. Kept here without double-counting in Done.',
      waitReason: 'Board discrepancy (closed in tracker)',
      placedMins: 480 + i * 60,
    });
  }
  for (let i = 0; i < 4; i += 1) {
    builder.pushCard({
      stationId: 'P1',
      title: `Parked proposal #${i + 1}: secondary theme presets`,
      kind: i % 2 === 0 ? 'docs' : 'feature',
      kindSource: 'label',
      waitReason: 'Deliberate hold',
      placedMins: 320 + i * 30,
    });
  }

  const unclassifiedCardIds: string[] = [];
  for (let i = 0; i < 2; i += 1) {
    const unc = builder.pushCard({
      stationId: null,
      title: `Unplaced card #${i + 1}: missing board Status field`,
      kind: 'unknown',
      kindSource: null,
      waitReason: 'No status or phase recorded on board',
      placedMins: 150 + i * 25,
    });
    unclassifiedCardIds.push(unc.id);
  }

  for (let i = 0; i < 40; i += 1) {
    builder.pushCard({
      stationId: 'T1',
      title: `Delivered change #${i + 1}`,
      kind: CARD_KINDS[i % 5] ?? 'feature',
      kindSource: CARD_KIND_SOURCES[i % 5] ?? 'title-prefix',
      trackerState: 'closed',
    });
  }
  for (let i = 0; i < 15; i += 1) {
    builder.pushCard({
      stationId: 'T2',
      title: `Closed without code #${i + 1}`,
      kind: 'docs',
      kindSource: 'label',
      trackerState: 'closed',
    });
  }

  return unclassifiedCardIds;
}

function buildStations(cards: readonly Card[]): Station[] {
  const byStation = (stationId: string) =>
    cards.filter((card) => card.stationId === stationId).map((card) => card.id);

  const oldestPlacedAt = (stationId: string): number | null => {
    let oldest: number | null = null;
    for (const card of cards) {
      if (card.stationId !== stationId || card.placedAtMs === null) continue;
      if (oldest === null || card.placedAtMs < oldest) oldest = card.placedAtMs;
    }
    return oldest;
  };

  return DEMO_STATION_TEMPLATES.map(({ omitOldestPlacedAt, ...template }) => ({
    ...template,
    cardIds: template.presence === 'blueprint-only' ? [] : byStation(template.id),
    oldestPlacedAtMs: omitOldestPlacedAt === true ? null : oldestPlacedAt(template.id),
    exits: template.exits.map((exit) => ({ ...exit })),
    metrics: { ...template.metrics },
  }));
}

import { cardIdentityKey, cardRefKey } from './family.ts';
import { resolvePlacedMachineId } from './live/draft.ts';
import type {
  AttentionItem,
  Body,
  Card,
  CardFlag,
  ExchangeItem,
  Factory,
  IssueKind,
  KindSource,
  Machine,
  Phase,
  SimianSpaceSnapshot,
  Station,
  System,
  TimelineEvent,
  WorkstationItem,
} from './types.ts';

type DemoBodyInput = Partial<Body> &
  Pick<
    Body,
    'id' | 'address' | 'machineId' | 'machineName' | 'systemId' | 'systemName' | 'label' | 'status'
  >;

interface BodySummary {
  total: number;
  working: number;
  attention: number;
  moons: number;
}

/** Single-pass counter used to derive demo system and machine totals. */
export function summarizeBodies(bodies: readonly Body[]): BodySummary {
  let working = 0;
  let attention = 0;
  let moons = 0;
  for (const body of bodies) {
    if (body.status === 'working') working += 1;
    if (body.status === 'blocked') attention += 1;
    if (body.role === 'moon') moons += 1;
  }
  return {
    total: bodies.length,
    working,
    attention,
    moons,
  };
}

function demoBody(partial: DemoBodyInput): Body {
  return {
    placedMachineId: partial.machineId,
    ownSpaceName: null,
    paneId: null,
    role: 'planet',
    parentId: null,
    rootPlanetId: partial.parentId ?? partial.id,
    labelKind: 'role',
    title: null,
    software: null,
    modelName: null,
    modelSource: null,
    modelSizeLabel: null,
    sizeBand: 'unknown',
    account: null,
    accountInferred: false,
    sinceMs: null,
    sinceSource: 'agent',
    pinned: false,
    focused: false,
    unreadCompletion: false,
    currentTask: null,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: null,
    blockedRequest: null,
    rateLabel: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: null,
    branch: null,
    workstationId: null,
    cardKey: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: [],
    ...partial,
  };
}

interface SyntheticFactoryResult {
  factory: Factory;
  epicCard: Card;
  schemaCheckCard: Card;
  designerCard: Card;
  reviewerCard: Card;
  landingCard: Card;
}

/**
 * Private-free synthetic dataset for `props.demo` and preview screenshots.
 * Exercises Walkthrough A (blocked moon, hot/full/stuck distinction, unavailable machine)
 * and Walkthrough B (100-card synthetic factory with 10-child epic family and reconciliation).
 */
export function buildDemoSnapshot(nowMs: number): SimianSpaceSnapshot {
  const mins = (m: number) => nowMs - m * 60_000;

  const { factory, epicCard, schemaCheckCard, designerCard, reviewerCard, landingCard } =
    buildSynthetic100Factory(nowMs);

  const planetArch = demoBody({
    id: 'planet-arch',
    address: 'orbital-west/t1',
    machineId: 'mach-orbital',
    machineName: 'orbital-west',
    systemId: 'sys-nav',
    systemName: 'Navigation Core',
    paneId: 'pane-1',
    label: 'Architect',
    title: 'claude · nebula-core',
    software: 'Claude Code',
    modelName: 'Frontier-L',
    modelSource: 'reported',
    modelSizeLabel: 'undisclosed',
    sizeBand: 'unknown',
    account: 'team-primary',
    status: 'working',
    sinceMs: mins(14),
    pinned: true,
    currentTask: 'Reviewing navigation protocol types and factory reconciliation contracts',
    lastAction: 'Published model interfaces for factory stations',
    lastActionAtMs: mins(2),
    rateLabel: '38 tok/s out (5m)',
    intensity: 0.72,
    contextUsed: 168_000,
    contextCapacity: 200_000,
    cwd: '~/work/nebula-core',
    branch: 'feat/simian-space',
    workstationId: 'ws-nav-main',
    processes: [
      {
        address: 'orbital-west/t1p1',
        label: 'bun test',
        cwd: '~/work/nebula-core',
      },
    ],
    history: [
      {
        id: 'h-arch-1',
        atMs: mins(18),
        source: 'herdr',
        summary: 'Assigned to Navigation Core contract review',
        kind: 'assignment',
      },
      {
        id: 'h-arch-2',
        atMs: mins(7),
        source: 'hc',
        summary: 'Spawned subordinate moon Schema Check in shared worktree',
        kind: 'state',
      },
      {
        id: 'h-arch-3',
        atMs: mins(2),
        source: 'hc',
        summary: 'Sent interface update to Designer',
        kind: 'message',
      },
    ],
  });

  const moonSchema = demoBody({
    id: 'moon-schema',
    address: 'orbital-west/t1m1',
    machineId: 'mach-orbital',
    machineName: 'orbital-west',
    systemId: 'sys-nav',
    systemName: 'Navigation Core',
    role: 'moon',
    parentId: 'planet-arch',
    label: 'Schema Check',
    title: 'codex · schema-check',
    software: 'Codex',
    modelName: 'Coder-M',
    modelSource: 'reported',
    modelSizeLabel: '32B active',
    sizeBand: 'medium',
    account: 'team-primary',
    status: 'blocked',
    sinceMs: mins(4),
    currentTask: 'Validating migration against legacy blueprint snapshot',
    lastAction: 'Requested operator confirmation before pruning stale test fixture',
    lastActionAtMs: mins(4),
    blockedKind: 'question',
    blockedRequest:
      'Confirm whether legacy fixture board-v1.json should be kept for version-mismatch tests or regenerated.',
    rateLabel: '0 tok/s out (5m)',
    intensity: 0.12,
    contextUsed: 44_000,
    contextCapacity: 128_000,
    cwd: '~/work/nebula-core',
    branch: 'feat/simian-space',
    workstationId: 'ws-nav-main',
    history: [
      {
        id: 'h-moon-1',
        atMs: mins(7),
        source: 'hc',
        summary: 'Started by Architect (orbital-west/t1)',
        kind: 'assignment',
      },
      {
        id: 'h-moon-2',
        atMs: mins(5),
        source: 'hc',
        summary: 'Found 36-lane snapshot vs 37-lane blueprint mismatch',
        kind: 'message',
      },
      {
        id: 'h-moon-3',
        atMs: mins(4),
        source: 'osc-7501',
        summary: 'Blocked: waiting on operator decision for legacy fixture',
        kind: 'state',
      },
    ],
  });

  const planetDesign = demoBody({
    id: 'planet-design',
    address: 'orbital-west/t2',
    machineId: 'mach-orbital',
    machineName: 'orbital-west',
    systemId: 'sys-nav',
    systemName: 'Navigation Core',
    paneId: 'pane-2',
    label: 'Designer',
    title: 'codex · nebula-ui',
    software: 'Codex',
    modelName: 'Astra-6',
    modelSource: 'reported',
    modelSizeLabel: 'undisclosed',
    sizeBand: 'unknown',
    account: 'studio-design',
    status: 'working',
    sinceMs: mins(9),
    focused: true,
    currentTask: 'Rendering procedural planet sprites and verifying contrast across panels',
    lastAction: 'Exported planet-0..5.webp and sky.jpg',
    lastActionAtMs: mins(1),
    rateLabel: '54 tok/s out (5m)',
    intensity: 0.88,
    contextUsed: 76_000,
    contextCapacity: 200_000,
    cwd: '~/work/nebula-ui',
    branch: 'feat/simian-space',
    workstationId: 'ws-nav-ui',
    history: [
      {
        id: 'h-des-1',
        atMs: mins(12),
        source: 'herdr',
        summary: 'Opened visual review for Navigation Core overlay',
        kind: 'assignment',
      },
      {
        id: 'h-des-2',
        atMs: mins(1),
        source: 'hc',
        summary: 'Delivered procedural sprites to workspace',
        kind: 'message',
      },
    ],
  });

  const planetReview = demoBody({
    id: 'planet-review',
    address: 'orbital-west/t3',
    machineId: 'mach-orbital',
    machineName: 'orbital-west',
    systemId: 'sys-nav',
    systemName: 'Navigation Core',
    paneId: 'pane-3',
    label: 'Reviewer',
    title: 'pi · contrast-audit',
    software: 'Pi',
    modelName: 'Local-14B',
    modelSource: 'reported',
    modelSizeLabel: '14B total',
    sizeBand: 'small',
    account: 'local-ollama',
    status: 'done',
    sinceMs: mins(3),
    unreadCompletion: true,
    currentTask: 'Completed strict TypeScript and accessibility contrast audit',
    lastAction: 'Reported zero errors across 11 UI modules',
    lastActionAtMs: mins(3),
    rateLabel: '92 tok/s out (5m)',
    intensity: 0.92,
    contextUsed: 24_000,
    contextCapacity: 64_000,
    cwd: '~/work/nebula-ui',
    branch: 'feat/simian-space',
    workstationId: 'ws-nav-ui',
    history: [
      {
        id: 'h-rev-1',
        atMs: mins(3),
        source: 'osc-7501',
        summary: 'Finished audit with unread summary',
        kind: 'state',
      },
    ],
  });

  const planetTel = demoBody({
    id: 'planet-tel',
    address: 'orbital-west/t4',
    machineId: 'mach-orbital',
    machineName: 'orbital-west',
    systemId: 'sys-telemetry',
    systemName: 'Telemetry Array',
    paneId: 'pane-4',
    label: 'Ingest Worker',
    labelKind: 'title',
    title: 'claude · nebula-telemetry',
    software: 'Claude Code',
    modelName: 'Frontier-L',
    modelSource: 'reported',
    modelSizeLabel: 'undisclosed',
    sizeBand: 'unknown',
    account: 'team-primary',
    accountInferred: true,
    status: 'idle',
    sinceMs: mins(22),
    currentTask: 'Idle after backfill; context nearly full',
    lastAction: 'Flushed event timeline ring buffer',
    lastActionAtMs: mins(22),
    rateLabel: '0 tok/s out (5m)',
    intensity: 0.08,
    contextUsed: 186_000,
    contextCapacity: 200_000,
    cwd: '~/work/nebula-telemetry',
    branch: 'main',
    workstationId: 'ws-telemetry',
    history: [
      {
        id: 'h-tel-1',
        atMs: mins(22),
        source: 'osc-7501',
        summary: 'Returned to idle at 93% context',
        kind: 'state',
      },
    ],
  });

  const planetForge = demoBody({
    id: 'planet-forge',
    address: 'forge-east/t9',
    machineId: 'mach-forge',
    machineName: 'forge-east',
    systemId: 'sys-build',
    systemName: 'Release Pipeline',
    paneId: 'pane-9',
    label: 'Landing Driver',
    title: 'codex · merge-queue',
    software: 'Codex',
    modelName: 'Coder-M',
    modelSource: 'reported',
    modelSizeLabel: '32B active / 128B total',
    sizeBand: 'medium',
    account: 'ci-runner',
    status: 'working',
    sinceMs: mins(6),
    currentTask: `Running serial merge checks for approved PR #${landingCard.prNumber ?? 410}`,
    lastAction: 'Rebased candidate onto main; waiting for test suite',
    lastActionAtMs: mins(1),
    rateLabel: '64 tok/s out (5m)',
    intensity: 0.78,
    cwd: '~/work/nebula-release',
    branch: 'release/0.2',
    workstationId: 'ws-forge-rel',
    history: [
      {
        id: 'h-f-1',
        atMs: mins(6),
        source: 'herdr',
        summary: `Claimed Checks pending issue #${landingCard.number ?? 0}`,
        kind: 'assignment',
      },
    ],
  });

  // Wire body <-> card assignments bidirectionally from a single source of truth.
  const assignments: readonly [Body, Card][] = [
    [planetArch, epicCard],
    [moonSchema, schemaCheckCard],
    [planetDesign, designerCard],
    [planetReview, reviewerCard],
    [planetForge, landingCard],
  ];
  for (const [body, card] of assignments) {
    body.cardKey = cardIdentityKey(card);
    body.cardNumber = card.number;
    body.cardTitle = card.title;
    body.factoryId = factory.id;
    card.bodyId = body.id;
    card.seatLabel = body.label;
    card.worktreePath = body.cwd;
  }

  const bodies: Body[] = [
    planetArch,
    moonSchema,
    planetDesign,
    planetReview,
    planetTel,
    planetForge,
  ];

  // Derive moonIds on every planet from parentId references.
  for (const body of bodies) {
    if (body.role === 'planet') {
      body.moonIds = bodies
        .filter((candidate) => candidate.parentId === body.id)
        .map((moon) => moon.id);
    }
  }

  const machineSpecs: readonly Omit<
    Machine,
    'systemIds' | 'liveWorkingCount' | 'lastKnownWorkingCount' | 'attentionCount' | 'totalAgents'
  >[] = [
    {
      id: 'mach-orbital',
      machineKey: null,
      displayName: 'orbital-west',
      connection: 'connected',
      lastSeenMs: nowMs,
      gpuUtilization: '61% VRAM · 48% compute',
    },
    {
      id: 'mach-forge',
      machineKey: 'forge-east',
      displayName: 'forge-east',
      connection: 'connected',
      lastSeenMs: nowMs,
      gpuUtilization: '24% VRAM · 19% compute',
    },
    {
      id: 'mach-relay',
      machineKey: 'relay-north',
      displayName: 'relay-north',
      connection: 'unavailable',
      lastSeenMs: mins(42),
      gpuUtilization: null,
    },
  ];
  const connectionByMachineId = new Map(machineSpecs.map((spec) => [spec.id, spec.connection]));

  const systemSpecs: readonly Omit<
    System,
    | 'planetIds'
    | 'moonCount'
    | 'liveWorkingCount'
    | 'lastKnownWorkingCount'
    | 'attentionCount'
    | 'unavailableAttentionCount'
  >[] = [
    {
      id: 'sys-nav',
      machineId: 'mach-orbital',
      machineName: 'orbital-west',
      name: 'Navigation Core',
      named: true,
      unassigned: false,
      folder: '~/work/nebula-ui',
      branch: 'feat/simian-space',
      active: true,
    },
    {
      id: 'sys-telemetry',
      machineId: 'mach-orbital',
      machineName: 'orbital-west',
      name: 'Telemetry Array',
      named: true,
      unassigned: false,
      folder: '~/work/nebula-telemetry',
      branch: 'main',
      active: false,
    },
    {
      id: 'sys-build',
      machineId: 'mach-forge',
      machineName: 'forge-east',
      name: 'Release Pipeline',
      named: true,
      unassigned: false,
      folder: '~/work/nebula-release',
      branch: 'release/0.2',
      active: false,
    },
    {
      id: 'sys-archive',
      machineId: 'mach-relay',
      machineName: 'relay-north',
      name: 'Docs Staging',
      named: true,
      unassigned: false,
      folder: '~/work/nebula-docs',
      branch: 'main',
      active: false,
    },
  ];

  const systems: System[] = systemSpecs.map((spec) => {
    const systemBodies = bodies.filter((body) => body.systemId === spec.id);
    const summary = summarizeBodies(systemBodies);
    let liveWorkingCount = 0;
    let lastKnownWorkingCount = 0;
    let unavailableAttentionCount = 0;
    for (const body of systemBodies) {
      const hostUnavailable = connectionByMachineId.get(body.machineId) === 'unavailable';
      if (body.status === 'working') {
        if (hostUnavailable) lastKnownWorkingCount += 1;
        else liveWorkingCount += 1;
      }
      if (body.status === 'blocked' && hostUnavailable) {
        unavailableAttentionCount += 1;
      }
    }
    return {
      ...spec,
      planetIds: systemBodies.filter((body) => body.role === 'planet').map((body) => body.id),
      moonCount: summary.moons,
      liveWorkingCount,
      lastKnownWorkingCount,
      attentionCount: summary.attention,
      unavailableAttentionCount,
    };
  });

  const systemMachineIdBySystemId = new Map(systems.map((sys) => [sys.id, sys.machineId]));
  const demoBodyById = new Map(bodies.map((body) => [body.id, body]));
  for (const body of bodies) {
    let rootPlanet = body;
    while (rootPlanet.role === 'moon' && rootPlanet.parentId !== null) {
      const parent = demoBodyById.get(rootPlanet.parentId);
      if (parent === undefined || parent === rootPlanet) break;
      rootPlanet = parent;
    }
    body.rootPlanetId = rootPlanet.id;
    body.placedMachineId = resolvePlacedMachineId(
      body.systemId,
      rootPlanet.machineId,
      systemMachineIdBySystemId,
    );
  }

  const machines: Machine[] = machineSpecs.map((spec) => {
    const machineBodies = bodies.filter((body) => body.machineId === spec.id);
    const summary = summarizeBodies(machineBodies);
    const unavailable = spec.connection === 'unavailable';
    return {
      ...spec,
      systemIds: systems.filter((sys) => sys.machineId === spec.id).map((sys) => sys.id),
      liveWorkingCount: unavailable ? 0 : summary.working,
      lastKnownWorkingCount: unavailable ? summary.working : 0,
      attentionCount: summary.attention,
      totalAgents: summary.total,
    };
  });

  const exchanges: ExchangeItem[] = [
    {
      id: 'ex-1',
      atMs: mins(2),
      fromId: 'planet-arch',
      fromLabel: 'Architect',
      toId: 'planet-design',
      toLabel: 'Designer',
      systemId: 'sys-nav',
      summary: 'Published strict station & reconciliation types',
      body: 'Types for Station, discrepancy flags, and body metrics are frozen for pass 1.',
    },
    {
      id: 'ex-2',
      atMs: mins(4),
      fromId: 'moon-schema',
      fromLabel: 'Schema Check (moon)',
      toId: 'planet-arch',
      toLabel: 'Architect',
      systemId: 'sys-nav',
      summary: 'Blocked on legacy fixture decision',
      body: 'board-v1.json has 36 lanes (missing Panel review). Keep for mismatch tests or regenerate?',
    },
    {
      id: 'ex-3',
      atMs: mins(6),
      fromId: 'planet-design',
      fromLabel: 'Designer',
      toId: 'planet-review',
      toLabel: 'Reviewer',
      systemId: 'sys-nav',
      summary: 'Requested contrast & reduced-motion audit',
      body: 'Verify hot small model, full idle model, and blocked moon stay distinct without motion.',
    },
  ];

  const workstationSpecs: readonly Omit<WorkstationItem, 'bodyIds'>[] = [
    {
      id: 'ws-nav-main',
      machineName: 'orbital-west',
      repository: 'example/nebula-core',
      path: '~/work/nebula-core',
      branch: 'feat/simian-space',
      revision: 'a84c21f',
      changedFiles: 6,
      hasConflicts: false,
      activeProcesses: ['bun test --watch'],
    },
    {
      id: 'ws-nav-ui',
      machineName: 'orbital-west',
      repository: 'example/nebula-ui',
      path: '~/work/nebula-ui',
      branch: 'feat/simian-space',
      revision: 'f31b90e',
      changedFiles: 11,
      hasConflicts: false,
      activeProcesses: ['tsc --noEmit'],
    },
    {
      id: 'ws-telemetry',
      machineName: 'orbital-west',
      repository: 'example/nebula-telemetry',
      path: '~/work/nebula-telemetry',
      branch: 'main',
      revision: '4c20e8a',
      changedFiles: 0,
      hasConflicts: false,
      activeProcesses: [],
    },
    {
      id: 'ws-forge-rel',
      machineName: 'forge-east',
      repository: 'example/nebula-core',
      path: '~/work/nebula-release',
      branch: 'release/0.2',
      revision: '91de04b',
      changedFiles: 0,
      hasConflicts: false,
      activeProcesses: ['cargo test --workspace'],
    },
  ];

  const workstations: WorkstationItem[] = workstationSpecs.map((spec) => ({
    ...spec,
    bodyIds: bodies.filter((body) => body.workstationId === spec.id).map((body) => body.id),
  }));

  const attentionQueue: AttentionItem[] = [
    {
      id: 'att-moon-schema',
      bodyId: 'moon-schema',
      address: 'orbital-west/t1m1',
      name: 'Schema Check',
      role: 'moon',
      parentName: 'Architect',
      machineId: 'mach-orbital',
      machineName: 'orbital-west',
      placedMachineId: moonSchema.placedMachineId,
      systemId: 'sys-nav',
      systemName: 'Navigation Core',
      waitingSinceMs: mins(4),
      blockedKind: 'question',
      requestSummary: 'Confirm whether to preserve legacy 36-lane fixture for mismatch tests.',
      lastExchange: 'Schema Check -> Architect (4m ago): board-v1.json lacks Panel review lane.',
    },
  ];

  const events: TimelineEvent[] = [
    {
      id: 'ev-1',
      atMs: mins(1),
      kind: 'exchange',
      title: 'Procedural sprites delivered',
      detail: 'Designer exported sky.jpg, galaxy.webp, system.png, and planet-0..5.webp.',
      bodyId: planetDesign.id,
      cardNumber: designerCard.number,
      systemId: 'sys-nav',
    },
    {
      id: 'ev-2',
      atMs: mins(3),
      kind: 'completion',
      title: 'Reviewer finished contrast audit',
      detail: 'Unread completion: all three test agents distinguishable with motion off.',
      bodyId: planetReview.id,
      cardNumber: reviewerCard.number,
      systemId: 'sys-nav',
    },
    {
      id: 'ev-3',
      atMs: mins(4),
      kind: 'attention',
      title: 'Schema Check (moon) requested input',
      detail: 'Subordinate of Architect waiting on legacy board fixture confirmation.',
      bodyId: moonSchema.id,
      cardNumber: schemaCheckCard.number,
      systemId: 'sys-nav',
    },
    {
      id: 'ev-4',
      atMs: mins(11),
      kind: 'transition',
      title: `Issue #${landingCard.number ?? 0} moved Approved -> Checks pending`,
      detail: 'Landing Driver claimed serial merge queue slot on forge-east.',
      bodyId: planetForge.id,
      cardNumber: landingCard.number,
      systemId: 'sys-build',
    },
    {
      id: 'ev-5',
      atMs: mins(16),
      kind: 'gap',
      title: 'Capture gap (2m)',
      detail: 'Telemetry collector paused during host sleep; intermediate moves unobserved.',
      bodyId: null,
      cardNumber: null,
      systemId: null,
    },
  ];

  return {
    mode: 'demo',
    capturedAtMs: nowMs,
    machines,
    systems,
    bodies,
    exchanges,
    workstations,
    attentionQueue,
    factories: [factory],
    events,
  };
}

/**
 * Walkthrough B: exact 100-card synthetic factory from `docs/simian-space.md`.
 * - Inbox: 8 (4 children of epic #101)
 * - Ready: 6 (5 children of epic #101)
 * - To carve: 1
 * - Epic with children in flight: 4 (includes epic #101)
 * - Approved: 2
 * - Checks pending: 1
 * - Blocked by sibling: 5
 * - Paused by epic: 2
 * - Carve DLQ: 1
 * - Landing DLQ: 1
 * - Needs decision: 3
 * - Needs human: 2
 * - Parked: 7 (1 child of epic #101; 2 closed discrepancy cards)
 * - No status or phase (Unclassified): 2
 * - Merged: 40 (closed)
 * - Closed without code: 15 (closed)
 * Total = 100 cards, 57 closed (55 in Done + 2 discrepancy cards in Parked).
 */
function buildSynthetic100Factory(nowMs: number): SyntheticFactoryResult {
  const mins = (m: number) => nowMs - m * 60_000;
  const cards: Card[] = [];
  let nextNum = 101;

  const kinds: readonly IssueKind[] = ['feature', 'fix', 'test', 'refactor', 'docs', 'unknown'];
  const kindSources: readonly KindSource[] = [
    'issue-type',
    'label',
    'title-prefix',
    'label',
    'title-prefix',
    null,
  ];

  const demoRepo = 'example/nebula-factory';
  const epicNumber = nextNum;
  nextNum += 1;
  const epicChildKeys: string[] = [];

  const pushCard = (spec: {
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
  }): Card => {
    const num = spec.explicitNumber ?? nextNum++;
    const key = cardRefKey(demoRepo, num);
    if (spec.parentNumber === epicNumber && key !== null) {
      epicChildKeys.push(key);
    }
    const prNumber = spec.prNumber ?? null;
    const parentNumber = spec.parentNumber ?? null;
    const card: Card = {
      id: `iss-${num}`,
      itemType: 'issue',
      repository: demoRepo,
      number: num,
      title: spec.title,
      kind: spec.kind,
      kindSource: spec.kindSource,
      stationId: spec.stationId,
      trackerState: spec.trackerState ?? 'open',
      discrepancy: spec.discrepancy ?? null,
      flag: spec.flag ?? (spec.discrepancy ? 'discrepancy' : null),
      isParent: spec.isParent ?? false,
      parentRepository: parentNumber !== null ? demoRepo : null,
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
      prUrl:
        prNumber !== null ? `https://github.com/example/nebula-factory/pull/${prNumber}` : null,
      url: `https://github.com/example/nebula-factory/issues/${num}`,
      latestEvidence: spec.evidence ?? null,
    };
    cards.push(card);
    return card;
  };

  // Epic #101 in C5 (Epic with children in flight)
  const epicCard = pushCard({
    explicitNumber: epicNumber,
    stationId: 'C5',
    title: 'Epic: Reconcile factory statechart lanes and family views',
    kind: 'feature',
    kindSource: 'issue-type',
    isParent: true,
    waitReason: '10 child issues active across Inbox, Ready, and Parked',
    placedMins: 46,
    evidence: 'Carved into 10 tracked work orders; 5 ready for coding dispatch.',
  });

  // 3 more epics in C5 (total 4; no child cards on this synthetic 100-card board, so isParent=false)
  for (let i = 0; i < 3; i += 1) {
    pushCard({
      stationId: 'C5',
      title: `Epic: Parallel telemetry collector phase ${i + 2}`,
      kind: 'feature',
      kindSource: 'title-prefix',
      isParent: false,
      waitReason: 'Waiting on child rollups',
      placedMins: 90 + i * 25,
    });
  }

  // Inbox (8 total: 4 children of epic #101 + 4 unrelated)
  const inboxEpicTitles = [
    'feat: surface unavailable stations distinctly from empty lanes',
    'test: verify family filter counts parent separately from children',
    'docs: document burndown blueprint version comparison rules',
    'refactor: isolate board discrepancy reporting from alerts',
  ];
  for (let i = 0; i < 4; i += 1) {
    pushCard({
      stationId: 'A1',
      title: inboxEpicTitles[i] ?? 'Child intake item',
      kind: kinds[i % 4] ?? 'feature',
      kindSource: kindSources[i % 4] ?? 'title-prefix',
      parentNumber: epicNumber,
      waitReason: 'Awaiting appraisal',
      placedMins: 18 + i * 7,
    });
  }
  for (let i = 0; i < 4; i += 1) {
    pushCard({
      stationId: 'A1',
      title: `Intake work order #${i + 1}: evaluate remote machine reconnection`,
      kind: kinds[(i + 1) % kinds.length] ?? 'unknown',
      kindSource: kindSources[(i + 1) % kindSources.length] ?? null,
      waitReason: 'Unappraised',
      placedMins: 35 + i * 9,
    });
  }

  // Ready (6 total: 5 children of epic #101 + 1 unrelated)
  const schemaCheckCard = pushCard({
    stationId: 'B1',
    title: 'fix: preserve unavailable blueprint lanes on 36-status boards',
    kind: 'fix',
    kindSource: 'title-prefix',
    parentNumber: epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 12,
    evidence: 'Reproduced mismatch between 36-lane board and 37-lane blueprint.',
  });
  const designerCard = pushCard({
    stationId: 'B1',
    title: 'feat: render stellar canvas and rail shell for overlay',
    kind: 'feature',
    kindSource: 'title-prefix',
    parentNumber: epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 18,
    evidence: 'Appraised and ready for dispatch.',
  });
  const reviewerCard = pushCard({
    stationId: 'B1',
    title: 'test: verify reduced-motion visual indicators across cards',
    kind: 'test',
    kindSource: 'title-prefix',
    parentNumber: epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 24,
    evidence: 'Appraised and ready for dispatch.',
  });
  pushCard({
    stationId: 'B1',
    title: 'feat: add searchable lane drawer with filtered totals',
    kind: 'feature',
    kindSource: 'title-prefix',
    parentNumber: epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 30,
    evidence: 'Appraised and ready for dispatch.',
  });
  pushCard({
    stationId: 'B1',
    title: 'refactor: keep closed parked issues in recorded lane',
    kind: 'refactor',
    kindSource: 'title-prefix',
    parentNumber: epicNumber,
    waitReason: 'Eligible for coding seat (WIP limit shared)',
    placedMins: 36,
    evidence: 'Appraised and ready for dispatch.',
  });
  pushCard({
    stationId: 'B1',
    title: 'fix: trim trailing whitespace in terminal copy helper',
    kind: 'fix',
    kindSource: 'label',
    waitReason: 'Unrelated ready item',
    placedMins: 28,
  });

  // To carve (1; not carved yet so isParent=false)
  pushCard({
    stationId: 'C1',
    title: 'feat: multi-machine event replay compaction',
    kind: 'feature',
    kindSource: 'label',
    isParent: false,
    waitReason: 'Queued for carving',
    placedMins: 52,
  });

  // Approved (2)
  pushCard({
    stationId: 'F1',
    title: 'feat: serial merge queue check runner',
    kind: 'feature',
    kindSource: 'title-prefix',
    prNumber: 412,
    waitReason: 'Queued for serial merge',
    placedMins: 14,
  });
  pushCard({
    stationId: 'F1',
    title: 'fix: keep pane focus after dismissing peek overlay',
    kind: 'fix',
    kindSource: 'title-prefix',
    prNumber: 415,
    waitReason: 'Waiting behind #412 in merge queue',
    placedMins: 9,
  });

  // Checks pending (1)
  const landingCard = pushCard({
    stationId: 'F3',
    title: 'feat: hardware-accelerated canvas background layer',
    kind: 'feature',
    kindSource: 'title-prefix',
    prNumber: 410,
    waitReason: 'CI checks running on forge-east',
    placedMins: 6,
    evidence: '18 of 20 checks green; integration suite active.',
  });

  // Blocked by sibling (5)
  for (let i = 0; i < 5; i += 1) {
    pushCard({
      stationId: 'W1',
      title: `feat: downstream consumer step ${i + 1}`,
      kind: i % 2 === 0 ? 'feature' : 'test',
      kindSource: 'label',
      waitReason: 'Waiting on sibling PR merge',
      placedMins: 40 + i * 11,
    });
  }

  // Paused by epic (2)
  for (let i = 0; i < 2; i += 1) {
    pushCard({
      stationId: 'W2',
      title: `refactor: follow-up cleanup batch ${i + 1}`,
      kind: 'refactor',
      kindSource: 'title-prefix',
      waitReason: 'Paused while parent epic revisits cut',
      placedMins: 65 + i * 15,
    });
  }

  // Carve DLQ (1)
  pushCard({
    stationId: 'Q1',
    title: 'feat: ambiguous scope split on legacy sync',
    kind: 'unknown',
    kindSource: null,
    flag: 'dead-letter',
    waitReason: 'Carve retries exhausted (3/3)',
    placedMins: 112,
  });

  // Landing DLQ (1)
  pushCard({
    stationId: 'Q2',
    title: 'fix: flaky race during concurrent checkout cleanup',
    kind: 'fix',
    kindSource: 'label',
    flag: 'dead-letter',
    prNumber: 398,
    waitReason: 'Catch-up retries exhausted after base conflict',
    placedMins: 84,
  });

  // Needs decision (3)
  for (let i = 0; i < 3; i += 1) {
    pushCard({
      stationId: 'H1',
      title: `Decision: retention policy for event bodies #${i + 1}`,
      kind: 'docs',
      kindSource: 'label',
      flag: 'decision',
      waitReason: 'Operator policy choice required',
      placedMins: 55 + i * 20,
    });
  }

  // Needs human (2)
  for (let i = 0; i < 2; i += 1) {
    pushCard({
      stationId: 'H2',
      title: `Manual check: external webhook credentials #${i + 1}`,
      kind: 'fix',
      kindSource: 'label',
      flag: 'decision',
      waitReason: 'Requires manual credential rotation',
      placedMins: 70 + i * 18,
    });
  }

  // Parked (7 total: 1 child of epic #101 + 2 closed discrepancy cards + 4 open parked)
  pushCard({
    stationId: 'P1',
    title: 'feat: optional animated shuttle trails for high-DPI displays',
    kind: 'feature',
    kindSource: 'title-prefix',
    parentNumber: epicNumber,
    waitReason: 'Deferred until static mode verified',
    placedMins: 240,
  });
  for (let i = 0; i < 2; i += 1) {
    pushCard({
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
    pushCard({
      stationId: 'P1',
      title: `Parked proposal #${i + 1}: secondary theme presets`,
      kind: i % 2 === 0 ? 'docs' : 'feature',
      kindSource: 'label',
      waitReason: 'Deliberate hold',
      placedMins: 320 + i * 30,
    });
  }

  // Unclassified (2 cards with no status or phase)
  const unclassifiedCardIds: string[] = [];
  for (let i = 0; i < 2; i += 1) {
    const unc = pushCard({
      stationId: null,
      title: `Unplaced card #${i + 1}: missing board Status field`,
      kind: 'unknown',
      kindSource: null,
      waitReason: 'No status or phase recorded on board',
      placedMins: 150 + i * 25,
    });
    unclassifiedCardIds.push(unc.id);
  }

  // Merged (40 closed)
  for (let i = 0; i < 40; i += 1) {
    pushCard({
      stationId: 'T1',
      title: `Delivered change #${i + 1}`,
      kind: kinds[i % 5] ?? 'feature',
      kindSource: kindSources[i % 5] ?? 'title-prefix',
      trackerState: 'closed',
    });
  }

  // Closed without code (15 closed)
  for (let i = 0; i < 15; i += 1) {
    pushCard({
      stationId: 'T2',
      title: `Closed without code #${i + 1}`,
      kind: 'docs',
      kindSource: 'label',
      trackerState: 'closed',
    });
  }

  epicCard.childKeys = epicChildKeys;
  epicCard.childrenReported = epicChildKeys.length;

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

  const stations: Station[] = [
    // Carving & Dependencies (left column)
    {
      id: 'C1',
      code: 'C1',
      label: 'To carve',
      phaseId: 'phase-carving',
      column: 'carving',
      presence: 'board-and-blueprint',
      role: 'work',
      cardIds: byStation('C1'),
      oldestPlacedAtMs: oldestPlacedAt('C1'),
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
      cardIds: byStation('C5'),
      oldestPlacedAtMs: oldestPlacedAt('C5'),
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
      cardIds: byStation('W1'),
      oldestPlacedAtMs: oldestPlacedAt('W1'),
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
      cardIds: byStation('W2'),
      oldestPlacedAtMs: oldestPlacedAt('W2'),
      exits: [{ toStationId: 'B1', label: 'Resume', condition: 'Parent epic resumed' }],
      metrics: { arrivals: 2, departures: 0, retries: 0, waitingShare: '100% wait' },
    },

    // Main Delivery Path (center column, top-to-bottom)
    {
      id: 'A1',
      code: 'A1',
      label: 'Inbox',
      phaseId: 'phase-intake',
      column: 'delivery',
      presence: 'board-and-blueprint',
      role: 'work',
      cardIds: byStation('A1'),
      oldestPlacedAtMs: oldestPlacedAt('A1'),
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
      cardIds: byStation('B1'),
      oldestPlacedAtMs: oldestPlacedAt('B1'),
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
      cardIds: byStation('D1'),
      oldestPlacedAtMs: oldestPlacedAt('D1'),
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
      cardIds: byStation('E1'),
      oldestPlacedAtMs: oldestPlacedAt('E1'),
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
      cardIds: [],
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    },
    {
      id: 'F1',
      code: 'F1',
      label: 'Approved',
      phaseId: 'phase-landing',
      column: 'delivery',
      presence: 'board-and-blueprint',
      role: 'work',
      cardIds: byStation('F1'),
      oldestPlacedAtMs: oldestPlacedAt('F1'),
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
      cardIds: byStation('F3'),
      oldestPlacedAtMs: oldestPlacedAt('F3'),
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
      cardIds: byStation('T1'),
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: 40, departures: 0, retries: 0, waitingShare: null },
    },
    {
      id: 'T2',
      code: 'T2',
      label: 'Closed without code',
      phaseId: 'phase-done',
      column: 'delivery',
      presence: 'board-and-blueprint',
      role: 'done',
      cardIds: byStation('T2'),
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: 15, departures: 0, retries: 0, waitingShare: null },
    },

    // Human Decisions & Recovery (right column)
    {
      id: 'H1',
      code: 'H1',
      label: 'Needs decision',
      phaseId: 'phase-human',
      column: 'decisions',
      presence: 'board-and-blueprint',
      role: 'decision',
      cardIds: byStation('H1'),
      oldestPlacedAtMs: oldestPlacedAt('H1'),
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
      cardIds: byStation('H2'),
      oldestPlacedAtMs: oldestPlacedAt('H2'),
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
      cardIds: byStation('Q1'),
      oldestPlacedAtMs: oldestPlacedAt('Q1'),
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
      cardIds: byStation('Q2'),
      oldestPlacedAtMs: oldestPlacedAt('Q2'),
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
      cardIds: byStation('P1'),
      oldestPlacedAtMs: oldestPlacedAt('P1'),
      exits: [{ toStationId: 'A1', label: 'Unpark', condition: 'Reprioritized' }],
      metrics: { arrivals: 7, departures: 0, retries: 0, waitingShare: '100% wait' },
    },
  ];

  const phases: Phase[] = [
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

  const decisionStationIds = new Set(
    stations.filter((station) => station.role === 'decision').map((station) => station.id),
  );
  const decisionCount = cards.filter(
    (card) => card.stationId !== null && decisionStationIds.has(card.stationId),
  ).length;
  const discrepancyCount = cards.filter((card) => card.discrepancy !== null).length;

  return {
    factory: {
      id: 'fac-nebula',
      name: 'Nebula Core Burndown',
      repository: 'example/nebula-factory',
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
      cards,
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

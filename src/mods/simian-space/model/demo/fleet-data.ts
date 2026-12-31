import type {
  AttentionItem,
  Body,
  Card,
  ExchangeItem,
  Machine,
  System,
  TimelineEvent,
  WorkstationItem,
} from '../types.ts';

type DemoBodyInput = Partial<Body> &
  Pick<
    Body,
    'id' | 'address' | 'machineId' | 'machineName' | 'systemId' | 'systemName' | 'label' | 'status'
  >;

export type DemoMachineSpec = Omit<
  Machine,
  'systemIds' | 'liveWorkingCount' | 'lastKnownWorkingCount' | 'attentionCount' | 'totalAgents'
>;

type DemoSystemSpec = Omit<
  System,
  | 'planetIds'
  | 'moonCount'
  | 'liveWorkingCount'
  | 'lastKnownWorkingCount'
  | 'attentionCount'
  | 'unavailableAttentionCount'
>;

interface DemoBodiesBundle {
  planetArch: Body;
  moonSchema: Body;
  planetDesign: Body;
  planetReview: Body;
  planetTel: Body;
  planetForge: Body;
  bodies: Body[];
}

export const DEMO_SYSTEM_SPECS: readonly DemoSystemSpec[] = [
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

const DEMO_WORKSTATION_SPECS: readonly Omit<WorkstationItem, 'bodyIds'>[] = [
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

export function buildDemoMachineSpecs(nowMs: number): DemoMachineSpec[] {
  const mins = (m: number) => nowMs - m * 60_000;
  return [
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
}

export function buildDemoBodies(nowMs: number, landingCard: Card): DemoBodiesBundle {
  const mins = (m: number) => nowMs - m * 60_000;
  const planetArch = buildArchitectBody(mins);
  const moonSchema = buildSchemaMoonBody(mins);
  const planetDesign = buildDesignerBody(mins);
  const helpers = (
    [
      ['Spectrum', 180000, 'Claude Code', 'Sonnet'],
      ['Palette', 5000, 'Gemini CLI', 'Gemini'],
      ['Layout', 0, 'Codex', 'GPT'],
    ] as const
  ).map(
    ([label, rate, software, modelName], i): Body => ({
      ...moonSchema,
      id: `moon-design-${i}`,
      address: `orbital-west/t2m${i}`,
      parentId: planetDesign.id,
      rootPlanetId: planetDesign.id,
      label,
      software,
      modelName,
      modelSizeLabel: null,
      title: label,
      createdMs: mins(8 - i),
      sinceMs: mins(7 - i),
      status: rate ? 'working' : 'idle',
      blockedKind: null,
      blockedRequest: null,
      currentTask: rate ? 'Review interface colours' : null,
      lastAction: null,
      history: [],
      rates: { readPerMin: rate, readCachedPerMin: 0, writtenPerMin: 0, rateCovered: true },
    }),
  );
  const planetReview = buildReviewerBody(mins);
  const planetTel = buildTelemetryBody(mins);
  const planetForge = buildForgeBody(mins, landingCard);
  return {
    planetArch,
    moonSchema,
    planetDesign,
    planetReview,
    planetTel,
    planetForge,
    bodies: [
      planetArch,
      moonSchema,
      planetDesign,
      planetReview,
      planetTel,
      planetForge,
      ...helpers,
    ],
  };
}

export function buildDemoWorkstations(bodies: readonly Body[]): WorkstationItem[] {
  return DEMO_WORKSTATION_SPECS.map((spec) => ({
    ...spec,
    activeProcesses: [...spec.activeProcesses],
    bodyIds: bodies.filter((body) => body.workstationId === spec.id).map((body) => body.id),
  }));
}

export function buildDemoExchanges(nowMs: number): ExchangeItem[] {
  const mins = (m: number) => nowMs - m * 60_000;
  return [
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
}

export function buildDemoAttentionQueue(nowMs: number, moonSchema: Body): AttentionItem[] {
  const mins = (m: number) => nowMs - m * 60_000;
  return [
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
}

export function buildDemoEvents(
  nowMs: number,
  refs: {
    planetDesign: Body;
    planetReview: Body;
    moonSchema: Body;
    planetForge: Body;
    designerCard: Card;
    reviewerCard: Card;
    schemaCheckCard: Card;
    landingCard: Card;
  },
): TimelineEvent[] {
  const mins = (m: number) => nowMs - m * 60_000;
  return [
    {
      id: 'ev-1',
      atMs: mins(1),
      kind: 'exchange',
      title: 'Procedural sprites delivered',
      detail: 'Designer exported sky.jpg, galaxy.webp, system.png, and planet-0..5.webp.',
      bodyId: refs.planetDesign.id,
      cardNumber: refs.designerCard.number,
      systemId: 'sys-nav',
    },
    {
      id: 'ev-2',
      atMs: mins(3),
      kind: 'completion',
      title: 'Reviewer finished contrast audit',
      detail: 'Unread completion: all three test agents distinguishable with motion off.',
      bodyId: refs.planetReview.id,
      cardNumber: refs.reviewerCard.number,
      systemId: 'sys-nav',
    },
    {
      id: 'ev-3',
      atMs: mins(4),
      kind: 'attention',
      title: 'Schema Check (moon) requested input',
      detail: 'Subordinate of Architect waiting on legacy board fixture confirmation.',
      bodyId: refs.moonSchema.id,
      cardNumber: refs.schemaCheckCard.number,
      systemId: 'sys-nav',
    },
    {
      id: 'ev-4',
      atMs: mins(11),
      kind: 'transition',
      title: `Issue #${refs.landingCard.number ?? 0} moved Approved -> Checks pending`,
      detail: 'Landing Driver claimed serial merge queue slot on forge-east.',
      bodyId: refs.planetForge.id,
      cardNumber: refs.landingCard.number,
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

function buildArchitectBody(mins: (m: number) => number): Body {
  return demoBody({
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
    rates: { readPerMin: 35000, readCachedPerMin: 30000, writtenPerMin: 2280, rateCovered: true },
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
}

function buildSchemaMoonBody(mins: (m: number) => number): Body {
  return demoBody({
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
    rates: { readPerMin: 0, readCachedPerMin: 0, writtenPerMin: 0, rateCovered: true },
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
}

function buildDesignerBody(mins: (m: number) => number): Body {
  return demoBody({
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
    rates: { readPerMin: 98000, readCachedPerMin: 83000, writtenPerMin: 3240, rateCovered: true },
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
}

function buildReviewerBody(mins: (m: number) => number): Body {
  return demoBody({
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
    rates: { readPerMin: 34000, readCachedPerMin: 31000, writtenPerMin: 5520, rateCovered: true },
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
}

function buildTelemetryBody(mins: (m: number) => number): Body {
  return demoBody({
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
    rates: { readPerMin: 0, readCachedPerMin: 0, writtenPerMin: 0, rateCovered: true },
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
}

function buildForgeBody(mins: (m: number) => number, landingCard: Card): Body {
  return demoBody({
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
    rates: { readPerMin: 290000, readCachedPerMin: 272000, writtenPerMin: 3840, rateCovered: true },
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
}

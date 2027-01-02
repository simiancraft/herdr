/**
 * Pure mode presentation tables (Live vs Demo shell, scan, and Events tables) for Simian Space.
 * Imports only from `model/` (zero `herdr` or `gpui-kit` deps).
 */

import { EVENT_KIND_PRESENTATION, type SemanticTone, STATUS_PRESENTATION } from './presentation.ts';
import type {
  AgentStatus,
  EventFilter,
  ScanMode,
  SimianSpaceSnapshot,
  TimelineEvent,
  UniverseScale,
} from './types.ts';

type SnapshotMode = SimianSpaceSnapshot['mode'];

interface EventFilterOption {
  readonly id: EventFilter;
  readonly label: string;
}

export interface EventsModePresentation {
  readonly entryDisplay: 'status' | 'event-type';
  readonly heading: string;
  readonly countUnit: string;
  readonly timePrefix: string;
  readonly inspectorKindLabel: 'State' | 'Type';
  readonly inspectorTimeLabel: string;
  readonly inspectorSubtitleKind: string;
  readonly filters: readonly EventFilterOption[];
  readonly uncollectedNote: string;
  readonly emptyListText: string;
  readonly footerEmptyText: string;
}

export type EventBadgeTone = AgentStatus | TimelineEvent['kind'];

interface EventBadgePresentation {
  /** `null`: the kind of event has no icon, or the state is not known. */
  readonly icon: string | null;
  readonly ink: SemanticTone;
  readonly label: string;
  readonly tone: EventBadgeTone;
}

export interface ShellModePresentation {
  readonly entryDisplay: EventsModePresentation['entryDisplay'];
  readonly modeBadgeLabel: 'LIVE' | 'DEMO';
  readonly modeToggleActive: boolean;
  readonly returnFromEventLabel: 'Back to live' | 'Back to demo';
  readonly allowedScanIds: ReadonlySet<ScanMode>;
  readonly cycleScansOnNarrow: boolean;
  readonly preferDirectoriesWhenEmpty: boolean;
  readonly footerEmptyText: string;
  readonly footerTimePrefix: string;
}

const LIVE_SCAN_IDS: ReadonlySet<ScanMode> = new Set<ScanMode>([
  'activity',
  'attention',
  'consumption',
  'context',
]);
const DEMO_SCAN_IDS: ReadonlySet<ScanMode> = new Set<ScanMode>([
  'activity',
  'attention',
  'communication',
  'consumption',
  'context',
  'ownership',
]);
/** Where the Universe stands: on its map, or on the cards of one level. */
export type ScanPlace = 'map' | UniverseScale;
/** The scans that change the drawing at each place. One that changes nothing is not shown there. */
const ANSWERING_SCANS: Readonly<Record<ScanPlace, readonly ScanMode[]>> = {
  map: ['activity', 'attention', 'consumption', 'context'],
  all: ['activity', 'attention'],
  galaxy: ['activity', 'attention'],
  system: ['activity', 'attention', 'communication', 'consumption', 'context', 'ownership'],
  planet: [],
};

const AGENT_STATUS_LABELS: Record<AgentStatus, string> = {
  working: 'Working',
  idle: 'Idle',
  done: 'Finished',
  blocked: 'Needs you',
  error: 'Failed',
  unknown: 'Unknown',
};

const EVENT_KIND_LABELS: Record<TimelineEvent['kind'], string> = {
  attention: 'NEEDS YOU',
  completion: 'COMPLETION',
  exchange: 'EXCHANGE',
  transition: 'TRANSITION',
  gap: 'GAP',
};

export function agentStatusLabel(status: AgentStatus | null): string {
  return status !== null ? AGENT_STATUS_LABELS[status] : 'Unknown';
}

export function eventBadgePresentation(
  ev: Pick<TimelineEvent, 'kind'>,
  bodyStatus: AgentStatus | null,
  presentation: Pick<EventsModePresentation, 'entryDisplay'>,
): EventBadgePresentation {
  if (presentation.entryDisplay === 'status') {
    const { icon, tone: ink } = STATUS_PRESENTATION[bodyStatus ?? 'unknown'];
    return {
      icon,
      ink,
      label: agentStatusLabel(bodyStatus),
      tone: bodyStatus ?? 'unknown',
    };
  }
  const { icon, tone: ink } = EVENT_KIND_PRESENTATION[ev.kind];
  return {
    icon,
    ink,
    label: EVENT_KIND_LABELS[ev.kind],
    tone: ev.kind,
  };
}

export function matchesEventFilter(
  ev: Pick<TimelineEvent, 'kind'>,
  bodyStatus: AgentStatus | null,
  filter: EventFilter,
  presentation: EventsModePresentation,
): boolean {
  if (filter === 'all' || !presentation.filters.some((f) => f.id === filter)) {
    return true;
  }
  if (presentation.entryDisplay === 'status') {
    return bodyStatus === filter;
  }
  return ev.kind === filter;
}

export function formatEventsCountLabel(
  shown: number,
  total: number,
  isFiltered: boolean,
  presentation: EventsModePresentation,
): string {
  return isFiltered ? `${shown} of ${total} shown` : `${total} ${presentation.countUnit}`;
}

const LIVE_EVENTS_PRESENTATION: EventsModePresentation = {
  entryDisplay: 'status',
  heading: 'Latest reported states',
  countUnit: 'reported',
  timePrefix: 'State since',
  inspectorKindLabel: 'State',
  inspectorTimeLabel: 'State since',
  inspectorSubtitleKind: 'Reported state',
  filters: [
    { id: 'all', label: 'All' },
    { id: 'blocked', label: 'Needs you' },
    { id: 'working', label: 'Working' },
    { id: 'done', label: 'Finished' },
    { id: 'idle', label: 'Idle' },
    { id: 'error', label: 'Failed' },
  ],
  uncollectedNote:
    'One latest reported state per live agent. Exchanges and Gaps are not collected in live mode.',
  emptyListText: 'No reported states matching this filter.',
  footerEmptyText: 'Live observation · no reported states yet',
};

const DEMO_EVENTS_PRESENTATION: EventsModePresentation = {
  entryDisplay: 'event-type',
  heading: 'Demo timeline',
  countUnit: 'demo events',
  timePrefix: 'Event time',
  inspectorKindLabel: 'Type',
  inspectorTimeLabel: 'Event time',
  inspectorSubtitleKind: 'Demo event',
  filters: [
    { id: 'all', label: 'All' },
    { id: 'attention', label: 'Needs you' },
    { id: 'completion', label: 'Completions' },
    { id: 'exchange', label: 'Exchanges (demo)' },
    { id: 'transition', label: 'Transitions' },
    { id: 'gap', label: 'Gaps (demo)' },
  ],
  uncollectedNote: 'Synthetic demo timeline includes sample Exchanges and Gaps.',
  emptyListText: 'No demo events matching this filter.',
  footerEmptyText: 'Demo timeline · no events',
};

const LIVE_EVENTS_PRESENTATION_WITH_UNKNOWN: EventsModePresentation = {
  ...LIVE_EVENTS_PRESENTATION,
  filters: [...LIVE_EVENTS_PRESENTATION.filters, { id: 'unknown', label: 'Unknown' }],
};

export function eventsModePresentation(
  mode: SnapshotMode,
  opts?: { hasUnknownStatus?: boolean },
): EventsModePresentation {
  if (mode === 'demo') return DEMO_EVENTS_PRESENTATION;
  return opts?.hasUnknownStatus === true
    ? LIVE_EVENTS_PRESENTATION_WITH_UNKNOWN
    : LIVE_EVENTS_PRESENTATION;
}

const LIVE_SHELL_PRESENTATION: ShellModePresentation = {
  entryDisplay: 'status',
  modeBadgeLabel: 'LIVE',
  modeToggleActive: false,
  returnFromEventLabel: 'Back to live',
  allowedScanIds: LIVE_SCAN_IDS,
  cycleScansOnNarrow: true,
  preferDirectoriesWhenEmpty: true,
  footerEmptyText: LIVE_EVENTS_PRESENTATION.footerEmptyText,
  footerTimePrefix: LIVE_EVENTS_PRESENTATION.timePrefix,
};

const DEMO_SHELL_PRESENTATION: ShellModePresentation = {
  entryDisplay: 'event-type',
  modeBadgeLabel: 'DEMO',
  modeToggleActive: true,
  returnFromEventLabel: 'Back to demo',
  allowedScanIds: DEMO_SCAN_IDS,
  cycleScansOnNarrow: true,
  preferDirectoriesWhenEmpty: false,
  footerEmptyText: DEMO_EVENTS_PRESENTATION.footerEmptyText,
  footerTimePrefix: DEMO_EVENTS_PRESENTATION.timePrefix,
};

const SHELL_PRESENTATIONS: Readonly<
  Record<SnapshotMode, Readonly<Record<ScanPlace, ShellModePresentation>>>
> = {
  live: atEveryPlace(LIVE_SHELL_PRESENTATION),
  demo: atEveryPlace(DEMO_SHELL_PRESENTATION),
};

export function shellModePresentation(
  mode: SnapshotMode,
  place: ScanPlace = 'system',
): ShellModePresentation {
  return SHELL_PRESENTATIONS[mode][place];
}

/** The scan that is drawn: the chosen one where it is shown and can answer, else Activity. */
export function drawnScan(
  shell: ShellModePresentation,
  chosen: ScanMode,
  gaps: ReadonlyMap<ScanMode, string>,
): ScanMode {
  return shell.allowedScanIds.has(chosen) && !gaps.has(chosen) ? chosen : 'activity';
}

interface NextScanChip {
  readonly next: ScanMode;
  readonly isIdle: boolean;
  readonly hint: string;
}

/** Where one chip stands for all scans, its press leads on to the next one that can answer. */
export function nextScan(
  shell: ShellModePresentation,
  scan: ScanMode,
  gaps: ReadonlyMap<ScanMode, string>,
): ScanMode {
  const ids = [...shell.allowedScanIds].filter((id) => !gaps.has(id));
  return ids[(ids.indexOf(scan) + 1) % ids.length] ?? scan;
}

/**
 * That chip: where its press leads, and its hint, which also says why it passes over a scan. Where
 * none follows it does nothing, but for a chosen scan that waits for its numbers: that it takes off.
 */
export function nextScanChip(
  shell: ShellModePresentation,
  scan: ScanMode,
  chosen: ScanMode,
  gaps: ReadonlyMap<ScanMode, string>,
  labelOf: (id: ScanMode) => string,
): NextScanChip {
  const next = nextScan(shell, scan, gaps);
  const waits = shell.allowedScanIds.has(chosen) && gaps.has(chosen);
  const action =
    next !== scan ? `Next scan · ${labelOf(next)}` : waits ? `Take ${labelOf(chosen)} off` : null;
  return {
    next,
    isIdle: action === null,
    hint: [...(action === null ? [] : [action]), ...new Set(gaps.values())].join('\n'),
  };
}

function atEveryPlace(
  shell: ShellModePresentation,
): Readonly<Record<ScanPlace, ShellModePresentation>> {
  const at = (place: ScanPlace): ShellModePresentation => {
    const ids = ANSWERING_SCANS[place].filter((id) => shell.allowedScanIds.has(id));
    return {
      ...shell,
      allowedScanIds: new Set(ids),
      // Two stand side by side in any header.
      cycleScansOnNarrow: shell.cycleScansOnNarrow && ids.length > 2,
    };
  };
  return {
    map: at('map'),
    all: at('all'),
    galaxy: at('galaxy'),
    system: at('system'),
    planet: at('planet'),
  };
}

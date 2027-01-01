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

const LIVE_SCAN_IDS: ReadonlySet<ScanMode> = new Set<ScanMode>(['activity', 'attention']);
const DEMO_SCAN_IDS: ReadonlySet<ScanMode> = new Set<ScanMode>([
  'activity',
  'attention',
  'communication',
  'consumption',
  'context',
  'ownership',
]);
/** A scan is shown only where it answers on the drawing: on the map none does. */
const MAP_SCAN_IDS: ReadonlySet<ScanMode> = new Set<ScanMode>();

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
  cycleScansOnNarrow: false,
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

const LIVE_MAP_PRESENTATION: ShellModePresentation = {
  ...LIVE_SHELL_PRESENTATION,
  allowedScanIds: MAP_SCAN_IDS,
};

const DEMO_MAP_PRESENTATION: ShellModePresentation = {
  ...DEMO_SHELL_PRESENTATION,
  allowedScanIds: MAP_SCAN_IDS,
};

/** `onMap`: the Universe draws its map, not its cards. */
export function shellModePresentation(mode: SnapshotMode, onMap = false): ShellModePresentation {
  if (onMap) return mode === 'demo' ? DEMO_MAP_PRESENTATION : LIVE_MAP_PRESENTATION;
  return mode === 'demo' ? DEMO_SHELL_PRESENTATION : LIVE_SHELL_PRESENTATION;
}

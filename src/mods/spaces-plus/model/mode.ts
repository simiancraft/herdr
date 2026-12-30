import type {
  AgentStatus,
  Body,
  EventFilter,
  ScanMode,
  SpacesPlusSnapshot,
  TimelineEvent,
} from './types.ts';

type SnapshotMode = SpacesPlusSnapshot['mode'];

export type ActionAvailability =
  | { readonly available: true; readonly tooltip: string }
  | { readonly available: false; readonly reason: string };

interface PinActionState {
  readonly label: 'Pin' | 'Unpin';
  readonly active: boolean;
  readonly availability: ActionAvailability;
}

export interface BodyActionSet {
  readonly peek: ActionAvailability;
  readonly assist: ActionAvailability;
  readonly focus: ActionAvailability;
  readonly pin: PinActionState;
}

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

export interface EventBadgePresentation {
  readonly label: string;
  readonly tone: EventBadgeTone;
}

export interface ShellModePresentation {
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

const DEMO_UNAVAILABLE_REASON = 'Unavailable in synthetic demo mode';

export function actionTooltip(state: ActionAvailability): string {
  return state.available ? state.tooltip : state.reason;
}

export function bodyActions(
  body: Pick<Body, 'paneId' | 'pinned' | 'role'>,
  mode: SnapshotMode,
  isReplay: boolean,
): BodyActionSet {
  const isDemo = mode === 'demo';

  const peek: ActionAvailability = isDemo
    ? { available: false, reason: DEMO_UNAVAILABLE_REASON }
    : isReplay
      ? { available: false, reason: 'Return to Live before peeking at a terminal' }
      : { available: true, tooltip: 'Temporarily peek at this live terminal' };

  const assist: ActionAvailability = isDemo
    ? { available: false, reason: DEMO_UNAVAILABLE_REASON }
    : isReplay
      ? { available: false, reason: 'Return to Live before assisting a terminal' }
      : { available: true, tooltip: 'Open live terminal window over scene to respond' };

  const focus: ActionAvailability = isDemo
    ? { available: false, reason: DEMO_UNAVAILABLE_REASON }
    : isReplay
      ? { available: false, reason: 'Return to Live before focusing an agent' }
      : body.paneId === null
        ? {
            available: false,
            reason:
              body.role === 'moon'
                ? 'Moon has no pane; use Peek or Assist'
                : 'Agent has no pane; use Peek or Assist',
          }
        : { available: true, tooltip: 'Focus this agent in its workspace' };

  const pinAvailability: ActionAvailability = isDemo
    ? { available: false, reason: DEMO_UNAVAILABLE_REASON }
    : isReplay
      ? { available: false, reason: 'Return to Live before pinning an agent' }
      : body.pinned === null
        ? { available: false, reason: 'Pin is unavailable for agents without a pane' }
        : { available: true, tooltip: 'Pin agent to top of agent lists' };

  return {
    peek,
    assist,
    focus,
    pin: {
      label: body.pinned === true ? 'Unpin' : 'Pin',
      active: body.pinned === true,
      availability: pinAvailability,
    },
  };
}

const GITHUB_HTTPS_URL = /^https:\/\/github\.com\/[^\s/?#][^\s]*$/i;

function isValidGithubHttpsUrl(raw: string): boolean {
  return GITHUB_HTTPS_URL.test(raw);
}

export function externalUrlAction(
  url: string | null,
  mode: SnapshotMode,
  isReplay: boolean,
): ActionAvailability {
  if (mode === 'demo') {
    return { available: false, reason: DEMO_UNAVAILABLE_REASON };
  }
  if (url === null) {
    return { available: false, reason: 'No URL recorded' };
  }
  if (!isValidGithubHttpsUrl(url)) {
    return { available: false, reason: 'Invalid GitHub URL' };
  }
  if (isReplay) {
    return {
      available: true,
      tooltip: 'Opens the current GitHub page. The card may have changed since this event.',
    };
  }
  return { available: true, tooltip: url };
}

export function attentionAssistAction(
  bodyPresent: boolean,
  mode: SnapshotMode,
  isReplay: boolean,
): ActionAvailability {
  if (mode === 'demo') {
    return { available: false, reason: DEMO_UNAVAILABLE_REASON };
  }
  if (isReplay) {
    return { available: false, reason: 'Return to Live first' };
  }
  if (!bodyPresent) {
    return { available: false, reason: 'Open live terminal to answer' };
  }
  return { available: true, tooltip: 'Open live terminal to answer' };
}

const AGENT_STATUS_LABELS: Record<AgentStatus, string> = {
  working: 'Working',
  idle: 'Idle',
  done: 'Finished',
  blocked: 'Needs you',
  error: 'Error',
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
  presentation: EventsModePresentation,
): EventBadgePresentation {
  if (presentation.entryDisplay === 'status') {
    return {
      label: agentStatusLabel(bodyStatus),
      tone: bodyStatus ?? 'unknown',
    };
  }
  return {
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
    { id: 'error', label: 'Error' },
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
  modeBadgeLabel: 'DEMO',
  modeToggleActive: true,
  returnFromEventLabel: 'Back to demo',
  allowedScanIds: DEMO_SCAN_IDS,
  cycleScansOnNarrow: true,
  preferDirectoriesWhenEmpty: false,
  footerEmptyText: DEMO_EVENTS_PRESENTATION.footerEmptyText,
  footerTimePrefix: DEMO_EVENTS_PRESENTATION.timePrefix,
};

export function shellModePresentation(mode: SnapshotMode): ShellModePresentation {
  return mode === 'demo' ? DEMO_SHELL_PRESENTATION : LIVE_SHELL_PRESENTATION;
}

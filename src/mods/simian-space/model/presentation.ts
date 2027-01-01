/**
 * Pure domain presentation lookup tables and helpers for Simian Space.
 * Zero `gpui-kit`, zero `UiTokens`, and zero hex colors: maps domain enums to
 * glyphs, display labels, diameters, and semantic tone keys resolved by `ui/tokens.ts`.
 */

import { ICONS } from './assets.ts';
import { destinationTitle } from './nav/destinations.ts';
import type {
  AgentStatus,
  Body,
  BodyRole,
  Card,
  Factory,
  IssueKind,
  ScanMode,
  SizeBand,
  TimelineEvent,
  TopTab,
  UniverseScale,
} from './types.ts';

export type SemanticTone =
  | 'working'
  | 'blocked'
  | 'done'
  | 'idle'
  | 'error'
  | 'muted'
  | 'dim'
  | 'cyan'
  | 'link'
  | 'decision'
  | 'cardFlag'
  | 'discrepancy'
  | 'paused'
  | 'eventInspection'
  | 'family'
  | 'kindRefactor'
  | 'contextFull';

type SemanticFillTone = 'working' | 'blocked' | 'done' | 'error' | 'card';

export function planetDiameter(band: SizeBand): number {
  switch (band) {
    case 'small':
      return 74;
    case 'medium':
      return 92;
    case 'large':
      return 112;
    case 'unknown':
      return 88;
  }
}

interface StatusPresentation {
  /** `null`: nothing is known, so the word stands alone. */
  readonly icon: string | null;
  readonly label: string;
  readonly tone: SemanticTone;
  readonly fillTone: SemanticFillTone;
}

export const STATUS_PRESENTATION: Record<AgentStatus, StatusPresentation> = {
  working: {
    icon: ICONS.working,
    label: 'Working',
    tone: 'working',
    fillTone: 'working',
  },
  blocked: {
    icon: ICONS.attention,
    label: 'Needs you',
    tone: 'blocked',
    fillTone: 'blocked',
  },
  done: { icon: ICONS.finished, label: 'Finished', tone: 'done', fillTone: 'done' },
  idle: { icon: ICONS.idle, label: 'Idle', tone: 'idle', fillTone: 'card' },
  error: { icon: ICONS.failed, label: 'Failed', tone: 'error', fillTone: 'error' },
  unknown: { icon: null, label: 'Unknown', tone: 'dim', fillTone: 'card' },
};

/**
 * Whether there is something for the person here: a question, a failure, or a result nobody has
 * looked at. Its sign on a picture is a filled disc; what runs by itself is a line. A result whose
 * read state Herdr does not report is not claimed to be new.
 */
export function callsPerson(body: Pick<Body, 'status' | 'unreadCompletion'>): boolean {
  return (
    body.status === 'blocked' ||
    body.status === 'error' ||
    (body.status === 'done' && body.unreadCompletion === true)
  );
}

interface CallSign {
  readonly icon: string;
  /** Nobody has to act: a result that waits to be looked at. */
  readonly quiet: boolean;
}

/** The sign on the disc of an agent that calls; `undefined` for one that runs by itself. */
export function callSign(body: Pick<Body, 'status' | 'unreadCompletion'>): CallSign | undefined {
  const { icon } = STATUS_PRESENTATION[body.status];
  return icon !== null && callsPerson(body) ? { icon, quiet: body.status === 'done' } : undefined;
}

/** What stands before a name. A planet is drawn beside its name, so the name stands alone. */
export const ROLE_ICON: Record<
  BodyRole,
  { readonly icon: string | null; readonly spoken?: string }
> = {
  planet: { icon: null },
  moon: { icon: ICONS.moon, spoken: 'Moon' },
};

export const FACTORY_KIND_ORDER: readonly IssueKind[] = [
  'feature',
  'fix',
  'test',
  'refactor',
  'docs',
  'unknown',
];

interface IssueKindPresentation {
  /** `null` where the kind is unknown: it has no drawing of its own. */
  readonly icon: string | null;
  readonly label: string;
  readonly tone: SemanticTone;
}

export const ISSUE_KIND_PRESENTATION: Record<IssueKind, IssueKindPresentation> = {
  feature: { icon: ICONS.kindFeature, label: 'Feature', tone: 'link' },
  fix: { icon: ICONS.kindFix, label: 'Fix', tone: 'working' },
  test: { icon: ICONS.kindTest, label: 'Test', tone: 'done' },
  refactor: { icon: ICONS.kindRefactor, label: 'Refactor', tone: 'kindRefactor' },
  docs: { icon: ICONS.kindDocs, label: 'Docs', tone: 'muted' },
  unknown: { icon: null, label: 'Unknown', tone: 'dim' },
};

/** The kind as a tooltip says it, where no label "Kind" stands before it. */
export function issueKindWords(kind: IssueKind): string {
  return kind === 'unknown' ? 'Kind unknown' : ISSUE_KIND_PRESENTATION[kind].label;
}

/** Single source of truth for inline factory card semantic tone (shared by station cards and legend). */
export function factoryCardTone(
  card: Pick<Card, 'kind' | 'discrepancy' | 'flag'>,
  inFamily: boolean,
): SemanticTone {
  if (card.discrepancy !== null) return 'discrepancy';
  if (card.flag !== null) return 'cardFlag';
  if (inFamily) return 'family';
  return ISSUE_KIND_PRESENTATION[card.kind].tone;
}

export const SCAN_MODES: readonly { id: ScanMode; label: string; legend: string }[] = [
  { id: 'activity', label: 'Activity', legend: 'Live working state, tasks, and atmosphere' },
  {
    id: 'attention',
    label: 'Attention',
    legend: 'Dims quiet planets; highlights requests and paths',
  },
  { id: 'communication', label: 'Communication', legend: 'Emphasizes observed message routes' },
  {
    id: 'consumption',
    label: 'Consumption',
    legend: 'Compares token rates over the same interval',
  },
  { id: 'context', label: 'Context', legend: 'Highlights remaining context window capacity' },
  { id: 'ownership', label: 'Ownership', legend: 'Highlights accounts, software, and providers' },
];

interface LabelTonePresentation {
  readonly label: string;
  readonly tone: SemanticTone;
}

interface EventKindPresentation extends LabelTonePresentation {
  /** `null`: the agent's state is the sign, or nothing was observed. */
  readonly icon: string | null;
}

export const EVENT_KIND_PRESENTATION: Record<TimelineEvent['kind'], EventKindPresentation> = {
  attention: { icon: ICONS.attention, label: 'NEEDS YOU', tone: 'blocked' },
  completion: { icon: ICONS.finished, label: 'COMPLETION', tone: 'done' },
  exchange: { icon: ICONS.message, label: 'EXCHANGE', tone: 'link' },
  transition: { icon: null, label: 'TRANSITION', tone: 'muted' },
  gap: { icon: null, label: 'GAP', tone: 'error' },
};

export const LINE_STATE_PRESENTATION: Record<Factory['lineState'], LabelTonePresentation> = {
  active: { label: 'ACTIVE', tone: 'working' },
  finishing: { label: 'FINISHING', tone: 'done' },
  paused: { label: 'PAUSED', tone: 'paused' },
  unknown: { label: 'UNKNOWN', tone: 'muted' },
};

export const TRACKER_STATE_LABEL: Record<Card['trackerState'], string> = {
  open: 'Open',
  closed: 'Closed',
  unknown: 'Unknown',
};

export const KIND_SOURCE_LABEL: Record<NonNullable<Card['kindSource']>, string> = {
  'issue-type': 'issue type',
  label: 'label',
  'title-prefix': 'title prefix',
};

const SCALE_TITLE: Record<UniverseScale, string> = {
  all: 'UNIVERSE',
  galaxy: 'GALAXY',
  system: 'SYSTEM',
  planet: 'PLANET',
};

export function viewTitleFor(tab: TopTab, scale: UniverseScale): string {
  return tab === 'universe' ? SCALE_TITLE[scale] : destinationTitle(tab);
}

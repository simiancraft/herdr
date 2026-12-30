/**
 * Pure domain presentation lookup tables and helpers for Simian Space.
 * Zero `gpui-kit`, zero `UiTokens`, and zero hex colors: maps domain enums to
 * glyphs, display labels, diameters, and semantic tone keys resolved by `ui/tokens.ts`.
 */

import type {
  AgentStatus,
  Card,
  Factory,
  IssueKind,
  ScanMode,
  SizeBand,
  TimelineEvent,
  TopTab,
  UniverseScale,
} from './types.ts';

type SemanticTone =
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
  readonly glyph: string;
  readonly label: string;
  readonly tone: SemanticTone;
  readonly fillTone: SemanticFillTone;
}

export const STATUS_PRESENTATION: Record<AgentStatus, StatusPresentation> = {
  working: { glyph: '◈', label: 'Working', tone: 'working', fillTone: 'working' },
  blocked: { glyph: '!', label: 'Needs you', tone: 'blocked', fillTone: 'blocked' },
  done: { glyph: '●', label: 'Finished', tone: 'done', fillTone: 'done' },
  idle: { glyph: '○', label: 'Idle', tone: 'idle', fillTone: 'card' },
  error: { glyph: '×', label: 'Error', tone: 'error', fillTone: 'error' },
  unknown: { glyph: '?', label: 'Unknown', tone: 'dim', fillTone: 'card' },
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
  readonly glyph: string;
  readonly label: string;
  readonly tone: SemanticTone;
}

export const ISSUE_KIND_PRESENTATION: Record<IssueKind, IssueKindPresentation> = {
  feature: { glyph: '◆', label: 'Feature', tone: 'link' },
  fix: { glyph: '●', label: 'Fix', tone: 'working' },
  test: { glyph: '▲', label: 'Test', tone: 'done' },
  refactor: { glyph: '⬡', label: 'Refactor', tone: 'kindRefactor' },
  docs: { glyph: '▤', label: 'Docs', tone: 'muted' },
  unknown: { glyph: '○', label: 'Unknown', tone: 'dim' },
};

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

export const EVENT_KIND_PRESENTATION: Record<TimelineEvent['kind'], LabelTonePresentation> = {
  attention: { label: 'NEEDS YOU', tone: 'blocked' },
  completion: { label: 'COMPLETION', tone: 'done' },
  exchange: { label: 'EXCHANGE', tone: 'link' },
  transition: { label: 'TRANSITION', tone: 'muted' },
  gap: { label: 'GAP', tone: 'error' },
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

const TAB_TITLE: Record<Exclude<TopTab, 'universe'>, string> = {
  factories: 'FACTORY',
  agents: 'AGENTS',
  events: 'EVENTS',
  debug: 'DEBUG',
  components: 'COMPONENTS',
};

export function viewTitleFor(tab: TopTab, scale: UniverseScale): string {
  return tab === 'universe' ? SCALE_TITLE[scale] : TAB_TITLE[tab];
}

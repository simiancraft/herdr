import type { Color } from 'gpui-kit';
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
} from '../model/types.ts';
import type { UiTokens } from '../ui/tokens.ts';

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

interface StatusMeta {
  glyph: string;
  label: string;
  color: (t: UiTokens) => Color;
  fill: (t: UiTokens) => Color;
}

export const STATUS_META: Record<AgentStatus, StatusMeta> = {
  working: {
    glyph: '◈',
    label: 'Working',
    color: (t) => t.working,
    fill: (t) => t.workingFill,
  },
  blocked: {
    glyph: '!',
    label: 'Needs you',
    color: (t) => t.blocked,
    fill: (t) => t.blockedFill,
  },
  done: {
    glyph: '●',
    label: 'Finished',
    color: (t) => t.done,
    fill: (t) => t.doneFill,
  },
  idle: {
    glyph: '○',
    label: 'Idle',
    color: (t) => t.idle,
    fill: (t) => t.cardBg,
  },
  error: {
    glyph: '×',
    label: 'Error',
    color: (t) => t.error,
    fill: (t) => t.errorFill,
  },
  unknown: {
    glyph: '?',
    label: 'Unknown',
    color: (t) => t.textDim,
    fill: (t) => t.cardBg,
  },
};

interface IssueGlyphMeta {
  glyph: string;
  label: string;
  color: (t: UiTokens) => Color;
}

export const FACTORY_KIND_ORDER: readonly IssueKind[] = [
  'feature',
  'fix',
  'test',
  'refactor',
  'docs',
  'unknown',
];

export const ISSUE_GLYPH_META: Record<IssueKind, IssueGlyphMeta> = {
  feature: { glyph: '◆', label: 'Feature', color: (t) => t.link },
  fix: { glyph: '●', label: 'Fix', color: (t) => t.working },
  test: { glyph: '▲', label: 'Test', color: (t) => t.done },
  refactor: { glyph: '⬡', label: 'Refactor', color: (t) => t.kindRefactor },
  docs: { glyph: '▤', label: 'Docs', color: (t) => t.textMuted },
  unknown: { glyph: '○', label: 'Unknown', color: (t) => t.textDim },
};

/** Single source of truth for inline factory card color (shared by station cards and legend). */
export function factoryCardColor(
  t: UiTokens,
  card: Pick<Card, 'kind' | 'discrepancy' | 'flag'>,
  inFamily: boolean,
): Color {
  if (card.discrepancy !== null) return t.discrepancy;
  if (card.flag !== null) return t.cardFlag;
  if (inFamily) return t.familyHighlight;
  return ISSUE_GLYPH_META[card.kind].color(t);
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

interface EventKindMeta {
  label: string;
  color: (t: UiTokens) => Color;
}

export const EVENT_KIND_META: Record<TimelineEvent['kind'], EventKindMeta> = {
  attention: { label: 'NEEDS YOU', color: (t) => t.blocked },
  completion: { label: 'COMPLETION', color: (t) => t.done },
  exchange: { label: 'EXCHANGE', color: (t) => t.link },
  transition: { label: 'TRANSITION', color: (t) => t.textMuted },
  gap: { label: 'GAP', color: (t) => t.error },
};

interface LineStateMeta {
  label: string;
  color: (t: UiTokens) => Color;
}

export const LINE_STATE_META: Record<Factory['lineState'], LineStateMeta> = {
  active: { label: 'ACTIVE', color: (t) => t.working },
  finishing: { label: 'FINISHING', color: (t) => t.done },
  paused: { label: 'PAUSED', color: (t) => t.paused },
  unknown: { label: 'UNKNOWN', color: (t) => t.textMuted },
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
};

export function viewTitleFor(tab: TopTab, scale: UniverseScale): string {
  return tab === 'universe' ? SCALE_TITLE[scale] : TAB_TITLE[tab];
}

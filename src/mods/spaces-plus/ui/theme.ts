import type { Color } from 'gpui-kit';
import { theme } from 'herdr';
import type { AgentStatus, IssueKind, ScanMode, SizeBand } from '../model/types.ts';

/**
 * Endless Space 2-inspired visual tokens grounded on a dark stellar canvas.
 * Adapts semantic accents from Herdr's active theme while keeping high legibility
 * over planetary artwork: warm light text, cyan reserved for active selection and
 * active toggles, quiet translucent panels, and 1px hairline rules.
 */
export interface UiTokens {
  /** Deep space canvas fallback beneath sky.jpg. */
  canvasBg: Color;
  /** Translucent panel over the stellar scene (quiet chrome). */
  panelBg: Color;
  /** Higher-opacity panel behind dense reading text and lists. */
  panelDenseBg: Color;
  /** Subtle elevated surface inside a panel. */
  cardBg: Color;
  /** Hover highlight on interactive rows and controls. */
  hoverBg: Color;
  /** Hairline 1px divider and resting square border. */
  hairline: Color;
  /** Stronger border for focused inputs and active containers. */
  borderStrong: Color;
  /** Cyan reserved for active selection, active tab, and active toggles. */
  cyan: Color;
  cyanFill: Color;
  cyanMuted: Color;
  /** Warm light text hierarchy. */
  text: Color;
  textMuted: Color;
  textDim: Color;
  /** Semantic status accents (always paired with shape + text labels). */
  working: Color;
  workingFill: Color;
  blocked: Color;
  blockedFill: Color;
  done: Color;
  doneFill: Color;
  idle: Color;
  error: Color;
  errorFill: Color;
  /** Family highlight gold accents in Factory view. */
  familyHighlight: Color;
  familyFill: Color;
}

function asHex(value: string | undefined, fallback: Color): Color {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(value)) {
    return value as Color;
  }
  return fallback;
}

function withAlpha(hex: Color, alphaHex: string): Color {
  const base = hex.length >= 7 ? hex.slice(0, 7) : hex;
  return `${base}${alphaHex}` as Color;
}

export function uiTokens(): UiTokens {
  const raw = theme();
  const working = asHex(raw.working, '#4cd49b');
  const blocked = asHex(raw.blocked, '#f2a93b');
  const done = asHex(raw.done, '#69a7ff');
  const error = asHex(raw.ansi1, '#e85c68');
  const cyan: Color = '#38d9f5';
  const familyHighlight: Color = '#f5d26b';

  return {
    canvasBg: '#060913',
    panelBg: '#0b101ec2',
    panelDenseBg: '#0a1120d8',
    cardBg: '#121b2e99',
    hoverBg: '#1b2944cc',
    hairline: '#7191a64a',
    borderStrong: '#435d85b8',
    cyan,
    cyanFill: withAlpha(cyan, '22'),
    cyanMuted: '#88e6f7',
    text: '#efe8d8',
    textMuted: '#d2c9ba',
    textDim: '#a5b1bf',
    working,
    workingFill: withAlpha(working, '24'),
    blocked,
    blockedFill: withAlpha(blocked, '28'),
    done,
    doneFill: withAlpha(done, '24'),
    idle: '#8f98a8',
    error,
    errorFill: withAlpha(error, '28'),
    familyHighlight,
    familyFill: withAlpha(familyHighlight, '26'),
  };
}

export {
  ART,
  ICONS,
  planetArtPath,
  planetThumbPath,
  stableHash,
} from '../model/assets.ts';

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

export interface StatusMeta {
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
    glyph: '✕',
    label: 'Error',
    color: (t) => t.error,
    fill: (t) => t.errorFill,
  },
};

export interface IssueGlyphMeta {
  glyph: string;
  label: string;
  color: (t: UiTokens) => Color;
}

export const ISSUE_GLYPH_META: Record<IssueKind, IssueGlyphMeta> = {
  feature: { glyph: '◆', label: 'Feature', color: (t) => t.cyanMuted },
  fix: { glyph: '●', label: 'Fix', color: (t) => t.working },
  test: { glyph: '▲', label: 'Test', color: (t) => t.done },
  refactor: { glyph: '⬡', label: 'Refactor', color: (t) => t.familyHighlight },
  docs: { glyph: '▤', label: 'Docs', color: (t) => t.textMuted },
  unknown: { glyph: '○', label: 'unknown', color: (t) => t.textDim },
};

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

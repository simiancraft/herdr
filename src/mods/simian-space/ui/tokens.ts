import type { Color } from 'gpui-kit';
import { theme } from 'herdr';

/**
 * Endless Space 2-inspired visual tokens grounded on a dark stellar canvas.
 * Tokens only; pure presentation lookup tables live in `model/presentation.ts`, assets in `model/assets.ts`.
 * Adapts status accents from Herdr's active theme while reserving cyan for active selection,
 * amber attention strictly for Needs you + blocked agents, and distinct semantic channels
 * for decisions, flagged cards, discrepancies, pause state, event inspection, and families.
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
  /** Transparent border/fill slot placeholder. */
  transparent: Color;
  /** High-contrast dark ink on solid semantic accent pills. */
  onAccent: Color;
  /** Subtle vignette over full-bleed sky art. */
  skyVignette: Color;
  /** Translucent dark scrims used on stellar canvas cards. */
  scrimSoft: Color;
  scrimHover: Color;
  scrimSelected: Color;
  scrimCard: Color;
  scrimCardHover: Color;
  scrimPlanetSelected: Color;
  scrimPlate: Color;
  /** Cyan reserved for active selection, active tab, and active toggles. */
  cyan: Color;
  cyanFill: Color;
  cyanMuted: Color;
  /** Semantic link color for navigable text. */
  link: Color;
  /** Warm light text hierarchy. */
  text: Color;
  textMuted: Color;
  textDim: Color;
  /** Semantic status accents (always paired with shape + text labels). */
  working: Color;
  workingFill: Color;
  /** Attention accent: reserved ONLY for Needs you and blocked agents. */
  blocked: Color;
  blockedFill: Color;
  done: Color;
  doneFill: Color;
  idle: Color;
  error: Color;
  errorFill: Color;
  /** Decision stations and decision counts. */
  decision: Color;
  decisionFill: Color;
  /** Derived board-lane flag (needs a decision / dead letter) accent. */
  cardFlag: Color;
  cardFlagFill: Color;
  /** Board discrepancy diamond accent. */
  discrepancy: Color;
  discrepancyFill: Color;
  /** Paused line and parked station accent. */
  paused: Color;
  pausedFill: Color;
  /** Event inspection bar accent. */
  eventInspection: Color;
  eventInspectionFill: Color;
  /** Family highlight gold accents in Factory view. */
  familyHighlight: Color;
  familyFill: Color;
  /** Refactor card kind hollow ring accent. */
  kindRefactor: Color;
  /** High context window usage (>= 85%) accent, distinct from agent attention. */
  contextFull: Color;
  /** Keyboard focus 2 px warm-white inset frame (#FFF7D8) and 1 px dark separator. */
  focusRing: Color;
  focusSep: Color;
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

let cachedThemeKey = '';
let cachedTokens: UiTokens | null = null;

export function uiTokens(): UiTokens {
  const raw = theme();
  const key = `${raw.working ?? ''}|${raw.blocked ?? ''}|${raw.done ?? ''}|${raw.ansi1 ?? ''}`;
  if (cachedTokens !== null && key === cachedThemeKey) {
    return cachedTokens;
  }

  const working = asHex(raw.working, '#4cd49b');
  const blocked = asHex(raw.blocked, '#f2a93b');
  const done = asHex(raw.done, '#69a7ff');
  const error = asHex(raw.ansi1, '#e85c68');
  const cyan: Color = '#38d9f5';
  const link: Color = '#88e6f7';
  const decision: Color = '#ffc072';
  const cardFlag: Color = '#ff96a8';
  const discrepancy: Color = '#e5abff';
  const paused: Color = '#bac5d6';
  const eventInspection: Color = '#a9befd';
  const familyHighlight: Color = '#f5d26b';
  const kindRefactor: Color = '#a4d8c0';
  const contextFull: Color = '#ff9668';

  cachedThemeKey = key;
  cachedTokens = {
    canvasBg: '#060913',
    panelBg: '#0b101ec2',
    panelDenseBg: '#0a1120d8',
    cardBg: '#121b2e99',
    hoverBg: '#1b2944cc',
    hairline: '#7191a64a',
    borderStrong: '#435d85b8',
    transparent: '#00000000',
    onAccent: '#080b12',
    skyVignette: '#05081255',
    scrimSoft: '#03091929',
    scrimHover: '#07152666',
    scrimSelected: '#07152677',
    scrimCard: '#050b1844',
    scrimCardHover: '#101d3366',
    scrimPlanetSelected: '#07122160',
    scrimPlate: '#07102077',
    cyan,
    cyanFill: withAlpha(cyan, '22'),
    cyanMuted: link,
    link,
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
    decision,
    decisionFill: withAlpha(decision, '24'),
    cardFlag,
    cardFlagFill: withAlpha(cardFlag, '24'),
    discrepancy,
    discrepancyFill: withAlpha(discrepancy, '24'),
    paused,
    pausedFill: withAlpha(paused, '22'),
    eventInspection,
    eventInspectionFill: withAlpha(eventInspection, '24'),
    familyHighlight,
    familyFill: withAlpha(familyHighlight, '26'),
    kindRefactor,
    contextFull,
    focusRing: '#fff7d8',
    focusSep: '#060913',
  };
  return cachedTokens;
}

type UiTone =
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

type UiFillTone = 'working' | 'blocked' | 'done' | 'error' | 'card';

/** Resolves a semantic tone key to its concrete foreground/border color token. */
export function toneColor(t: UiTokens, tone: UiTone): Color {
  switch (tone) {
    case 'working':
      return t.working;
    case 'blocked':
      return t.blocked;
    case 'done':
      return t.done;
    case 'idle':
      return t.idle;
    case 'error':
      return t.error;
    case 'muted':
      return t.textMuted;
    case 'dim':
      return t.textDim;
    case 'cyan':
      return t.cyan;
    case 'link':
      return t.link;
    case 'decision':
      return t.decision;
    case 'cardFlag':
      return t.cardFlag;
    case 'discrepancy':
      return t.discrepancy;
    case 'paused':
      return t.paused;
    case 'eventInspection':
      return t.eventInspection;
    case 'family':
      return t.familyHighlight;
    case 'kindRefactor':
      return t.kindRefactor;
    case 'contextFull':
      return t.contextFull;
  }
}

/** Resolves a semantic fill tone key to its concrete fill/background color token. */
export function toneFillColor(t: UiTokens, tone: UiFillTone): Color {
  switch (tone) {
    case 'working':
      return t.workingFill;
    case 'blocked':
      return t.blockedFill;
    case 'done':
      return t.doneFill;
    case 'error':
      return t.errorFill;
    case 'card':
      return t.cardBg;
  }
}

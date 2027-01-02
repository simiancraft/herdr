import type { Color } from 'gpui-kit';
import { window as herdrWindow, theme } from 'herdr';

const RESTING_SURFACE: Color = '#121b2e';
const STATUS_INK_MINIMUM = 4.5;

const platform = typeof herdrWindow === 'function' ? herdrWindow()?.platform : undefined;
export const HEADING_FONT =
  platform === 'windows' ? 'Consolas' : platform === 'macos' ? 'Menlo' : 'Ubuntu Sans Mono';

/**
 * Visual design tokens grounded on a dark stellar canvas.
 * Adapts status accents from Herdr's active theme while reserving cyan for active selection,
 * amber attention strictly for Needs you and blocked agents, and distinct semantic channels
 * for decisions, flagged cards, discrepancies, pause state, event inspection, and families.
 *
 * Numeric scales name the exact existing pixel and opacity values without rounding so views
 * can adopt tokens with zero visual or element-tree drift.
 */
export interface UiTokens {
  /** Deep space canvas fallback beneath sky.svg. */
  canvasBg: Color;
  /** Translucent panel over the stellar scene (quiet chrome). */
  panelBg: Color;
  /** Higher-opacity panel behind dense reading text and lists. */
  panelDenseBg: Color;
  /** Subtle elevated surface inside a panel. */
  cardBg: Color;
  /** Hover highlight on interactive rows and controls. */
  hoverBg: Color;
  /** Active press fill on interactive rows and controls. */
  pressBg: Color;
  /** Modal backdrop veil over the viewport (#060D1980). */
  dialogVeil: Color;
  /** Modal square plate surface (#0A1626EB). */
  dialogPlate: Color;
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
  /** Behind a host scroll bar: light where the host's theme paints a dark thumb. */
  barTrack: Color;
  /** Semantic status accents (always paired with shape and text labels). */
  working: Color;
  workingFill: Color;
  /** Attention accent: reserved ONLY for Needs you and blocked agents. */
  blocked: Color;
  attentionBeacon: Color;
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

/**
 * Exact typography scale (in px), strictly ordered from smallest to largest.
 * Preserves every existing font size without rounding.
 */
export const TEXT_SIZE = {
  /** 8.5 px: micro-badge symbols on compact orbital moon indicators. */
  nano: 8.5,
  /** 9 px: compact legend indicator glyphs. */
  tiny: 9,
  /** 9.5 px: micro marks and secondary badge qualifiers. */
  micro: 9.5,
  /** 10 px: mini annotations and tertiary qualifiers. */
  mini: 10,
  /** 10.5 px: dense tags, codes, and compact chip counters. */
  tag: 10.5,
  /** 11 px: eyebrows, timestamps, metric labels, and pill copy. */
  caption: 11,
  /** 11.5 px: compact UI copy, badges, hints, and dense metadata. */
  compact: 11.5,
  /** 12 px: base body text, buttons, key-value rows, and subtitles. */
  body: 12,
  /** 12.5 px: emphasized body text and prominent row labels. */
  bodyLg: 12.5,
  /** 13 px: lead copy and primary item titles. */
  lead: 13,
  /** 13.5 px: prominent lead copy and empty-state text. */
  leadLg: 13.5,
  /** 14 px: subheadings, callout messages, and alert glyphs. */
  subhead: 14,
  /** 15 px: extra-small headings and nested card titles. */
  titleXs: 15,
  /** 16 px: small headings, modal headers, and compact card titles. */
  titleSm: 16,
  /** 17 px: standard view and panel header titles. */
  title: 17,
  /** 18 px: large status and failure indicator glyphs. */
  titleMd: 18,
  /** 19 px: large card and plate titles. */
  titleLg: 19,
  /** 20 px: small display headings. */
  displaySm: 20,
  /** 21 px: medium display headings. */
  display: 21,
  /** 22 px: large display and hero titles. */
  displayLg: 22,
} as const;

/** Room for one line of the readout font, whose characters all have one width: 0.56 of its size. */
export function textWidth(text: string, size: number): number {
  return Math.ceil(text.length * size * 0.57);
}

/** Width of the column of moons beside a planet. */
export const MOON_LINE_W = 26;

/**
 * Exact spacing scale (in px) for gap, padding, and margin calls.
 * Covers every existing step in views and primitives without rounding.
 */
export const SPACE = {
  s0: 0,
  s1: 1,
  s2: 2,
  s3: 3,
  s4: 4,
  s5: 5,
  s6: 6,
  s7: 7,
  s8: 8,
  s9: 9,
  s10: 10,
  s11: 11,
  s12: 12,
  s14: 14,
  s16: 16,
  s18: 18,
  s20: 20,
  s24: 24,
  s28: 28,
} as const;

/** Named border, divider, accent-bar, and focus-frame widths (in px). */
export const RULE = {
  /** 1 px hairline divider and resting square border. */
  hairline: 1,
  /** 1 px dark separator outside the keyboard focus ring. */
  focusSep: 1,
  /** 1.5 px intermediate ring border for not-reported telemetry indicators. */
  medium: 1.5,
  /** 2 px left accent bar on rows, cards, and callouts. */
  accent: 2,
  /** 2 px inset warm-white keyboard focus frame. */
  focusFrame: 2,
  /** 2 px emphasized border for selected cards and circular rims. */
  strong: 2,
} as const;

/**
 * Named corner radii (in px).
 * Chrome remains square (`none: 0`); roundness is reserved for swatches, dots, and circular marks.
 */
export const RADIUS = {
  /** 0 px: square chrome (panels, cards, buttons, and badges). */
  none: 0,
  /** 2 px: subtle square swatch softening (7 px legend swatch). */
  swatch: 2,
  /** 3 px: circular 6 px status or timeline dot. */
  dot: 3,
  /** 7 px: circular 14 px compact alert indicator. */
  indicatorSm: 7,
  /** 9 px: circular 18 px thumbnail badge. */
  thumb: 9,
  /** 12 px: circular 22 px alert indicator. */
  indicator: 12,
  /** 43 px: circular 86 px preview ring track. */
  ringPreview: 43,
} as const;

/** Named standard control heights, hit targets, indicator dimensions, and bar heights (in px). */
export const CONTROL = {
  /** 4 px: compact segmented meter bar height. */
  meterBarCompactH: 4,
  /** 5 px: standard segmented meter bar height. */
  meterBarH: 5,
  /** 6 px: small circular status or timeline dot diameter. */
  dotSize: 6,
  /** 7 px: legend color swatch side length. */
  swatchSize: 7,
  /** 14 px: compact circular alert badge diameter, the smallest disc whose icon reads. */
  alertBadgeSmSize: 14,
  /** 16 px: compact inline glyph slot width. */
  glyphSlotW: 16,
  /** 18 px: compact inline glyph slot height. */
  glyphSlotH: 18,
  /** 18 px: disc of a result nobody has looked at, a little smaller than an alert badge. */
  unreadDiscSize: 18,
  /** 20 px: dense inline chip and helper pill height. */
  chipH: 20,
  /** 22 px: standard circular alert badge diameter. */
  alertBadgeSize: 22,
  /** 26 px: compact button, toggle chip, and footer control height (and wide glyph slot width). */
  buttonSmH: 26,
  /** 28 px: standard toolbar and rail button height. */
  buttonH: 28,
  /** 28 px: square icon button hit target (28 x 28). */
  iconButtonSize: 28,
  /** 29 px: compact preview list row height. */
  rowCompactH: 29,
  /** 30 px: the line under the picture of the small map. */
  smallMapBarH: 30,
  /** 30 px: the line that says what the keyboard is on. */
  focusHintH: 30,
  /** 30 px: text-only action button height. */
  actionButtonH: 30,
  /** 32 px: icon-and-label action button and card footer row height. */
  actionButtonIconH: 32,
  /** 32 px: dialog header close hit target and balanced title spacer. */
  dialogCloseSize: 32,
  /** 34 px: single-line text input container height. */
  inputH: 34,
  /** 36 px: dialog link row height and signature emblem column width. */
  dialogRowH: 36,
  /** 36 px: signature brand emblem square size. */
  dialogLogoSize: 36,
  /** 40 px: bottom status and timeline bar height. */
  bottomBarH: 40,
  /** 40 px: dialog title strip height. */
  /** 46 px: top navigation bar height. */
  topBarH: 46,
  /** 64 px: panel header bar height. */
  headerH: 64,
  /** 64 px: dialog signature link row minimum height. */
  dialogSignatureMinH: 64,
  /** 360 px: standard dialog plate maximum width including edges. */
  dialogMaxW: 360,
} as const;

/** Named SVG icon dimensions (in px), strictly ordered from smallest to largest. */
export const ICON_SIZE = {
  /** 13 px: inline marker icons inside dense list rows. */
  xs: 13,
  /** 14 px: toggle chip, footer, and compact button icons. */
  sm: 14,
  /** 15 px: standard action button, close, back, and alert icons. */
  md: 15,
  /** 16 px: compact navigation rail and inline header icons. */
  lg: 16,
  /** 18 px: standard navigation rail icons. */
  xl: 18,
} as const;

/** Named opacity levels for disabled controls, dimmed items, emphasis filters, and ring tracks. */
export const OPACITY = {
  /** 0.28: strongly dimmed inline chips outside the active filter. */
  dimmedChip: 0.28,
  /** 0.32: dimmed glyphs and unavailable surface art. */
  dimmed: 0.32,
  /** 0.34: quiet items under a spotlight filter. */
  emphasisQuiet: 0.34,
  /** 0.36: inactive circular track ring. */
  ringIdle: 0.36,
  /** 0.4: disabled toolbar, navigation, and pager controls. */
  disabled: 0.4,
  /** 0.42: muted list rows and secondary marks outside a family filter. */
  mutedRow: 0.42,
  /** 0.45: disabled icon action buttons and pulse minimum. */
  disabledIcon: 0.45,
  /** 0.48: quiet summary cards under an attention filter. */
  quietCard: 0.48,
  /** 0.5: low-emphasis items under a spotlight filter. */
  emphasisLow: 0.5,
  /** 0.54: quiet overview tiles under an attention filter. */
  quietTile: 0.54,
  /** 0.55: disabled text action buttons. */
  disabledText: 0.55,
  /** 0.6: items that step back in a system, where their words are still read. */
  emphasisReadable: 0.6,
  /** 0.65: subtle resting ring track. */
  ringSubtle: 0.65,
  /** 0.7: dashed caliper not-reported telemetry cue. */
  caliperCue: 0.7,
  /** 0.77: active ring track. */
  ringActive: 0.77,
  /** 0.85: foreground orbital arc and equatorial not-reported band. */
  ringFront: 0.85,
  /** 0.9: foreground orbital arc in legend previews. */
  ringLegendFront: 0.9,
  /** 1: full opacity. */
  full: 1,
} as const;

let cachedThemeKey = '';
let cachedTokens: UiTokens | null = null;

/** Colors for chart lines past the kit's palette. */
export const SERIES_EXTRA_COLORS = ['#ff9ec4', '#e6e27a', '#9fb4ff', '#c9d4dc'] as const;

export function uiTokens(): UiTokens {
  const raw = theme();
  const key = `${raw.working ?? ''}|${raw.blocked ?? ''}|${raw.done ?? ''}|${raw.ansi1 ?? ''}|${raw.background ?? ''}`;
  if (cachedTokens !== null && key === cachedThemeKey) {
    return cachedTokens;
  }

  const working = readableInk(asHex(raw.working, '#4cd49b'), RESTING_SURFACE, STATUS_INK_MINIMUM);
  const blocked = readableInk(asHex(raw.blocked, '#f2a93b'), RESTING_SURFACE, STATUS_INK_MINIMUM);
  const done = readableInk(asHex(raw.done, '#69a7ff'), RESTING_SURFACE, STATUS_INK_MINIMUM);
  const error = readableInk(asHex(raw.ansi1, '#e85c68'), RESTING_SURFACE, STATUS_INK_MINIMUM);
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
    pressBg: '#15223ce6',
    dialogVeil: '#060d1980',
    dialogPlate: '#0a1626eb',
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
    barTrack: luminance(asHex(raw.background, RESTING_SURFACE)) > 0.4 ? '#a5b1bf' : '#7191a64a',
    working,
    workingFill: withAlpha(working, '24'),
    blocked,
    attentionBeacon: '#ff9976',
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

/** The color in which a map signs an agent that wants something of the person. */
export function callColor(t: UiTokens, call: 'needs' | 'failed'): Color {
  return call === 'needs' ? t.attentionBeacon : t.cardFlag;
}

type UiFillTone = 'working' | 'blocked' | 'done' | 'error' | 'card';

/** Resolves a semantic tone key to its concrete foreground or border color token. */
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

/** Resolves a semantic fill tone key to its concrete fill or background color token. */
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

/** WCAG 2 contrast ratio of two hex colors; alpha digits are ignored. */
export function contrastRatio(a: Color, b: Color): number {
  const lighter = Math.max(luminance(a), luminance(b));
  const darker = Math.min(luminance(a), luminance(b));
  return (lighter + 0.05) / (darker + 0.05);
}

/** Lightens an ink only as far as needed to reach the minimum contrast on a surface. */
export function readableInk(ink: Color, surface: Color, minimum: number): Color {
  if (contrastRatio(ink, surface) >= minimum) {
    return ink;
  }
  const from = rgb(ink);
  for (let step = 1; step <= 20; step += 1) {
    const candidate = hexOf(from.map((value) => value + (255 - value) * step * 0.05));
    if (contrastRatio(candidate, surface) >= minimum) {
      return candidate;
    }
  }
  return '#ffffff';
}

/** Dims an ink toward a surface as far as the minimum contrast allows. */
export function quietInk(ink: Color, surface: Color, minimum: number): Color {
  const from = rgb(ink);
  const to = rgb(surface);
  let quiet = ink;
  for (let step = 1; step <= 20; step += 1) {
    const candidate = hexOf(from.map((value, at) => value + ((to[at] ?? 0) - value) * step * 0.05));
    if (contrastRatio(candidate, surface) < minimum) break;
    quiet = candidate;
  }
  return quiet;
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

function rgb(color: Color): [number, number, number] {
  const digits = color.slice(1, 7);
  return [
    Number.parseInt(digits.slice(0, 2), 16),
    Number.parseInt(digits.slice(2, 4), 16),
    Number.parseInt(digits.slice(4, 6), 16),
  ];
}

function hexOf(values: readonly number[]): Color {
  const digits = values.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('');
  return `#${digits}` as Color;
}

function linear(value: number): number {
  const channel = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function luminance(color: Color): number {
  const [r, g, b] = rgb(color);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** Spiral hues sampled from the four galaxy illustrations, in asset order. */
export const MACHINE_HUES = ['#7cb5e7', '#ea9e63', '#6be9c7', '#d589e3'] as const;

const FLOW_PARTS = { cardRow: 20, cellRow: 16, trend: 28 } as const;
/** The place of the flow line and chart, the same with and without data. */
export const FLOW_SLOT = {
  ...FLOW_PARTS,
  card: FLOW_PARTS.cardRow + SPACE.s3 + FLOW_PARTS.trend + SPACE.s4,
  cell: FLOW_PARTS.cellRow + SPACE.s3 + FLOW_PARTS.trend,
} as const;

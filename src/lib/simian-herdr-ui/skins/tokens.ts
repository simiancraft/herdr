/**
 * Design token contract and Herdr `theme()` resolver for `simian-herdr-ui`.
 *
 * Every numeric dimension, spacing step, font size, stroke width, corner radius,
 * opacity level, and motion duration used by skins lives in these named scales so
 * component definitions and views contain zero bare style literals.
 */

import type { Color } from 'gpui-kit';
import { window as herdrWindow, theme } from 'herdr';

// Resolve once per mod instance. The host supplies the fonts on each platform.
const platform = typeof herdrWindow === 'function' ? herdrWindow()?.platform : undefined;
const mono =
  platform === 'windows' ? 'Consolas' : platform === 'macos' ? 'Menlo' : 'Ubuntu Sans Mono';
// Separate roles let skins change heading treatment independently of numeric alignment.
const typography = { readout: mono, heading: mono };
export const READOUT_FONT = typography.readout;
export const HEADING_FONT = typography.heading;

type KitAppearance = 'dark' | 'light';

interface KitColorTokens {
  readonly canvas: Color;
  readonly veil: Color;
  readonly glass: Color;
  readonly plate: Color;
  readonly well: Color;
  readonly surface: Color;
  readonly raised: Color;
  readonly popover: Color;
  readonly hover: Color;
  readonly press: Color;
  readonly selected: Color;
  readonly selectedHover: Color;
  readonly selection: Color;
  readonly rule: Color;
  readonly edge: Color;
  readonly border: Color;
  readonly borderStrong: Color;
  readonly input: Color;
  readonly foreground: Color;
  readonly soft: Color;
  readonly muted: Color;
  readonly dim: Color;
  readonly disabled: Color;
  readonly unknown: Color;
  readonly accent: Color;
  readonly accentForeground: Color;
  readonly accentSubtle: Color;
  readonly accentGlow: Color;
  readonly solid: Color;
  readonly solidForeground: Color;
  readonly focusRing: Color;
  readonly focusSeparator: Color;
  readonly info: Color;
  readonly infoSubtle: Color;
  readonly success: Color;
  readonly successSubtle: Color;
  readonly warning: Color;
  readonly warningSubtle: Color;
  readonly danger: Color;
  readonly dangerSubtle: Color;
  readonly series1: Color;
  readonly series2: Color;
  readonly series3: Color;
  readonly series4: Color;
  readonly series5: Color;
  readonly series6: Color;
  readonly transparent: Color;
}

const KIT_FONT_SIZE = {
  nano: 9,
  xs: 11,
  sm: 12,
  md: 13,
  title: 14,
  lg: 15,
  xl: 17,
  xxl: 20,
  subject: 22,
} as const;

const KIT_FONT_WEIGHT = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

const KIT_LINE_HEIGHT = {
  tight: 14,
  sm: 16,
  md: 18,
  body: 19,
  title: 20,
  lg: 22,
  heading: 24,
  xl: 26,
  subject: 28,
} as const;

const KIT_SPACE = {
  s0: 0,
  s1: 1,
  s2: 2,
  s3: 3,
  s4: 4,
  s5: 5,
  s6: 6,
  s8: 8,
  s10: 10,
  s12: 12,
  s14: 14,
  s16: 16,
  s20: 20,
  s24: 24,
  s32: 32,
} as const;

const KIT_RADIUS = {
  none: 0,
  xs: 2,
  sm: 4,
  md: 6,
  lg: 8,
  xl: 12,
  pill: 999,
} as const;

const KIT_STROKE = {
  none: 0,
  hairline: 1,
  medium: 1.5,
  strong: 2,
  focusFrame: 2,
  focusSeparator: 1,
} as const;

const KIT_CONTROL = {
  xsH: 22,
  smH: 26,
  mdH: 30,
  lgH: 36,
  iconXs: 12,
  iconSm: 14,
  iconMd: 16,
  iconLg: 18,
  switchTrackW: 36,
  switchTrackH: 20,
  switchThumbSize: 14,
  switchThumbOffsetOff: 2,
  switchThumbOffsetOn: 18,
  progressH: 6,
  sliderTrackH: 4,
  sliderThumbSize: 14,
  notchSm: 4,
  notchMd: 6,
  notchLg: 10,
} as const;

const KIT_OPACITY = {
  transparent: 0,
  subtle: 0.16,
  glow: 0.28,
  disabled: 0.45,
  muted: 0.68,
  hover: 0.9,
  full: 1,
} as const;

const KIT_MOTION = {
  instantMs: 0,
  tintMs: 90,
  fastMs: 120,
  disclosureMs: 140,
  normalMs: 180,
  layerMs: 180,
  skyMs: 240,
  slowMs: 280,
  cycleMs: 900,
  pulsePeriodMs: 1200,
  spinnerFrameMs: 90,
  springResponseMs: 180,
  springCriticallyDamped: 1,
} as const;

const KIT_DENSITY = {
  compact: {
    hitH: 28,
    rowH: 32,
    discSize: 20,
    glyph: 14,
    indicator: 12,
    insetX: 8,
    rowInsetX: 10,
    panelPadBottom: 8,
    switchTrackW: 28,
    switchTrackH: 14,
    switchThumb: 10,
    switchThumbOffsetOff: 2,
    switchThumbOffsetOn: 16,
  },
  regular: {
    hitH: 32,
    rowH: 40,
    discSize: 24,
    glyph: 16,
    indicator: 14,
    insetX: 12,
    rowInsetX: 12,
    panelPadBottom: 12,
    switchTrackW: 32,
    switchTrackH: 16,
    switchThumb: 12,
    switchThumbOffsetOff: 2,
    switchThumbOffsetOn: 18,
  },
} as const;

export interface KitTokens {
  readonly appearance: KitAppearance;
  readonly colors: KitColorTokens;
  readonly fontSize: typeof KIT_FONT_SIZE;
  readonly fontWeight: typeof KIT_FONT_WEIGHT;
  readonly lineHeight: typeof KIT_LINE_HEIGHT;
  readonly space: typeof KIT_SPACE;
  readonly radius: typeof KIT_RADIUS;
  readonly stroke: typeof KIT_STROKE;
  readonly control: typeof KIT_CONTROL;
  readonly density: typeof KIT_DENSITY;
  readonly opacity: typeof KIT_OPACITY;
  readonly motion: typeof KIT_MOTION;
}

export interface KitTokenAudit {
  readonly ok: boolean;
  readonly colorCount: number;
  readonly invalidKeys: readonly string[];
}

const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SHORT_HEX_PATTERN = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/;

let cachedSignature = '';
let cachedResolved: KitTokens | null = null;

/**
 * Resolves a complete `KitTokens` bundle from Herdr's live `theme()` table,
 * or from an explicit theme record supplied by tests or a custom skin host.
 */
export function resolveKitTokens(
  explicitTheme?: Readonly<Record<string, string | undefined>>,
): KitTokens {
  const source = explicitTheme ?? readHostTheme();
  const signature = buildThemeSignature(source);
  if (explicitTheme === undefined && cachedResolved !== null && signature === cachedSignature) {
    return cachedResolved;
  }

  const canvas = normalizeHex(source.canvas ?? source.background, '#0c1017');
  const appearance: KitAppearance = isLightHex(canvas) ? 'light' : 'dark';
  const isLight = appearance === 'light';

  const surface = normalizeHex(source.surface, isLight ? '#f4f6f8' : '#131924');
  const raised = normalizeHex(source.raised, isLight ? '#e9edf2' : '#1b2433');
  const popover = normalizeHex(source.popover, isLight ? '#ffffff' : '#18202e');
  const hover = normalizeHex(source.hover, isLight ? '#e2e8f0' : '#232f42');
  const selected = normalizeHex(source.selected, isLight ? '#dbeafe' : '#1e3352');
  const selection = normalizeHex(source.selection, isLight ? '#bfdbfe88' : '#38bdf844');
  const border = normalizeHex(source.border, isLight ? '#cbd5e1' : '#2e3c52');
  const input = normalizeHex(source.input, isLight ? '#94a3b8' : '#3f526e');
  const foreground = normalizeHex(source.foreground, isLight ? '#0f172a' : '#e6edf5');
  const muted = normalizeHex(source.muted, isLight ? '#475569' : '#9fb0c4');
  const dim = normalizeHex(source.dim, isLight ? '#64748b' : '#708299');

  const accent = normalizeHex(source.accent, isLight ? '#0284c7' : '#38bdf8');
  const accentForeground = normalizeHex(source.accent_foreground, isLight ? '#ffffff' : '#07131f');
  const solid = normalizeHex(source.solid, isLight ? '#0f172a' : '#e6edf5');
  const solidForeground = normalizeHex(source.solid_foreground, isLight ? '#f8fafc' : '#0c1017');

  const info = normalizeHex(source.ansi4, isLight ? '#2563eb' : '#60a5fa');
  const success = normalizeHex(source.done ?? source.ansi2, isLight ? '#15803d' : '#4ade80');
  const warning = normalizeHex(source.working ?? source.ansi3, isLight ? '#b45309' : '#fbbf24');
  const danger = normalizeHex(source.blocked ?? source.ansi1, isLight ? '#b91c1c' : '#f87171');

  const subtleAlpha = isLight ? '1f' : '29';
  const glowAlpha = isLight ? '33' : '47';

  const unknown = normalizeHex(source.unknown, isLight ? '#64748b' : '#b4bac9');
  const veil = applyAlphaHex(canvas, '80');
  const glass = applyAlphaHex(surface, 'bf');
  const plate = applyAlphaHex(surface, 'eb');
  const rule = applyAlphaHex(border, isLight ? '55' : '38');

  const colors: KitColorTokens = {
    canvas,
    veil,
    glass,
    plate,
    well: canvas,
    surface,
    raised,
    popover,
    hover,
    press: selected,
    selected,
    selectedHover: hover,
    selection,
    rule,
    edge: input,
    border,
    borderStrong: input,
    input,
    foreground,
    soft: muted,
    muted,
    dim,
    disabled: dim,
    unknown,
    accent,
    accentForeground,
    accentSubtle: applyAlphaHex(accent, subtleAlpha),
    accentGlow: applyAlphaHex(accent, glowAlpha),
    solid,
    solidForeground,
    focusRing: isLight ? '#0f172a' : '#fff7d8',
    focusSeparator: canvas,
    info,
    infoSubtle: applyAlphaHex(info, subtleAlpha),
    success,
    successSubtle: applyAlphaHex(success, subtleAlpha),
    warning,
    warningSubtle: applyAlphaHex(warning, subtleAlpha),
    danger,
    dangerSubtle: applyAlphaHex(danger, subtleAlpha),
    series1: info,
    series2: success,
    series3: warning,
    series4: normalizeHex(source.ansi5, isLight ? '#7c3aed' : '#c084fc'),
    series5: normalizeHex(source.ansi6, isLight ? '#0e7490' : '#22d3ee'),
    series6: danger,
    transparent: '#00000000',
  };

  const resolved: KitTokens = {
    appearance,
    colors,
    fontSize: KIT_FONT_SIZE,
    fontWeight: KIT_FONT_WEIGHT,
    lineHeight: KIT_LINE_HEIGHT,
    space: KIT_SPACE,
    radius: KIT_RADIUS,
    stroke: KIT_STROKE,
    control: KIT_CONTROL,
    density: KIT_DENSITY,
    opacity: KIT_OPACITY,
    motion: KIT_MOTION,
  };

  if (explicitTheme === undefined) {
    cachedSignature = signature;
    cachedResolved = resolved;
  }
  return resolved;
}

const AUDIT_CACHE = new WeakMap<KitTokens, KitTokenAudit>();

/**
 * Verifies that every color role on `tokens` is a valid GPUI hex color string.
 * Surfaced on screen in the kitchen sink so cross-platform host theme issues
 * are immediately visible. Memoized per `KitTokens` instance so diagnostic
 * headers never re-scan 49 color roles on repeat frames.
 */
export function auditKitTokens(tokens: KitTokens): KitTokenAudit {
  const cached = AUDIT_CACHE.get(tokens);
  if (cached !== undefined) {
    return cached;
  }
  const entries = Object.entries(tokens.colors);
  const invalidKeys: string[] = [];
  for (const [key, value] of entries) {
    if (typeof value !== 'string' || !HEX_COLOR_PATTERN.test(value)) {
      invalidKeys.push(key);
    }
  }
  const result: KitTokenAudit = {
    ok: invalidKeys.length === 0,
    colorCount: entries.length,
    invalidKeys,
  };
  AUDIT_CACHE.set(tokens, result);
  return result;
}

/** A fixed night palette for the scene, independent of the host's editor colors. */
export function simianSpaceTokens(): KitTokens {
  const t = resolveKitTokens({
    canvas: '#050D19',
    surface: '#0A1626',
    raised: '#172B3E',
    popover: '#0A1626',
    hover: '#203B50',
    selected: '#12495C',
    border: '#C3E4F0',
    input: '#7995A8',
    foreground: '#F4F0E6',
    muted: '#9BABB9',
    dim: '#9BABB9',
    accent: '#66E1F2',
    accent_foreground: '#050D19',
    ansi4: '#9CCBFF',
    done: '#85DCB0',
    working: '#FFD07A',
    blocked: '#FF908F',
  });
  const c = t.colors;
  return {
    ...t,
    colors: {
      ...c,
      canvas: c.glass,
      surface: c.plate,
      border: c.rule,
      press: '#10283A',
      selectedHover: '#18596A',
      soft: '#BCCBD5',
      disabled: '#84929F',
      series1: c.accent,
      series2: '#D6ACFF',
      series3: '#FFC786',
      series4: '#98DCBA',
    },
  };
}

function readHostTheme(): Readonly<Record<string, string | undefined>> {
  try {
    const raw = theme();
    if (typeof raw === 'object' && raw !== null) {
      return raw;
    }
  } catch {
    // Fall back to deterministic dark tokens if host theme bridge is unavailable.
  }
  return {};
}

function buildThemeSignature(source: Readonly<Record<string, string | undefined>>): string {
  return [
    source.canvas ?? '',
    source.background ?? '',
    source.surface ?? '',
    source.foreground ?? '',
    source.accent ?? '',
    source.solid ?? '',
    source.border ?? '',
    source.ansi1 ?? '',
    source.ansi2 ?? '',
    source.ansi3 ?? '',
    source.ansi4 ?? '',
  ].join('|');
}

function normalizeHex(candidate: string | undefined, fallback: Color): Color {
  if (typeof candidate !== 'string') return fallback;
  const trimmed = candidate.trim();
  if (HEX_COLOR_PATTERN.test(trimmed)) {
    return trimmed as Color;
  }
  const shortMatch = SHORT_HEX_PATTERN.exec(trimmed);
  if (shortMatch !== null) {
    const r = shortMatch[1] ?? '0';
    const g = shortMatch[2] ?? '0';
    const b = shortMatch[3] ?? '0';
    return `#${r}${r}${g}${g}${b}${b}` as Color;
  }
  return fallback;
}

function applyAlphaHex(color: Color, alphaHex: string): Color {
  const base = color.length >= 7 ? color.slice(0, 7) : color;
  return `${base}${alphaHex}` as Color;
}

function isLightHex(hex: Color): boolean {
  const clean = hex.slice(1, 7);
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.55;
}

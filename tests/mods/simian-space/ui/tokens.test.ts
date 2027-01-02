import { beforeEach, describe, expect, test } from 'bun:test';
import type { Color } from 'gpui-kit';
import { herdrMock, installKitStandin, resetHerdrMock } from '../kit-standin.ts';

await installKitStandin();

interface TokensModule {
  uiTokens: () => Record<string, string>;
  toneColor: (t: Record<string, string>, tone: string) => string;
  toneFillColor: (t: Record<string, string>, tone: string) => string;
  TEXT_SIZE: Readonly<Record<string, number>>;
  SPACE: Readonly<Record<string, number>>;
  RULE: Readonly<Record<string, number>>;
  RADIUS: Readonly<Record<string, number>>;
  CONTROL: Readonly<Record<string, number>>;
  ICON_SIZE: Readonly<Record<string, number>>;
  OPACITY: Readonly<Record<string, number>>;
}

const {
  CONTROL,
  ICON_SIZE,
  OPACITY,
  RADIUS,
  RULE,
  SPACE,
  TEXT_SIZE,
  toneColor,
  toneFillColor,
  uiTokens,
} = (await import('../../../../src/mods/simian-space/ui/tokens.ts')) as unknown as TokensModule;

const { contrastRatio } = await import('../../../../src/mods/simian-space/ui/tokens.ts');

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;

const EXPECTED_DEFAULT_COLORS: Record<string, string> = {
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
  cyan: '#38d9f5',
  cyanFill: '#38d9f522',
  cyanMuted: '#88e6f7',
  link: '#88e6f7',
  text: '#efe8d8',
  textMuted: '#d2c9ba',
  textDim: '#a5b1bf',
  barTrack: '#7191a64a',
  working: '#4cd49b',
  workingFill: '#4cd49b24',
  blocked: '#f2a93b',
  attentionBeacon: '#ff9976',
  blockedFill: '#f2a93b28',
  done: '#69a7ff',
  doneFill: '#69a7ff24',
  idle: '#8f98a8',
  error: '#e85c68',
  errorFill: '#e85c6828',
  decision: '#ffc072',
  decisionFill: '#ffc07224',
  cardFlag: '#ff96a8',
  cardFlagFill: '#ff96a824',
  discrepancy: '#e5abff',
  discrepancyFill: '#e5abff24',
  paused: '#bac5d6',
  pausedFill: '#bac5d622',
  eventInspection: '#a9befd',
  eventInspectionFill: '#a9befd24',
  familyHighlight: '#f5d26b',
  familyFill: '#f5d26b26',
  kindRefactor: '#a4d8c0',
  contextFull: '#ff9668',
  focusRing: '#fff7d8',
  focusSep: '#060913',
};

function expectStrictlyIncreasing(values: readonly number[]): void {
  for (let i = 1; i < values.length; i += 1) {
    const prev = values[i - 1];
    const curr = values[i];
    expect(prev).toBeDefined();
    expect(curr).toBeDefined();
    if (prev !== undefined && curr !== undefined) {
      expect(curr).toBeGreaterThan(prev);
    }
  }
}

function expectNonDecreasing(values: readonly number[]): void {
  for (let i = 1; i < values.length; i += 1) {
    const prev = values[i - 1];
    const curr = values[i];
    expect(prev).toBeDefined();
    expect(curr).toBeDefined();
    if (prev !== undefined && curr !== undefined) {
      expect(curr).toBeGreaterThanOrEqual(prev);
    }
  }
}

describe('uiTokens color tokens, caching, and fallbacks', () => {
  beforeEach(() => {
    resetHerdrMock();
  });

  test('lifts dark status inks of a light host theme', () => {
    herdrMock.theme = () => ({
      working: '#15803d',
      blocked: '#92400e',
      done: '#1d4ed8',
      ansi1: '#b91c1c',
    });
    const tokens = uiTokens();
    for (const role of ['working', 'blocked', 'done', 'error'] as const) {
      expect(contrastRatio((tokens[role] ?? '') as Color, '#121b2e')).toBeGreaterThanOrEqual(4.5);
      expect(tokens[`${role}Fill`]?.slice(0, 7)).toBe(tokens[role]);
    }
  });

  test('preserves all 54 default color tokens bit-for-bit', () => {
    herdrMock.theme = () => ({});
    expect(uiTokens()).toEqual(EXPECTED_DEFAULT_COLORS);
  });

  test('every exported color token is a valid 6-digit or 8-digit hex string', () => {
    herdrMock.theme = () => ({});
    const tokens = uiTokens();
    const entries = Object.entries(tokens);
    expect(entries).toHaveLength(54);
    for (const [name, value] of entries) {
      expect(typeof value, `${name} should be a string`).toBe('string');
      expect(HEX_COLOR_PATTERN.test(value), `${name}=${value} should be valid hex`).toBe(true);
    }
  });

  test('caches the token object while theme accent keys are unchanged and refreshes when any key changes', () => {
    herdrMock.theme = () => ({
      working: '#11aa55',
      blocked: '#ee9922',
      done: '#5599ff',
      ansi1: '#ff6677',
    });
    const first = uiTokens();
    const second = uiTokens();
    expect(second).toBe(first);
    expect(first.working).toBe('#11aa55');
    expect(first.workingFill).toBe('#11aa5524');
    expect(first.blocked).toBe('#ee9922');
    expect(first.blockedFill).toBe('#ee992228');
    expect(first.done).toBe('#5599ff');
    expect(first.doneFill).toBe('#5599ff24');
    expect(first.error).toBe('#ff6677');
    expect(first.errorFill).toBe('#ff667728');

    herdrMock.theme = () => ({
      working: '#22bb66',
      blocked: '#ee9922',
      done: '#5599ff',
      ansi1: '#ff6677',
    });
    const updated = uiTokens();
    expect(updated).not.toBe(first);
    expect(updated.working).toBe('#22bb66');
    expect(updated.workingFill).toBe('#22bb6624');
  });

  test('falls back to defaults for missing or malformed host theme colors and strips existing alpha before applying fill alpha', () => {
    herdrMock.theme = () => ({
      working: '#123',
      blocked: 'amber',
      done: '#4488ccff',
      ansi1: '',
    });
    const tokens = uiTokens();
    expect(tokens.working).toBe('#4cd49b');
    expect(tokens.workingFill).toBe('#4cd49b24');
    expect(tokens.blocked).toBe('#f2a93b');
    expect(tokens.blockedFill).toBe('#f2a93b28');
    expect(tokens.done).toBe('#4488ccff');
    expect(tokens.doneFill).toBe('#4488cc24');
    expect(tokens.error).toBe('#e85c68');
    expect(tokens.errorFill).toBe('#e85c6828');
  });
});

describe('TEXT_SIZE typography scale', () => {
  test('is strictly monotonic and preserves all 20 exact pixel sizes without rounding', () => {
    const values = Object.values(TEXT_SIZE);
    expect(values).toHaveLength(20);
    expectStrictlyIncreasing(values);
    expect(values).toEqual([
      8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 16, 17, 18, 19, 20, 21, 22,
    ]);
  });

  test('maps semantic typography roles to their exact pixel values', () => {
    expect(TEXT_SIZE).toEqual({
      nano: 8.5,
      tiny: 9,
      micro: 9.5,
      mini: 10,
      tag: 10.5,
      caption: 11,
      compact: 11.5,
      body: 12,
      bodyLg: 12.5,
      lead: 13,
      leadLg: 13.5,
      subhead: 14,
      titleXs: 15,
      titleSm: 16,
      title: 17,
      titleMd: 18,
      titleLg: 19,
      displaySm: 20,
      display: 21,
      displayLg: 22,
    });
  });
});

describe('SPACE spacing scale', () => {
  test('is strictly monotonic and covers all 19 spacing steps without rounding', () => {
    const values = Object.values(SPACE);
    expect(values).toHaveLength(19);
    expectStrictlyIncreasing(values);
    expect(values).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28]);
  });

  test('each sN key matches its numeric pixel value exactly', () => {
    for (const [key, value] of Object.entries(SPACE)) {
      expect(key).toBe(`s${value}`);
    }
  });
});

describe('RULE, RADIUS, CONTROL, ICON_SIZE, and OPACITY metrics', () => {
  test('RULE defines exact hairline, separator, medium, accent, focus-frame, and strong stroke widths', () => {
    expect(RULE).toEqual({
      hairline: 1,
      focusSep: 1,
      medium: 1.5,
      accent: 2,
      focusFrame: 2,
      strong: 2,
    });
  });

  test('RADIUS is strictly monotonic and preserves exact square and circular radii', () => {
    const values = Object.values(RADIUS);
    expectStrictlyIncreasing(values);
    expect(RADIUS).toEqual({
      none: 0,
      swatch: 2,
      dot: 3,
      indicatorSm: 7,
      thumb: 9,
      indicator: 12,
      ringPreview: 43,
    });
  });

  test('CONTROL is non-decreasing and preserves exact control, bar, and indicator dimensions', () => {
    const values = Object.values(CONTROL);
    expectNonDecreasing(values);
    expect(CONTROL).toEqual({
      meterBarCompactH: 4,
      meterBarH: 5,
      dotSize: 6,
      swatchSize: 7,
      alertBadgeSmSize: 14,
      glyphSlotW: 16,
      glyphSlotH: 18,
      unreadDiscSize: 18,
      chipH: 20,
      alertBadgeSize: 22,
      buttonSmH: 26,
      buttonH: 28,
      iconButtonSize: 28,
      rowCompactH: 29,
      smallMapBarH: 30,
      focusHintH: 30,
      actionButtonH: 30,
      actionButtonIconH: 32,
      dialogCloseSize: 32,
      inputH: 34,
      dialogRowH: 36,
      dialogLogoSize: 36,
      bottomBarH: 40,
      topBarH: 46,
      headerH: 64,
      dialogSignatureMinH: 64,
      dialogMaxW: 360,
    });
  });

  test('ICON_SIZE is strictly monotonic and covers all five SVG icon sizes', () => {
    const values = Object.values(ICON_SIZE);
    expectStrictlyIncreasing(values);
    expect(ICON_SIZE).toEqual({
      xs: 13,
      sm: 14,
      md: 15,
      lg: 16,
      xl: 18,
    });
  });

  test('OPACITY stays within (0, 1], is non-decreasing, and preserves all exact opacity values', () => {
    const values = Object.values(OPACITY);
    expectNonDecreasing(values);
    for (const value of values) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(OPACITY).toEqual({
      dimmedChip: 0.28,
      dimmed: 0.32,
      emphasisQuiet: 0.34,
      ringIdle: 0.36,
      disabled: 0.4,
      mutedRow: 0.42,
      disabledIcon: 0.45,
      quietCard: 0.48,
      emphasisLow: 0.5,
      quietTile: 0.54,
      disabledText: 0.55,
      emphasisReadable: 0.6,
      ringSubtle: 0.65,
      caliperCue: 0.7,
      ringActive: 0.77,
      ringFront: 0.85,
      ringLegendFront: 0.9,
      full: 1,
    });
  });
});

describe('toneColor and toneFillColor semantic resolvers', () => {
  test('resolves every semantic foreground tone to its exact color token', () => {
    herdrMock.theme = () => ({});
    const tokens = uiTokens();
    const expected: Record<string, string> = {
      working: tokens.working ?? '',
      blocked: tokens.blocked ?? '',
      done: tokens.done ?? '',
      idle: tokens.idle ?? '',
      error: tokens.error ?? '',
      muted: tokens.textMuted ?? '',
      dim: tokens.textDim ?? '',
      cyan: tokens.cyan ?? '',
      link: tokens.link ?? '',
      decision: tokens.decision ?? '',
      cardFlag: tokens.cardFlag ?? '',
      discrepancy: tokens.discrepancy ?? '',
      paused: tokens.paused ?? '',
      eventInspection: tokens.eventInspection ?? '',
      family: tokens.familyHighlight ?? '',
      kindRefactor: tokens.kindRefactor ?? '',
      contextFull: tokens.contextFull ?? '',
    };
    for (const [tone, color] of Object.entries(expected)) {
      expect(toneColor(tokens, tone)).toBe(color);
    }
  });

  test('resolves every semantic fill tone to its exact fill token', () => {
    herdrMock.theme = () => ({});
    const tokens = uiTokens();
    const expected: Record<string, string> = {
      working: tokens.workingFill ?? '',
      blocked: tokens.blockedFill ?? '',
      done: tokens.doneFill ?? '',
      error: tokens.errorFill ?? '',
      card: tokens.cardBg ?? '',
    };
    for (const [tone, fill] of Object.entries(expected)) {
      expect(toneFillColor(tokens, tone)).toBe(fill);
    }
  });
});

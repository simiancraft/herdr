/**
 * Neutral default skin rules for the `trend-chart` component.
 *
 * Dresses the words around the lines and nothing behind them: there is no
 * plate, so whatever the caller puts the chart on stays visible.
 */

import type { ComponentSkinParts } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `trend-chart`. */
export function buildNeutralTrendChartSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
  };
  const name = {
    base: { height: t.lineHeight.sm, gap: t.space.s8, alignItems: 'center' as const },
    variants: {
      column: { justifyContent: 'between' as const },
      before: { justifyContent: 'end' as const },
      around: { gap: t.space.s0 },
      legend: { gap: t.space.s5 },
    },
  };
  return {
    root: {
      base: { gap: t.space.s8, flexShrink: t.space.s0 },
    },
    plotFrame: {
      base: { position: 'relative', radius: t.radius.xs },
      states: { focused: { focusRing } },
    },
    lineName: {
      ...name,
      base: {
        ...name.base,
        radius: t.radius.xs,
        cursor: 'pointer',
        hover: { bg: t.colors.hover },
      },
      states: { focused: { focusRing } },
    },
    lineText: name,
    nameLabel: {
      base: {
        minWidth: t.space.s0,
        flexShrink: t.space.s1,
        truncate: 'end',
        fontFamily: READOUT_FONT,
        fontWeight: t.fontWeight.regular,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      variants: {
        strong: { fontWeight: t.fontWeight.semibold },
        normal: { fontWeight: t.fontWeight.regular },
        faint: { textColor: t.colors.muted },
      },
    },
    endValue: {
      base: {
        flexShrink: t.space.s0,
        fontFamily: READOUT_FONT,
        fontWeight: t.fontWeight.semibold,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      variants: {
        strong: { textSize: t.fontSize.lg },
        normal: { textColor: t.colors.foreground },
        faint: { fontWeight: t.fontWeight.regular, textColor: t.colors.muted },
      },
    },
    legend: {
      base: { width: 'full', gap: t.space.s12, alignItems: 'center' },
    },
    gapLabel: {
      base: {
        height: t.lineHeight.md,
        alignItems: 'center',
        justifyContent: 'center',
        radius: t.radius.xs,
        bg: t.colors.well,
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
    },
    guide: {
      base: { width: t.stroke.hairline, bg: t.colors.soft },
      variants: { held: { width: t.stroke.strong, bg: t.colors.accent } },
    },
    event: {},
    empty: {
      base: {
        width: 'full',
        padding: t.space.s16,
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
    },
  };
}

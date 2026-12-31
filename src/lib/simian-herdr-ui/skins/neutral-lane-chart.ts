/**
 * Neutral default skin rules for the `lane-chart` component.
 *
 * Frames the axis row, each lane with its head, track, and tail, the box around the stretch
 * or mark being read, the readout above it, and the legend, using `KitTokens` exclusively.
 */

import type { ComponentSkinParts } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `lane-chart`. */
export function buildNeutralLaneChartSkin(t: KitTokens): ComponentSkinParts {
  const caption = {
    fontFamily: READOUT_FONT,
    textSize: t.fontSize.xs,
    lineHeight: t.lineHeight.tight,
  };
  const block = {
    flexShrink: t.space.s0,
    minWidth: t.space.s0,
    justifyContent: 'center' as const,
    padding: { x: t.space.s8 },
    gap: t.space.s1,
    overflowHidden: true,
  };
  return {
    root: { base: { flexShrink: t.space.s0 } },
    axis: {
      base: {
        ...caption,
        flexShrink: t.space.s0,
        alignItems: 'stretch',
        textColor: t.colors.muted,
      },
    },
    axisHead: { base: { ...block, textColor: t.colors.muted } },
    tick: {
      base: {
        position: 'absolute',
        inset: { top: t.space.s0, bottom: t.space.s0 },
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
      },
      states: { active: { textColor: t.colors.accent } },
    },
    lane: {
      base: {
        position: 'relative',
        flexShrink: t.space.s0,
        alignItems: 'stretch',
        cursor: 'pointer',
        radius: t.radius.xs,
        hover: { bg: t.colors.hover },
      },
      states: {
        highlighted: { bg: t.colors.dangerSubtle, hover: { bg: t.colors.dangerSubtle } },
        selected: {
          bg: t.colors.selected,
          edgeRules: { left: { width: t.stroke.strong, color: t.colors.accent } },
        },
        focused: {
          focusRing: {
            frameColor: t.colors.focusRing,
            frameWidth: t.stroke.focusFrame,
            separatorColor: t.colors.focusSeparator,
            separatorWidth: t.stroke.focusSeparator,
          },
        },
      },
    },
    head: { base: block },
    track: { base: { position: 'relative', flexShrink: t.space.s0 } },
    tail: { base: block },
    cursor: {
      base: {
        position: 'absolute',
        inset: { top: t.space.s0 },
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.foreground,
      },
    },
    readout: {
      base: {
        ...caption,
        position: 'absolute',
        alignItems: 'center',
        padding: { x: t.space.s6, y: t.space.s2 },
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.borderStrong,
        radius: t.radius.xs,
        textColor: t.colors.foreground,
      },
    },
    legend: { base: { width: 'full', padding: { x: t.space.s8 } } },
    legendItem: {
      base: {
        ...caption,
        flexShrink: t.space.s0,
        height: t.lineHeight.title,
        alignItems: 'center',
        gap: t.space.s6,
        textColor: t.colors.soft,
      },
    },
  };
}

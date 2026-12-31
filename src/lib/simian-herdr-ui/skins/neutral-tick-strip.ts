/**
 * Neutral default skin rules for the `tick-strip` component: a quiet name at
 * the left, bare ticks without a plate behind them, and a small plate for the
 * tick being read.
 */

import type { ComponentSkinParts } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `tick-strip`. */
export function buildNeutralTickStripSkin(t: KitTokens): ComponentSkinParts {
  const word = {
    minWidth: t.space.s0,
    truncate: 'end' as const,
    fontFamily: READOUT_FONT,
    textColor: t.colors.soft,
    textSize: t.fontSize.xs,
    lineHeight: t.lineHeight.sm,
  };
  return {
    root: {
      base: { gap: t.space.s16, alignItems: 'center', flexShrink: t.space.s0 },
    },
    label: {
      base: { gap: t.space.s12, alignItems: 'center', flexShrink: t.space.s0 },
    },
    name: {
      base: {
        ...word,
        flexShrink: t.space.s0,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.semibold,
      },
    },
    note: { base: word },
    strip: {
      base: { position: 'relative', radius: t.radius.xs, flexShrink: t.space.s0 },
      states: {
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
    count: {
      base: {
        fontFamily: READOUT_FONT,
        textColor: t.colors.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.fontSize.xs,
      },
    },
    reading: {
      base: {
        padding: { x: t.space.s6 },
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.xs,
        bg: t.colors.popover,
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: READOUT_FONT,
        textColor: t.colors.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.md,
      },
    },
    empty: { base: word },
  };
}

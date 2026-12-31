/**
 * Neutral default skin rules for the `stat` component: one large number, and
 * smaller words that stay on its base line.
 */

import type { ComponentSkinParts } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

const VALUE_SIZE = 32;
const VALUE_LINE = 36;

/** Builds the neutral skin part map for `stat`. */
export function buildNeutralStatSkin(t: KitTokens): ComponentSkinParts {
  const small = {
    fontFamily: READOUT_FONT,
    textColor: t.colors.soft,
    textSize: t.fontSize.xs,
    lineHeight: t.lineHeight.sm,
  };
  /** Lifts words of ordinary size from the bottom of the row to the base line of the number. */
  const onBaseLine = { padding: { bottom: t.space.s2 } };
  return {
    root: {
      base: { width: 'full', gap: t.space.s4 },
    },
    headline: {
      base: {
        width: 'full',
        gap: t.space.s12,
        alignItems: 'end',
        justifyContent: 'between',
      },
    },
    valueGroup: {
      base: { gap: t.space.s10, alignItems: 'end', flexShrink: t.space.s0 },
    },
    value: {
      base: {
        fontFamily: READOUT_FONT,
        fontWeight: t.fontWeight.semibold,
        textColor: t.colors.foreground,
        textSize: VALUE_SIZE,
        lineHeight: VALUE_LINE,
      },
    },
    unit: {
      base: { ...small, ...onBaseLine, textSize: t.fontSize.sm },
    },
    comparison: {
      base: {
        ...small,
        ...onBaseLine,
        gap: t.space.s6,
        alignItems: 'center',
        flexShrink: t.space.s0,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.semibold,
      },
      tones: {
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        neutral: { textColor: t.colors.soft },
      },
    },
    mark: {
      base: {
        fontFamily: READOUT_FONT,
        fontWeight: t.fontWeight.bold,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
    },
    note: { base: small },
    missing: {
      base: {
        ...small,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
    },
  };
}

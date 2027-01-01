/**
 * Neutral default skin rules for the `moment-rows` component: quiet names above
 * bare lines, counts beside the marks, and a thin guide at the place being read.
 */

import type { ComponentSkinParts } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `moment-rows`. */
export function buildNeutralMomentRowsSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: { base: { flexShrink: t.space.s0 } },
    plot: {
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
    rowLabel: {
      base: {
        truncate: 'end',
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
    },
    count: {
      base: {
        fontFamily: READOUT_FONT,
        textColor: t.colors.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
    },
    guide: { base: { width: t.stroke.hairline, bg: t.colors.soft } },
  };
}

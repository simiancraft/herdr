/**
 * Neutral default skin rules for the `range-strip` component: a bare line with
 * a hairline below it, and a frame in the accent color around the chosen part.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part map for `range-strip`. */
export function buildNeutralRangeStripSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: { base: { flexShrink: t.space.s0 } },
    strip: {
      base: {
        position: 'relative',
        radius: t.radius.xs,
        flexShrink: t.space.s0,
        cursor: 'pointer',
      },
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
    frame: {
      base: {
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.accent,
        radius: t.radius.xs,
      },
    },
  };
}

/**
 * Neutral default skin rules for the `viewport` 2D pan and zoom canvas component.
 *
 * Styles the outer frame, toolbar strip, monospace coordinate and zoom HUD,
 * clipped interactive stage, and projected spatial items using `KitTokens`
 * exclusively.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `viewport`. */
export function buildNeutralViewportSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
  };

  return {
    root: {
      base: {
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        overflowHidden: true,
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    toolbar: {
      base: {
        width: 'full',
        padding: { x: t.space.s8, y: t.space.s6 },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          padding: { x: t.space.s6, y: t.space.s4 },
          gap: t.space.s4,
        },
        regular: {
          padding: { x: t.space.s8, y: t.space.s6 },
          gap: t.space.s6,
        },
      },
    },
    hud: {
      base: {
        padding: { x: t.space.s6, y: t.space.s2 },
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.xs,
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
      densities: {
        compact: {
          padding: { x: t.space.s4, y: t.space.s1 },
          textSize: t.fontSize.nano,
        },
        regular: {
          padding: { x: t.space.s6, y: t.space.s2 },
          textSize: t.fontSize.xs,
        },
      },
    },
    stage: {
      base: {
        position: 'relative',
        overflowHidden: true,
        bg: t.colors.well,
        cursor: 'pointer',
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          cursor: 'not-allowed',
        },
      },
    },
    item: {
      base: {
        position: 'absolute',
        alignItems: 'center',
        gap: t.space.s4,
        padding: { x: t.space.s8, y: t.space.s4 },
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.borderStrong,
        },
      },
      densities: {
        compact: {
          padding: { x: t.space.s6, y: t.space.s2 },
          gap: t.space.s3,
          textSize: t.fontSize.nano,
        },
        regular: {
          padding: { x: t.space.s8, y: t.space.s4 },
          gap: t.space.s4,
          textSize: t.fontSize.xs,
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          borderWidth: t.stroke.strong,
          borderColor: t.colors.accent,
          textColor: t.colors.foreground,
        },
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
  };
}

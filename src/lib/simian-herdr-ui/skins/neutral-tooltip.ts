/**
 * Neutral default skin rules for the `tooltip` component.
 *
 * Uses `KitTokens` for a plate fill with a 1px edge outline, compact/regular
 * padding (6/8) and maximum width (280/320), control ink typography (12/16
 * medium), a 6px gap from the owner across all four placements, and a reserved
 * warm focus frame on interactive anchors.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const TOOLTIP_MAX_WIDTH_COMPACT = 280;
const TOOLTIP_MAX_WIDTH_REGULAR = 320;

/**
 * Builds the neutral skin part table for `tooltip`.
 */
export function buildNeutralTooltipSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };

  return {
    root: {
      base: {
        position: 'relative',
        alignItems: 'center',
      },
    },
    anchor: {
      base: {
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    surface: {
      base: {
        position: 'absolute',
        maxWidth: TOOLTIP_MAX_WIDTH_REGULAR,
        padding: t.space.s8,
        gap: t.space.s0,
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.none,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'default',
      },
      densities: {
        compact: {
          maxWidth: TOOLTIP_MAX_WIDTH_COMPACT,
          padding: t.space.s6,
        },
        regular: {
          maxWidth: TOOLTIP_MAX_WIDTH_REGULAR,
          padding: t.space.s8,
        },
      },
      variants: {
        top: {
          inset: { left: t.space.s0 },
          margin: { bottom: t.space.s6 },
        },
        bottom: {
          inset: { left: t.space.s0 },
          margin: { top: t.space.s6 },
        },
        left: {
          inset: { top: t.space.s0 },
          margin: { right: t.space.s6 },
        },
        right: {
          inset: { top: t.space.s0 },
          margin: { left: t.space.s6 },
        },
      },
    },
  };
}

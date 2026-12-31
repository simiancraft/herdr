/**
 * Neutral skin definition for the `badge` component.
 *
 * Uses `KitTokens` exclusively: flat plate fill with 2px vertical and 6px
 * horizontal padding, caption typography, semantic tone limited to the 12px
 * leading symbol with a 4px gap, reserved count width for live updates, and
 * readable disabled and unknown values without fading containers.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral `ComponentSkinParts` table for `badge`. */
export function buildNeutralBadgeSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        minHeight: t.space.s20,
        padding: { x: t.space.s6, y: t.space.s2 },
        gap: t.space.s4,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.plate,
        radius: t.radius.none,
        textColor: t.colors.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: {
        compact: {
          minHeight: t.space.s20,
          padding: { x: t.space.s6, y: t.space.s2 },
          gap: t.space.s4,
        },
        regular: {
          minHeight: t.space.s24,
          padding: { x: t.space.s6, y: t.space.s2 },
          gap: t.space.s4,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.foreground,
        },
      },
    },
    symbol: {
      base: {
        width: t.control.iconXs,
        height: t.control.iconXs,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
        textColor: t.colors.soft,
      },
      variants: {
        default: {},
        unknown: {
          textColor: t.colors.unknown,
        },
      },
      tones: {
        neutral: { textColor: t.colors.soft },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
      compound: {
        'unknown:neutral': {
          textColor: t.colors.unknown,
        },
      },
    },
    count: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
        textColor: t.colors.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      variants: {
        reserved: {
          minWidth: t.space.s24,
        },
        unreserved: {},
        'unknown-reserved': {
          minWidth: t.space.s24,
          textColor: t.colors.unknown,
        },
        'unknown-unreserved': {
          textColor: t.colors.unknown,
        },
        unknown: {
          textColor: t.colors.unknown,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.foreground,
        },
      },
    },
    spinner: {
      base: {
        width: t.control.iconXs,
        height: t.control.iconXs,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textSize: t.fontSize.xs,
        textColor: t.colors.soft,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          size: t.control.iconXs,
          color: t.colors.soft,
        },
      },
    },
  };
}

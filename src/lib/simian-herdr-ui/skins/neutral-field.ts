/**
 * Neutral default skin rules for the `field` component.
 *
 * Uses `KitTokens` exclusively: vertical stack spacing (4px regular, 2px compact),
 * baseline-friendly header row with right-aligned muted metadata, soft wrapping
 * help captions, danger-toned validation messages, and disabled ink inheritance
 * without container opacity fade.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `field`. */
export function buildNeutralFieldSkin(t: KitTokens): ComponentSkinParts {
  const captionDensities = {
    compact: { textSize: t.fontSize.xs, lineHeight: t.lineHeight.tight },
    regular: { textSize: t.fontSize.xs, lineHeight: t.lineHeight.sm },
  };

  return {
    root: {
      base: {
        width: 'full',
        gap: t.space.s4,
      },
      densities: {
        compact: {
          gap: t.space.s2,
        },
        regular: {
          gap: t.space.s4,
        },
      },
    },
    header: {
      base: {
        width: 'full',
        alignItems: 'start',
        justifyContent: 'between',
        gap: t.space.s8,
      },
      densities: {
        compact: {
          gap: t.space.s6,
        },
        regular: {
          gap: t.space.s8,
        },
      },
    },
    meta: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        gap: t.space.s6,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: captionDensities,
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    control: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
      },
    },
    help: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: captionDensities,
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    error: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        alignItems: 'start',
        gap: t.space.s4,
        textColor: t.colors.danger,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: captionDensities,
      tones: {
        danger: {
          textColor: t.colors.danger,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
  };
}

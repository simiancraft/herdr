/**
 * Neutral default skin rules for the `label` component.
 *
 * Uses `KitTokens` exclusively: soft control ink for captions, foreground ink
 * separated by a 4px gap for required marks, 4px regular and 2px compact bottom
 * spacing, disabled ink inherited on text parts without container opacity fade,
 * and reduced-motion-safe pending indicators.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `label`. */
export function buildNeutralLabelSkin(t: KitTokens): ComponentSkinParts {
  const typographySizes = {
    xs: { textSize: t.fontSize.xs, lineHeight: t.lineHeight.tight },
    sm: { textSize: t.fontSize.xs, lineHeight: t.lineHeight.sm },
    md: { textSize: t.fontSize.sm, lineHeight: t.lineHeight.sm },
    lg: { textSize: t.fontSize.md, lineHeight: t.lineHeight.body },
  };
  const typographyDensities = {
    compact: { textSize: t.fontSize.xs, lineHeight: t.lineHeight.sm },
    regular: { textSize: t.fontSize.sm, lineHeight: t.lineHeight.sm },
  };

  return {
    root: {
      base: {
        width: 'full',
        alignItems: 'start',
        gap: t.space.s4,
        padding: { bottom: t.space.s4 },
      },
      densities: {
        compact: {
          gap: t.space.s4,
          padding: { bottom: t.space.s2 },
        },
        regular: {
          gap: t.space.s4,
          padding: { bottom: t.space.s4 },
        },
      },
    },
    caption: {
      base: {
        minWidth: t.space.s0,
        flexShrink: t.space.s1,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: typographyDensities,
      sizes: typographySizes,
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    required: {
      base: {
        flexShrink: t.space.s0,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: typographyDensities,
      sizes: typographySizes,
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
          pendingIndicator: {
            frameMs: t.motion.spinnerFrameMs,
            staticMark: '…',
            color: t.colors.disabled,
          },
        },
      },
    },
  };
}

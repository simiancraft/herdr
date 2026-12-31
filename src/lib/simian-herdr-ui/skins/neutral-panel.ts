/**
 * Neutral default skin rules for the `panel` component.
 *
 * Uses `KitTokens` exclusively: a translucent glass shell for docked panels,
 * opaque surface backing with a crisp edge and elevation for overlay panels
 * above bright backdrops, a plate header band with 17px foreground heading ink,
 * right-aligned non-focusable utilities, density-aware 10/12 insets with a
 * 16px body section gap, and a visually attached footer with a 1px top rule.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `panel`. */
export function buildNeutralPanelSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        width: 'full',
        bg: t.colors.glass,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.sm,
        overflowHidden: true,
      },
      variants: {
        docked: {
          bg: t.colors.glass,
          borderColor: t.colors.rule,
          shadow: 'none',
        },
        overlay: {
          bg: t.colors.surface,
          borderColor: t.colors.edge,
          shadow: 'md',
        },
      },
      states: {
        selected: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
        },
      },
    },
    header: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        },
      },
      variants: {
        overlay: {
          bg: t.colors.plate,
          borderColor: t.colors.edge,
        },
      },
    },
    heading: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        truncate: 'end',
        textColor: t.colors.foreground,
        textSize: t.fontSize.xl,
        lineHeight: t.lineHeight.heading,
        fontWeight: t.fontWeight.medium,
      },
    },
    utilities: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
        gap: t.space.s6,
      },
      densities: {
        compact: {
          gap: t.space.s4,
        },
        regular: {
          gap: t.space.s6,
        },
      },
    },
    body: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        gap: t.space.s16,
        bg: t.colors.transparent,
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s10 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        },
      },
      variants: {
        overlay: {
          bg: t.colors.surface,
        },
      },
    },
    footer: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.plate,
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        },
      },
      variants: {
        overlay: {
          bg: t.colors.surface,
          borderColor: t.colors.edge,
        },
      },
    },
  };
}

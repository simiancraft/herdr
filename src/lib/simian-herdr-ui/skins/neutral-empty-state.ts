/**
 * Neutral default skin rules for the `empty-state` component.
 *
 * Keeps the container transparent so surrounding scene content stays visible,
 * centers a short heading and soft reason with a 6px gap, and separates the
 * optional recovery action by 12px (6px root gap plus 6px top margin).
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `empty-state`. */
export function buildNeutralEmptyStateSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        width: 'full',
        alignItems: 'center',
        justifyContent: 'center',
        gap: t.space.s6,
        padding: { x: t.space.s20, y: t.space.s24 },
        bg: t.colors.transparent,
        textColor: t.colors.foreground,
      },
      densities: {
        compact: {
          padding: { x: t.space.s12, y: t.space.s16 },
        },
        regular: {
          padding: { x: t.space.s20, y: t.space.s24 },
        },
      },
      variants: {
        empty: {},
        filtered: {},
        unavailable: {},
      },
    },
    heading: {
      base: {
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
        },
        regular: {
          textSize: t.fontSize.title,
          lineHeight: t.lineHeight.title,
        },
      },
      tones: {
        neutral: { textColor: t.colors.foreground },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
    },
    reason: {
      base: {
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
      },
      densities: {
        compact: {
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        regular: {
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
        },
      },
    },
    action: {
      base: {
        alignItems: 'center',
        justifyContent: 'center',
        margin: { top: t.space.s6 },
        gap: t.space.s8,
      },
    },
  };
}

/**
 * Neutral default skin for `skeleton`.
 *
 * Uses static rule-filled geometry bands on a plate surface with zero shimmer,
 * reserving identical row height between loading and loaded states so
 * neighboring controls never shift.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `skeleton` part. */
export function buildNeutralSkeletonSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        width: 'full',
        height: t.density.regular.rowH + t.space.s8,
        padding: { x: t.space.s10, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          height: t.density.compact.rowH + t.space.s6,
          padding: { x: t.space.s8, y: t.space.s4 },
          gap: t.space.s6,
        },
        regular: {
          height: t.density.regular.rowH + t.space.s8,
          padding: { x: t.space.s10, y: t.space.s6 },
          gap: t.space.s8,
        },
      },
      variants: {
        row: {},
        card: {
          height: t.density.regular.rowH + t.space.s20,
          padding: { x: t.space.s12, y: t.space.s10 },
        },
      },
    },
    image: {
      base: {
        width: t.density.regular.discSize,
        height: t.density.regular.discSize,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.xs,
        flexShrink: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
      },
      densities: {
        compact: {
          width: t.density.compact.discSize,
          height: t.density.compact.discSize,
        },
        regular: {
          width: t.density.regular.discSize,
          height: t.density.regular.discSize,
        },
      },
      states: {
        busy: {
          bg: t.colors.rule,
          borderColor: t.colors.transparent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    title: {
      base: {
        minHeight: t.lineHeight.tight,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.medium,
        truncate: true,
      },
      states: {
        busy: {
          width: t.space.s32 + t.space.s32 + t.space.s32 + t.space.s24,
          height: t.space.s12,
          bg: t.colors.rule,
          radius: t.radius.xs,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    value: {
      base: {
        minHeight: t.lineHeight.tight,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
        truncate: true,
      },
      states: {
        busy: {
          width: t.space.s32 + t.space.s32 + t.space.s8,
          height: t.space.s8,
          bg: t.colors.rule,
          radius: t.radius.xs,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    empty: {
      base: {
        textColor: t.colors.dim,
        textSize: t.fontSize.sm,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
  };
}

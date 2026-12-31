/**
 * Neutral default skin rules for `avatar`.
 *
 * Renders a square 20/24 frame on `well` by compact or regular density,
 * optional pill radius for circle variants, a centered title initial fallback,
 * a 10/12 bottom-end status mark with a 1px `well` keyline, and a dimmed
 * `unknown` treatment for unavailable subjects.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral baseline `ComponentSkinParts` for `avatar`. */
export function buildNeutralAvatarSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        position: 'relative',
        width: t.density.regular.discSize,
        height: t.density.regular.discSize,
        minWidth: t.density.regular.discSize,
        minHeight: t.density.regular.discSize,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.none,
      },
      densities: {
        compact: {
          width: t.density.compact.discSize,
          height: t.density.compact.discSize,
          minWidth: t.density.compact.discSize,
          minHeight: t.density.compact.discSize,
        },
        regular: {
          width: t.density.regular.discSize,
          height: t.density.regular.discSize,
          minWidth: t.density.regular.discSize,
          minHeight: t.density.regular.discSize,
        },
      },
      sizes: {
        xs: {
          width: t.space.s16,
          height: t.space.s16,
          minWidth: t.space.s16,
          minHeight: t.space.s16,
        },
        sm: {
          width: t.space.s20,
          height: t.space.s20,
          minWidth: t.space.s20,
          minHeight: t.space.s20,
        },
        md: {
          width: t.space.s24,
          height: t.space.s24,
          minWidth: t.space.s24,
          minHeight: t.space.s24,
        },
        lg: {
          width: t.space.s32,
          height: t.space.s32,
          minWidth: t.space.s32,
          minHeight: t.space.s32,
        },
      },
      variants: {
        square: {
          radius: t.radius.none,
        },
        circle: {
          radius: t.radius.pill,
        },
      },
      states: {
        disabled: {
          borderColor: t.colors.unknown,
          opacity: t.opacity.muted,
        },
      },
    },
    image: {
      base: {
        width: 'full',
        height: 'full',
        alignItems: 'center',
        justifyContent: 'center',
        overflowHidden: true,
        radius: t.radius.none,
      },
      variants: {
        square: {
          radius: t.radius.none,
        },
        circle: {
          radius: t.radius.pill,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    fallback: {
      base: {
        width: 'full',
        height: 'full',
        alignItems: 'center',
        justifyContent: 'center',
        overflowHidden: true,
        radius: t.radius.none,
        textColor: t.colors.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.tight,
        },
        regular: {
          textSize: t.fontSize.title,
          lineHeight: t.lineHeight.sm,
        },
      },
      sizes: {
        xs: {
          textSize: t.fontSize.nano,
          lineHeight: t.lineHeight.tight,
        },
        sm: {
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.tight,
        },
        md: {
          textSize: t.fontSize.title,
          lineHeight: t.lineHeight.sm,
        },
        lg: {
          textSize: t.fontSize.xl,
          lineHeight: t.lineHeight.title,
        },
      },
      variants: {
        square: {
          radius: t.radius.none,
        },
        circle: {
          radius: t.radius.pill,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.unknown,
        },
      },
    },
    mark: {
      base: {
        position: 'absolute',
        inset: { right: t.space.s0, bottom: t.space.s0 },
        width: t.space.s12,
        height: t.space.s12,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.unknown,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.well,
        radius: t.radius.pill,
        textColor: t.colors.well,
        textSize: t.fontSize.nano,
        fontWeight: t.fontWeight.bold,
      },
      densities: {
        compact: {
          width: t.space.s10,
          height: t.space.s10,
        },
        regular: {
          width: t.space.s12,
          height: t.space.s12,
        },
      },
      sizes: {
        xs: {
          width: t.space.s8,
          height: t.space.s8,
        },
        sm: {
          width: t.space.s10,
          height: t.space.s10,
        },
        md: {
          width: t.space.s12,
          height: t.space.s12,
        },
        lg: {
          width: t.space.s14,
          height: t.space.s14,
        },
      },
      tones: {
        neutral: {
          bg: t.colors.unknown,
          textColor: t.colors.well,
        },
        accent: {
          bg: t.colors.accent,
          textColor: t.colors.accentForeground,
        },
        info: {
          bg: t.colors.info,
          textColor: t.colors.accentForeground,
        },
        success: {
          bg: t.colors.success,
          textColor: t.colors.accentForeground,
        },
        warning: {
          bg: t.colors.warning,
          textColor: t.colors.accentForeground,
        },
        danger: {
          bg: t.colors.danger,
          textColor: t.colors.accentForeground,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.muted,
        },
      },
    },
  };
}

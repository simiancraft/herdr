import type { KitTokens } from './tokens.ts';

/** How each kind and tone of button looks, on a button itself and on one that opens a menu. */
export function neutralButtonKinds(t: KitTokens) {
  return {
    variants: {
      default: {
        bg: t.colors.raised,
        borderColor: t.colors.border,
        textColor: t.colors.foreground,
      },
      solid: {
        bg: t.colors.solid,
        borderColor: t.colors.solid,
        textColor: t.colors.solidForeground,
        hover: {
          opacity: t.opacity.hover,
        },
      },
      outline: {
        bg: t.colors.transparent,
        borderColor: t.colors.borderStrong,
        textColor: t.colors.foreground,
        hover: {
          bg: t.colors.hover,
        },
      },
      subtle: {
        bg: t.colors.surface,
        borderColor: t.colors.border,
        textColor: t.colors.muted,
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
      },
      ghost: {
        bg: t.colors.transparent,
        borderWidth: t.stroke.none,
        borderColor: t.colors.transparent,
        textColor: t.colors.muted,
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
      },
      danger: {
        bg: t.colors.dangerSubtle,
        borderColor: t.colors.danger,
        textColor: t.colors.danger,
        hover: {
          bg: t.colors.hover,
        },
      },
    },
    tones: {
      neutral: {},
      accent: {
        borderColor: t.colors.accent,
        textColor: t.colors.accent,
      },
      info: {
        borderColor: t.colors.info,
        textColor: t.colors.info,
      },
      success: {
        borderColor: t.colors.success,
        textColor: t.colors.success,
      },
      warning: {
        borderColor: t.colors.warning,
        textColor: t.colors.warning,
      },
      danger: {
        borderColor: t.colors.danger,
        textColor: t.colors.danger,
      },
    },
    compound: {
      'solid:accent': {
        bg: t.colors.accent,
        borderColor: t.colors.accent,
        textColor: t.colors.accentForeground,
      },
      'solid:danger': {
        bg: t.colors.danger,
        borderColor: t.colors.danger,
        textColor: t.colors.accentForeground,
      },
      'subtle:accent': {
        bg: t.colors.accentSubtle,
        borderColor: t.colors.accent,
        textColor: t.colors.accent,
      },
      'subtle:danger': {
        bg: t.colors.dangerSubtle,
        borderColor: t.colors.danger,
        textColor: t.colors.danger,
      },
    },
  };
}

/** The heights, insets, and texts that a button and a toggle share. */
export function neutralButtonSizes(t: KitTokens) {
  return {
    densities: {
      compact: {
        height: t.density.compact.hitH,
        padding: { x: t.density.compact.insetX },
        gap: t.space.s4,
      },
      regular: {
        height: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
      },
    },
    sizes: {
      xs: {
        height: t.control.xsH,
        padding: { x: t.space.s8 },
        gap: t.space.s4,
        textSize: t.fontSize.xs,
      },
      sm: {
        height: t.control.smH,
        padding: { x: t.space.s10 },
        gap: t.space.s5,
        textSize: t.fontSize.xs,
      },
      md: {
        height: t.control.mdH,
        padding: { x: t.space.s12 },
        gap: t.space.s6,
        textSize: t.fontSize.sm,
      },
      lg: {
        height: t.control.lgH,
        padding: { x: t.space.s16 },
        gap: t.space.s8,
        textSize: t.fontSize.md,
      },
    },
  };
}

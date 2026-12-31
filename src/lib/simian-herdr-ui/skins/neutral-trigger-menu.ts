/**
 * Neutral default skin rules for the `trigger-menu` component.
 *
 * Uses `KitTokens` exclusively: button-aligned trigger variants, sizes, tones,
 * and compact/regular densities, a distinct open trigger highlight with an
 * accent border and strong bottom edge rule, a directional chevron indicator,
 * a reserved inset focus ring, and anchor-aware surface offsets around the
 * composed `menu`.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `trigger-menu`. */
export function buildNeutralTriggerMenuSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.sm,
  };

  return {
    root: {
      base: {
        position: 'relative',
        alignItems: 'center',
      },
    },
    trigger: {
      base: {
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.borderStrong,
        },
        active: {
          bg: t.colors.selected,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
          gap: t.space.s4,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
          gap: t.space.s6,
        },
      },
      sizes: {
        xs: {
          minHeight: t.control.xsH,
          padding: { x: t.space.s8 },
          gap: t.space.s4,
          textSize: t.fontSize.xs,
        },
        sm: {
          minHeight: t.control.smH,
          padding: { x: t.space.s10 },
          gap: t.space.s5,
          textSize: t.fontSize.xs,
        },
        md: {
          minHeight: t.control.mdH,
          padding: { x: t.space.s12 },
          gap: t.space.s6,
          textSize: t.fontSize.sm,
        },
        lg: {
          minHeight: t.control.lgH,
          padding: { x: t.space.s16 },
          gap: t.space.s8,
          textSize: t.fontSize.md,
        },
      },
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
        custom: {
          minHeight: t.space.s0,
          padding: t.space.s0,
          bg: t.colors.transparent,
          borderWidth: t.stroke.none,
          borderColor: t.colors.transparent,
          radius: t.radius.none,
          hover: null,
          active: null,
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
      states: {
        open: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
          edgeRules: {
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
          textColor: t.colors.foreground,
        },
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
      compoundStates: {
        'custom:open': {
          bg: t.colors.transparent,
          borderColor: t.colors.transparent,
          edgeRules: null,
        },
      },
      whenStates: [
        {
          all: ['open', 'focused'],
          style: {
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
          },
        },
      ],
    },
    triggerGlyph: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
      },
      states: {
        open: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    triggerLabel: {
      base: {
        truncate: 'end',
      },
    },
    indicator: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
      states: {
        open: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    surface: {
      base: {
        cursor: 'default',
      },
      variants: {
        bottom_left: { margin: { top: t.space.s4 } },
        bottom_right: { margin: { top: t.space.s4 } },
        bottom_center: { margin: { top: t.space.s4 } },
        top_left: { margin: { bottom: t.space.s4 } },
        top_right: { margin: { bottom: t.space.s4 } },
        top_center: { margin: { bottom: t.space.s4 } },
        left_center: { margin: { right: t.space.s4 } },
        right_center: { margin: { left: t.space.s4 } },
      },
    },
  };
}

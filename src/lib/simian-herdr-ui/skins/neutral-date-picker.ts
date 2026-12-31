/**
 * Neutral default skin for `date-picker`.
 *
 * Styles the coordinated field row, anchored calendar trigger button, floating
 * calendar popover surface, and unavailable-date status feedback using
 * `KitTokens` exclusively.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `date-picker` part. */
export function buildNeutralDatePickerSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        gap: t.space.s4,
        alignItems: 'start',
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    fieldRow: {
      base: {
        gap: t.space.s6,
        alignItems: 'start',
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
    trigger: {
      base: {
        minWidth: t.density.regular.hitH,
        height: t.density.regular.hitH,
        padding: { x: t.space.s8 },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.borderStrong,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          minWidth: t.density.compact.hitH,
          height: t.density.compact.hitH,
          padding: { x: t.space.s6 },
          textSize: t.fontSize.xs,
        },
        regular: {
          minWidth: t.density.regular.hitH,
          height: t.density.regular.hitH,
          padding: { x: t.space.s8 },
          textSize: t.fontSize.sm,
        },
      },
      states: {
        open: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
        },
        invalid: {
          borderColor: t.colors.danger,
        },
        focused: {
          focusRing,
        },
        readonly: {
          bg: t.colors.plate,
          textColor: t.colors.soft,
          cursor: 'default',
          hover: null,
          active: null,
        },
        disabled: {
          opacity: t.opacity.disabled,
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    surface: {
      base: {
        padding: t.space.s4,
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.md,
        shadow: 'md',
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
    status: {
      base: {
        textColor: t.colors.danger,
        textSize: t.fontSize.xs,
      },
    },
  };
}

function standardFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
  };
}

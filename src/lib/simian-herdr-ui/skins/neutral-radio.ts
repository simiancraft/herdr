/**
 * Neutral default skin rules for the `radio` group component.
 *
 * Uses `KitTokens` exclusively: 28/32 hit heights, 14/16 round indicator circle
 * with a 1px edge, 6/8 centered cyan/accent dot leaving a clear annulus and
 * preserved when disabled, rectangular option focus frame, and horizontal or
 * vertical group layout.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `radio`. */
export function buildNeutralRadioSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = radioFocusRing(t);
  return {
    root: {
      base: {
        gap: t.space.s4,
        alignItems: 'stretch',
      },
      variants: {
        vertical: {
          gap: t.space.s4,
          alignItems: 'stretch',
        },
        horizontal: {
          gap: t.space.s12,
          alignItems: 'center',
        },
      },
    },
    item: {
      base: {
        minHeight: t.density.regular.hitH,
        padding: { x: t.space.s8, y: t.space.s4 },
        gap: t.space.s6,
        alignItems: 'center',
        bg: t.colors.plate,
        radius: t.radius.none,
        textColor: t.colors.foreground,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.space.s6, y: t.space.s2 },
          gap: t.space.s6,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.space.s8, y: t.space.s4 },
          gap: t.space.s6,
        },
      },
      states: {
        readonly: {
          cursor: 'default',
          hover: null,
          active: null,
        },
        focused: {
          focusRing,
        },
        disabled: {
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    circle: {
      base: {
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.pill,
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
        },
      },
      states: {
        checked: {
          borderColor: t.colors.accent,
        },
        disabled: {
          borderColor: t.colors.disabled,
        },
      },
      compoundStates: {
        'neutral:checked': {
          borderColor: t.colors.solid,
        },
        'info:checked': {
          borderColor: t.colors.info,
        },
        'success:checked': {
          borderColor: t.colors.success,
        },
        'warning:checked': {
          borderColor: t.colors.warning,
        },
        'danger:checked': {
          borderColor: t.colors.danger,
        },
      },
      whenStates: [
        {
          all: ['checked', 'disabled'],
          style: {
            borderColor: t.colors.disabled,
          },
        },
      ],
    },
    dot: {
      base: {
        width: t.space.s8,
        height: t.space.s8,
        radius: t.radius.pill,
        bg: t.colors.accent,
      },
      densities: {
        compact: {
          width: t.space.s6,
          height: t.space.s6,
        },
        regular: {
          width: t.space.s8,
          height: t.space.s8,
        },
      },
      tones: {
        neutral: { bg: t.colors.solid },
        accent: { bg: t.colors.accent },
        info: { bg: t.colors.info },
        success: { bg: t.colors.success },
        warning: { bg: t.colors.warning },
        danger: { bg: t.colors.danger },
      },
    },
    label: {
      base: {
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    description: {
      base: {
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
  };
}

function radioFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    radius: t.radius.none,
  };
}

/**
 * Neutral default skin for the `number-input` component.
 *
 * Styles the recessed numeric field, focusable spinbutton editor slot, soft
 * monospace unit caption, paired decrement and increment controls, and
 * validation or bounds feedback message using `KitTokens` exclusively.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/**
 * Builds the neutral skin part table for `number-input`.
 */
export function buildNeutralNumberInputSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  const stepButtonRule = {
    base: {
      width: t.control.smH,
      height: t.control.smH,
      flexShrink: t.space.s0,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      bg: t.colors.raised,
      borderWidth: t.stroke.hairline,
      borderColor: t.colors.border,
      radius: t.radius.xs,
      textColor: t.colors.foreground,
      textSize: t.fontSize.md,
      lineHeight: t.lineHeight.sm,
      fontWeight: t.fontWeight.medium,
      cursor: 'pointer' as const,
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
        width: t.control.xsH,
        height: t.control.xsH,
        textSize: t.fontSize.sm,
      },
      regular: {
        width: t.control.smH,
        height: t.control.smH,
        textSize: t.fontSize.md,
      },
    },
    states: {
      focused: {
        focusRing,
      },
      disabled: {
        textColor: t.colors.disabled,
        opacity: t.opacity.disabled,
        cursor: 'not-allowed' as const,
        hover: null,
        active: null,
      },
    },
  };

  return {
    root: {
      base: {
        width: 'full',
        gap: t.space.s4,
        alignItems: 'stretch',
      },
    },
    field: {
      base: {
        width: 'full',
        minHeight: t.density.regular.hitH,
        padding: { left: t.space.s8, right: t.space.s3, y: t.space.s2 },
        gap: t.space.s6,
        alignItems: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        hover: {
          borderColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { left: t.space.s6, right: t.space.s2, y: t.space.s2 },
          gap: t.space.s4,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { left: t.space.s8, right: t.space.s3, y: t.space.s2 },
          gap: t.space.s6,
        },
      },
      tones: {
        neutral: {},
        accent: { borderColor: t.colors.accent },
        info: { borderColor: t.colors.info },
        success: { borderColor: t.colors.success },
        warning: { borderColor: t.colors.warning },
        danger: { borderColor: t.colors.danger },
      },
      states: {
        readonly: {
          bg: t.colors.plate,
          borderColor: t.colors.border,
          hover: null,
        },
        invalid: {
          borderColor: t.colors.danger,
        },
        disabled: {
          bg: t.colors.surface,
          borderColor: t.colors.rule,
          opacity: t.opacity.disabled,
          hover: null,
        },
      },
    },
    spinbutton: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s32,
        minHeight: t.space.s24,
        padding: { x: t.space.s4 },
        alignItems: 'center',
        radius: t.radius.xs,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.sm,
        fontFamily: READOUT_FONT,
      },
      densities: {
        compact: {
          minHeight: t.space.s20,
          textSize: t.fontSize.sm,
        },
        regular: {
          minHeight: t.space.s24,
          textSize: t.fontSize.md,
        },
      },
      states: {
        readonly: {
          textColor: t.colors.soft,
          cursor: 'default',
        },
        focused: {
          focusRing,
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
        },
      },
    },
    unit: {
      base: {
        flexShrink: t.space.s0,
        padding: { x: t.space.s4 },
        alignItems: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        fontFamily: READOUT_FONT,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    controls: {
      base: {
        flexShrink: t.space.s0,
        gap: t.space.s2,
        alignItems: 'center',
      },
    },
    decrement: stepButtonRule,
    increment: stepButtonRule,
    message: {
      base: {
        padding: { x: t.space.s2 },
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      tones: {
        neutral: { textColor: t.colors.muted },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
      states: {
        invalid: {
          textColor: t.colors.danger,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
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

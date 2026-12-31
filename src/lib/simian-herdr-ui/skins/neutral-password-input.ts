/**
 * Neutral default skin rules for the single-line `password-input` component.
 *
 * Styles the recessed well field with a 1px edge border, a clear warning edge
 * and 2px left rule when a secret is revealed, danger edge and 2px left rule
 * when invalid, reserved warm inset focus frame, clearly indicated reveal
 * toggle button, compact and regular density metrics, and validation message.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `password-input`. */
export function buildNeutralPasswordInputSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildPasswordFocusRing(t, t.space.s0);
  const insetFocusRing = buildPasswordFocusRing(t, t.stroke.strong);

  return {
    root: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        gap: t.space.s4,
        alignItems: 'stretch',
      },
      densities: {
        compact: {
          gap: t.space.s2,
        },
        regular: {
          gap: t.space.s4,
        },
      },
    },
    field: {
      base: {
        position: 'relative',
        width: 'full',
        minWidth: t.space.s0,
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.none,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
        hover: {
          borderColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
          gap: t.space.s4,
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
          gap: t.space.s6,
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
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
          bg: t.colors.surface,
          borderColor: t.colors.rule,
          cursor: 'default',
          hover: null,
        },
        invalid: {
          borderColor: t.colors.danger,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.danger },
          },
          hover: {
            borderColor: t.colors.danger,
          },
        },
        active: {
          borderColor: t.colors.warning,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.warning },
          },
          hover: {
            borderColor: t.colors.warning,
          },
        },
        focused: {
          focusRing,
        },
        disabled: {
          bg: t.colors.surface,
          borderColor: t.colors.rule,
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
        },
      },
      whenStates: [
        {
          all: ['invalid', 'active'],
          style: {
            borderColor: t.colors.danger,
            edgeRules: {
              left: { width: t.stroke.strong, color: t.colors.danger },
            },
            hover: {
              borderColor: t.colors.danger,
            },
          },
        },
        {
          all: ['invalid', 'focused'],
          style: {
            focusRing: insetFocusRing,
          },
        },
        {
          all: ['active', 'focused'],
          none: ['invalid'],
          style: {
            focusRing: insetFocusRing,
          },
        },
      ],
    },
    editor: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        alignItems: 'center',
        overflowHidden: true,
        textColor: t.colors.foreground,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    reveal: {
      base: {
        position: 'relative',
        height: t.control.xsH,
        padding: { x: t.space.s8 },
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.none,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.edge,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
          textColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          padding: { x: t.space.s6 },
        },
        regular: {
          padding: { x: t.space.s8 },
        },
      },
      states: {
        pressed: {
          bg: t.colors.warningSubtle,
          borderColor: t.colors.warning,
          textColor: t.colors.warning,
          hover: {
            bg: t.colors.hover,
            borderColor: t.colors.warning,
            textColor: t.colors.foreground,
          },
        },
        focused: {
          focusRing,
        },
        disabled: {
          bg: t.colors.transparent,
          borderColor: t.colors.rule,
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    message: {
      base: {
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

function buildPasswordFocusRing(t: KitTokens, inset: number): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset,
    radius: t.radius.none,
  };
}

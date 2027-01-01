/**
 * Neutral default skin rules for the single-line `password-input` component.
 *
 * Styles the recessed well field with a 1px edge border, a clear warning edge
 * and 2px left rule when a secret is revealed, danger edge and 2px left rule
 * when invalid, reserved warm inset focus frame, clearly indicated reveal
 * toggle button, compact and regular density metrics, and validation message.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { neutralTextField } from './neutral-text-field.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `password-input`. */
export function buildNeutralPasswordInputSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildPasswordFocusRing(t, t.space.s0);
  const insetFocusRing = buildPasswordFocusRing(t, t.stroke.strong);
  const text = neutralTextField(t, focusRing, insetFocusRing);

  return {
    root: text.root,
    field: {
      ...text.field,
      states: {
        ...text.field.states,
        active: {
          borderColor: t.colors.warning,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.warning },
          },
          hover: {
            borderColor: t.colors.warning,
          },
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
        ...text.field.whenStates,
        {
          all: ['active', 'focused'],
          none: ['invalid'],
          style: {
            focusRing: insetFocusRing,
          },
        },
      ],
    },
    editor: text.editor,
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
    message: text.message,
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

/**
 * Neutral default skin rules for the single-line `input` component.
 *
 * Styles the recessed well field with a 1px edge border, danger edge and 2px
 * left rule when invalid, reserved warm inset focus frame, compact and regular
 * density metrics, leading and trailing adornments, clear button, and
 * validation message.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { neutralTextField } from './neutral-text-field.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `input`. */
export function buildNeutralInputSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildInputFocusRing(t, t.space.s0);
  const invalidFocusRing = buildInputFocusRing(t, t.stroke.strong);
  const text = neutralTextField(t, focusRing, invalidFocusRing);

  return {
    root: text.root,
    field: text.field,
    leading: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    editor: text.editor,
    clear: {
      base: {
        position: 'relative',
        width: t.control.xsH,
        height: t.control.xsH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        radius: t.radius.none,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
          textColor: t.colors.foreground,
        },
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    trailing: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        gap: t.space.s4,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    message: text.message,
  };
}

function buildInputFocusRing(t: KitTokens, inset: number): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset,
    radius: t.radius.none,
  };
}

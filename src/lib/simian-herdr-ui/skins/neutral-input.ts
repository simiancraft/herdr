/**
 * Neutral default skin rules for the single-line `input` component.
 *
 * Styles the recessed well field with a 1px edge border, danger edge and 2px
 * left rule when invalid, reserved warm inset focus frame, compact and regular
 * density metrics, leading and trailing adornments, clear button, and
 * validation message.
 */

import type { ComponentSkinParts } from './contract.ts';
import { neutralFocusRing } from './neutral-focus-ring.ts';
import { neutralTextField } from './neutral-text-field.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `input`. */
export function buildNeutralInputSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = neutralFocusRing(t, { inset: t.space.s0, radius: t.radius.none });
  const invalidFocusRing = neutralFocusRing(t, { inset: t.stroke.strong, radius: t.radius.none });
  const text = neutralTextField(t, focusRing, invalidFocusRing);

  return {
    root: text.root,
    field: text.field,
    leading: text.leading,
    editor: text.editor,
    clear: text.clear,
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

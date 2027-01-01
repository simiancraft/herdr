/**
 * Neutral default skin for `date-input`.
 *
 * Recessed well input field hosting roving year, month, and day segments with
 * danger highlighting strictly on the specific invalid segment(s), warm inset
 * focus frame on the active segment, and legible status feedback underneath.
 */

import type { ComponentSkinParts } from './contract.ts';
import { neutralFocusRing } from './neutral-focus-ring.ts';
import { neutralSegmentField } from './neutral-segment-field.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `date-input` part. */
export function buildNeutralDateInputSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = neutralFocusRing(t);
  const { message, ...field } = neutralSegmentField(t);
  return {
    ...field,
    clear: {
      base: {
        width: t.space.s20,
        height: t.space.s20,
        margin: { left: t.space.s4 },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        radius: t.radius.xs,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
      },
      states: {
        focused: {
          focusRing,
        },
      },
    },
    status: message,
  };
}

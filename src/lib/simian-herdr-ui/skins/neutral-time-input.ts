/**
 * Neutral default skin for `time-input`.
 *
 * Recessed well input hosting roving hour, minute, optional second, and
 * optional AM/PM period spinbutton segments, an explicit trailing unit badge,
 * per-segment danger styling on invalid segments, and warm focus framing.
 */

import type { ComponentSkinParts } from './contract.ts';
import { neutralSegmentField } from './neutral-segment-field.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `time-input` part. */
export function buildNeutralTimeInputSkin(t: KitTokens): ComponentSkinParts {
  const { message, ...field } = neutralSegmentField(t);
  return {
    ...field,
    unit: {
      base: {
        margin: { left: t.space.s6 },
        padding: { x: t.space.s5, y: t.space.s1 },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.xs,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    error: message,
  };
}

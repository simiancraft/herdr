/**
 * Neutral default skin for `date-input`.
 *
 * Recessed well input field hosting roving year, month, and day segments with
 * danger highlighting strictly on the specific invalid segment(s), warm inset
 * focus frame on the active segment, and legible status feedback underneath.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `date-input` part. */
export function buildNeutralDateInputSkin(t: KitTokens): ComponentSkinParts {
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
    field: {
      base: {
        minHeight: t.density.regular.hitH,
        padding: { x: t.space.s8, y: t.space.s2 },
        gap: t.space.s2,
        alignItems: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.space.s6, y: t.space.s1 },
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.space.s8, y: t.space.s2 },
        },
      },
      states: {
        invalid: {
          borderColor: t.colors.danger,
        },
        readonly: {
          bg: t.colors.plate,
        },
        disabled: {
          borderColor: t.colors.rule,
        },
      },
    },
    segment: {
      base: {
        minHeight: t.density.regular.discSize,
        padding: { x: t.space.s4, y: t.space.s1 },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.xs,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.discSize,
          textSize: t.fontSize.xs,
        },
        regular: {
          minHeight: t.density.regular.discSize,
          textSize: t.fontSize.sm,
        },
      },
      states: {
        invalid: {
          bg: t.colors.dangerSubtle,
          borderColor: t.colors.danger,
          textColor: t.colors.danger,
        },
        focused: {
          bg: t.colors.selected,
          focusRing,
        },
        readonly: {
          cursor: 'default',
          hover: null,
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
    literal: {
      base: {
        textColor: t.colors.dim,
        textSize: t.fontSize.sm,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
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

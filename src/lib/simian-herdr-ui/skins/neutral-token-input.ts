/**
 * Neutral default skin for `token-input`.
 *
 * Recessed well wrapping container holding composed tag chips beside a
 * trailing draft editor, optional clear-all trigger, token count, and alert
 * validation feedback.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `token-input` part. */
export function buildNeutralTokenInputSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        width: 'full',
        gap: t.space.s4,
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    field: {
      base: {
        width: 'full',
        minHeight: t.density.regular.hitH + t.space.s4,
        padding: { x: t.space.s8, y: t.space.s4 },
        gap: t.space.s4,
        alignItems: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH + t.space.s2,
          padding: { x: t.space.s6, y: t.space.s2 },
          gap: t.space.s3,
        },
        regular: {
          minHeight: t.density.regular.hitH + t.space.s4,
          padding: { x: t.space.s8, y: t.space.s4 },
          gap: t.space.s4,
        },
      },
      states: {
        focused: {
          borderColor: t.colors.accent,
          focusRing,
        },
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
    list: {
      base: {
        gap: t.space.s4,
        alignItems: 'center',
      },
      densities: {
        compact: {
          gap: t.space.s3,
        },
        regular: {
          gap: t.space.s4,
        },
      },
    },
    item: {
      base: {
        alignItems: 'center',
        flexShrink: t.space.s0,
      },
    },
    editor: {
      base: {
        minWidth: t.space.s32 + t.space.s32 + t.space.s16,
        minHeight: t.density.regular.discSize,
        flexGrow: t.space.s1,
        alignItems: 'center',
        textSize: t.fontSize.sm,
        textColor: t.colors.foreground,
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
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    clear: {
      base: {
        height: t.control.xsH,
        padding: { x: t.space.s6 },
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: t.space.s0,
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.xs,
        textSize: t.fontSize.xs,
        textColor: t.colors.soft,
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
    count: {
      base: {
        flexShrink: t.space.s0,
        textSize: t.fontSize.xs,
        textColor: t.colors.soft,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    message: {
      base: {
        textSize: t.fontSize.xs,
        textColor: t.colors.danger,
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

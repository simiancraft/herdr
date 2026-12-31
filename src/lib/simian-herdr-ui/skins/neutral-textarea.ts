/**
 * Neutral default skin for `textarea`.
 *
 * Uses `KitTokens` exclusively: recessed well fill with a 1px edge border,
 * body typography at regular density and control typography at compact density,
 * warm inset focus frame, danger border plus 2px left rule when invalid (leaving
 * the left rule visible outside the focus ring), muted footer count/hint bar,
 * and disabled ink without fake hover interactivity.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `textarea` part. */
export function buildNeutralTextareaSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        width: 'full',
        gap: t.space.s4,
      },
      densities: {
        compact: {
          gap: t.space.s2,
        },
        regular: {
          gap: t.space.s4,
        },
      },
      states: {
        disabled: {
          cursor: 'not-allowed',
        },
      },
    },
    field: {
      base: {
        position: 'relative',
        width: 'full',
        padding: { x: t.space.s10, y: t.space.s8 },
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        hover: {
          borderColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.insetX, y: t.space.s6 },
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        regular: {
          padding: { x: t.space.s10, y: t.space.s8 },
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
        },
      },
      sizes: {
        xs: {
          textSize: t.fontSize.xs,
          lineHeight: t.lineHeight.sm,
        },
        sm: {
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        md: {
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
        },
        lg: {
          textSize: t.fontSize.title,
          lineHeight: t.lineHeight.title,
        },
      },
      states: {
        readonly: {
          bg: t.colors.surface,
          borderColor: t.colors.border,
          cursor: 'default',
          hover: null,
        },
        invalid: {
          borderColor: t.colors.danger,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.danger },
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
          all: ['invalid', 'focused'],
          style: {
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
          },
        },
      ],
    },
    editor: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        flexGrow: t.space.s1,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        regular: {
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
        },
      },
      sizes: {
        xs: {
          textSize: t.fontSize.xs,
          lineHeight: t.lineHeight.sm,
        },
        sm: {
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        md: {
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
        },
        lg: {
          textSize: t.fontSize.title,
          lineHeight: t.lineHeight.title,
        },
      },
      states: {
        readonly: {
          textColor: t.colors.soft,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    footer: {
      base: {
        width: 'full',
        alignItems: 'center',
        justifyContent: 'between',
        gap: t.space.s8,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        textColor: t.colors.muted,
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
    message: {
      base: {
        width: 'full',
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        textColor: t.colors.muted,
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
    radius: t.radius.none,
  };
}

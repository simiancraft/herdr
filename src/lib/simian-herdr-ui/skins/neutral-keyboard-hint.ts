/**
 * Neutral default skin for `keyboard-hint`.
 *
 * Control ink on well keycaps with a 1px edge, 20/24px minimum height, 4/6px
 * horizontal inset, 2px gap between keys, and 6px gap to the action caption.
 * Passive display only: zero hover or press styling on any part.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `keyboard-hint` part. */
export function buildNeutralKeyboardHintSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        gap: t.space.s6,
        alignItems: 'center',
      },
    },
    keys: {
      base: {
        gap: t.space.s2,
        alignItems: 'center',
        flexShrink: t.space.s0,
      },
    },
    keycap: {
      base: {
        minHeight: t.density.regular.discSize,
        padding: { x: t.space.s6, y: t.space.s2 },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.xs,
        textColor: t.colors.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.medium,
        flexShrink: t.space.s0,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.discSize,
          padding: { x: t.space.s4, y: t.space.s1 },
        },
        regular: {
          minHeight: t.density.regular.discSize,
          padding: { x: t.space.s6, y: t.space.s2 },
        },
      },
      states: {
        disabled: {
          borderColor: t.colors.rule,
          textColor: t.colors.disabled,
        },
      },
    },
    joiner: {
      base: {
        textColor: t.colors.dim,
        textSize: t.fontSize.xs,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    action: {
      base: {
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
  };
}

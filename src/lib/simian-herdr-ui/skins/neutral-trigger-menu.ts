/**
 * Neutral default skin rules for the `trigger-menu` component.
 *
 * Uses `KitTokens` exclusively: button-aligned trigger variants, sizes, tones,
 * and compact/regular densities, a distinct open trigger highlight with an
 * accent border and strong bottom edge rule, a directional chevron indicator,
 * a reserved inset focus ring, and anchor-aware surface offsets around the
 * composed `menu`.
 */

import type { ComponentSkinParts } from './contract.ts';
import { neutralAnchoredSurface } from './neutral-anchored-surface.ts';
import { neutralButtonKinds } from './neutral-button-kinds.ts';
import { neutralFocusRing } from './neutral-focus-ring.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `trigger-menu`. */
export function buildNeutralTriggerMenuSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = neutralFocusRing(t, { inset: t.space.s0, radius: t.radius.sm });

  const anchored = neutralAnchoredSurface(t);
  const kinds = neutralButtonKinds(t);

  return {
    root: {
      base: {
        position: 'relative',
        alignItems: 'center',
      },
    },
    trigger: {
      ...anchored.trigger,
      sizes: {
        xs: {
          minHeight: t.control.xsH,
          padding: { x: t.space.s8 },
          gap: t.space.s4,
          textSize: t.fontSize.xs,
        },
        sm: {
          minHeight: t.control.smH,
          padding: { x: t.space.s10 },
          gap: t.space.s5,
          textSize: t.fontSize.xs,
        },
        md: {
          minHeight: t.control.mdH,
          padding: { x: t.space.s12 },
          gap: t.space.s6,
          textSize: t.fontSize.sm,
        },
        lg: {
          minHeight: t.control.lgH,
          padding: { x: t.space.s16 },
          gap: t.space.s8,
          textSize: t.fontSize.md,
        },
      },
      variants: {
        ...kinds.variants,
        custom: {
          minHeight: t.space.s0,
          padding: t.space.s0,
          bg: t.colors.transparent,
          borderWidth: t.stroke.none,
          borderColor: t.colors.transparent,
          radius: t.radius.none,
          hover: null,
          active: null,
        },
      },
      tones: kinds.tones,
      compound: kinds.compound,
      states: {
        open: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
          edgeRules: {
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
          textColor: t.colors.foreground,
        },
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
      compoundStates: {
        'custom:open': {
          bg: t.colors.transparent,
          borderColor: t.colors.transparent,
          edgeRules: null,
        },
      },
      whenStates: [
        {
          all: ['open', 'focused'],
          style: {
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
          },
        },
      ],
    },
    triggerGlyph: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
      },
      states: {
        open: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    triggerLabel: {
      base: {
        truncate: 'end',
      },
    },
    indicator: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
      states: {
        open: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    surface: {
      base: {
        cursor: 'default',
      },
      ...anchored.surface,
    },
  };
}

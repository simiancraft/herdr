/**
 * Neutral default skin rules for the `tabs` component.
 *
 * Uses `KitTokens` exclusively: compact/regular row height (32/40), a bottom
 * hairline rule across the tab list, soft secondary text at rest, foreground
 * ink with a 2px accent bottom edge rule on the selected tab, reserved inset
 * keyboard focus framing, and an aligned content panel.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/**
 * Builds the neutral skin part table for `tabs`.
 */
export function buildNeutralTabsSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };

  return {
    root: {
      base: {
        width: 'full',
        bg: t.colors.transparent,
      },
      variants: {
        vertical: {
          alignItems: 'stretch',
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    list: {
      base: {
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX },
        gap: t.space.s16,
        alignItems: 'center',
        bg: t.colors.glass,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX },
          gap: t.space.s12,
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX },
          gap: t.space.s16,
        },
      },
      variants: {
        vertical: {
          width: 'auto',
          padding: { y: t.space.s4 },
          gap: t.space.s4,
          alignItems: 'stretch',
          borderWidth: { bottom: t.stroke.none, right: t.stroke.hairline },
          borderColor: t.colors.rule,
        },
      },
    },
    trigger: {
      base: {
        position: 'relative',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.plate,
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
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.insetX },
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.insetX },
        },
      },
      variants: {
        vertical: {
          width: 'full',
          justifyContent: 'start',
        },
      },
      states: {
        selected: {
          textColor: t.colors.foreground,
          edgeRules: {
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
          hover: {
            bg: t.colors.hover,
            textColor: t.colors.foreground,
          },
          active: {
            bg: t.colors.press,
          },
        },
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
      whenStates: [
        {
          all: ['selected'],
          variant: 'vertical',
          style: {
            edgeRules: {
              bottom: null,
              right: { width: t.stroke.strong, color: t.colors.accent },
            },
          },
        },
        {
          all: ['selected', 'focused'],
          style: {
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
          },
        },
      ],
    },
    indicator: {
      base: {
        position: 'absolute',
        inset: { left: t.space.s0, right: t.space.s0, bottom: t.space.s0 },
        height: t.stroke.strong,
        bg: t.colors.accent,
      },
      variants: {
        vertical: {
          inset: { top: t.space.s0, bottom: t.space.s0, right: t.space.s0 },
          width: t.stroke.strong,
          height: 'full',
        },
      },
    },
    panel: {
      base: {
        width: 'full',
        flexGrow: t.space.s1,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        gap: t.space.s8,
        bg: t.colors.plate,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        },
      },
    },
  };
}

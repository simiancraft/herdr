/**
 * Neutral default skin rules for the `card` component.
 *
 * Uses `KitTokens` exclusively for a square glass surface with a 1px structural
 * rule border, edge-flush art band, plate identity header with compact/regular
 * 10/12 insets, cyan selected edge rules on the interactive header trigger,
 * body rows with an 8px gap, and a ruled footer bar for embedded actions.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part map for `card`. */
export function buildNeutralCardSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildCardFocusRing(t, t.space.s0);
  const insetFocusRing = buildCardFocusRing(t, t.stroke.strong);

  return {
    root: {
      base: {
        width: 'full',
        bg: t.colors.glass,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.none,
        overflowHidden: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
    },
    art: {
      base: {
        width: 'full',
        height: t.density.regular.rowH * 3,
        padding: t.space.s0,
        overflowHidden: true,
        justifyContent: 'center',
        bg: t.colors.well,
      },
      densities: {
        compact: {
          height: t.density.compact.rowH * 3,
        },
        regular: {
          height: t.density.regular.rowH * 3,
        },
      },
    },
    identity: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s2,
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        },
      },
      variants: {
        static: {},
        interactive: {
          padding: t.space.s0,
        },
      },
    },
    selectTrigger: {
      base: {
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s2,
        alignItems: 'start',
        bg: t.colors.plate,
        textColor: t.colors.foreground,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
          hover: {
            bg: t.colors.selectedHover,
          },
        },
        busy: {
          cursor: 'default',
          hover: null,
          active: null,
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
          all: ['selected', 'focused'],
          style: {
            focusRing: insetFocusRing,
          },
        },
      ],
    },
    title: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        fontWeight: t.fontWeight.semibold,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    subtitle: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    rows: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        gap: t.space.s8,
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s10 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        },
      },
    },
    footer: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s8 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'end',
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s6 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s8 },
        },
      },
    },
  };
}

function buildCardFocusRing(t: KitTokens, inset: number): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset,
    radius: t.radius.none,
  };
}

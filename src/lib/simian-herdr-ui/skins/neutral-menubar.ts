/**
 * Neutral default skin rules for the `menubar` component.
 *
 * Uses `KitTokens` exclusively: a plate strip with a 1px rule border, an active
 * cyan bottom edge rule on the open menu heading, subtle hover fills on enabled
 * headings, disabled muted ink, and a reserved inset focus ring.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `menubar`. */
export function buildNeutralMenubarSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildMenubarFocusRing(t);

  return {
    root: {
      base: {
        padding: { x: t.space.s6, y: t.space.s4 },
        gap: t.space.s2,
        alignItems: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          padding: { x: t.space.s4, y: t.space.s2 },
          gap: t.space.s2,
        },
        regular: {
          padding: { x: t.space.s6, y: t.space.s4 },
          gap: t.space.s2,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    itemWrapper: {
      base: {
        position: 'relative',
        alignItems: 'center',
      },
    },
    trigger: {
      base: {
        height: t.density.regular.hitH,
        padding: { x: t.space.s10 },
        gap: t.space.s4,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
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
          textColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          height: t.density.compact.hitH,
          padding: { x: t.space.s8 },
          gap: t.space.s4,
          textSize: t.fontSize.xs,
        },
        regular: {
          height: t.density.regular.hitH,
          padding: { x: t.space.s10 },
          gap: t.space.s4,
          textSize: t.fontSize.sm,
        },
      },
      states: {
        open: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: {
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
        },
        focused: {
          focusRing,
        },
        disabled: {
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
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
    triggerLabel: {
      base: {
        truncate: 'end',
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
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
    popupSurface: {
      base: {
        margin: { top: t.space.s4 },
        cursor: 'default',
      },
      densities: {
        compact: {
          margin: { top: t.space.s2 },
        },
        regular: {
          margin: { top: t.space.s4 },
        },
      },
    },
  };
}

function buildMenubarFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.sm,
  };
}

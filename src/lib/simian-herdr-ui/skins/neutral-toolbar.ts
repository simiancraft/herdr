/**
 * Neutral default skin for `toolbar`.
 *
 * Glass band container with zero strip-level hover tinting, quiet 28/32 px
 * interactive controls with 2 px gap, 1 px rule separators with 8 px breathing
 * room between groups, and a cyan selection edge only on active toggle items.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

export function buildNeutralToolbarSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        padding: { x: t.space.s8, y: t.space.s6 },
        gap: t.space.s0,
        alignItems: 'center',
        bg: t.colors.glass,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          padding: { x: t.space.s6, y: t.space.s4 },
        },
        regular: {
          padding: { x: t.space.s8, y: t.space.s6 },
        },
      },
      variants: {
        horizontal: {},
        vertical: {
          padding: { x: t.space.s6, y: t.space.s8 },
          alignItems: 'stretch',
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    group: {
      base: {
        gap: t.space.s2,
        alignItems: 'center',
      },
      variants: {
        horizontal: {},
        vertical: {
          alignItems: 'stretch',
        },
      },
    },
    separator: {
      base: {
        width: t.stroke.hairline,
        height: t.control.iconMd,
        margin: { x: t.space.s8 },
        bg: t.colors.rule,
        flexShrink: t.space.s0,
      },
      variants: {
        horizontal: {
          width: t.stroke.hairline,
          height: t.control.iconMd,
          margin: { x: t.space.s8 },
        },
        vertical: {
          width: 'full',
          height: t.stroke.hairline,
          margin: { y: t.space.s8 },
        },
      },
    },
    item: {
      base: {
        height: t.density.regular.hitH,
        minWidth: t.density.regular.hitH,
        padding: { x: t.space.s8 },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.sm,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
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
          minWidth: t.density.compact.hitH,
          padding: { x: t.space.s6 },
          gap: t.space.s4,
        },
        regular: {
          height: t.density.regular.hitH,
          minWidth: t.density.regular.hitH,
          padding: { x: t.space.s8 },
          gap: t.space.s6,
        },
      },
      states: {
        'icon-only': {
          width: t.density.regular.hitH,
          padding: t.space.s0,
        },
        selected: {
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
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
      whenStates: [
        {
          all: ['icon-only'],
          density: 'compact',
          style: {
            width: t.density.compact.hitH,
            padding: t.space.s0,
          },
        },
        {
          all: ['selected'],
          variant: 'vertical',
          style: {
            edgeRules: {
              bottom: null,
              left: { width: t.stroke.strong, color: t.colors.accent },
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
    icon: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
      },
    },
    label: {
      base: {
        truncate: true,
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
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
  };
}

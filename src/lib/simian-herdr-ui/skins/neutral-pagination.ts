/**
 * Neutral default skin for `pagination`.
 *
 * Square previous and next hit cells flank either a fixed-width "current of total"
 * caption (so 9 of 12 and 10 of 12 occupy identical width without shifting) or
 * individually selectable page items where the current page carries ink text and
 * a cyan lower rule that persists through hover and press.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

export function buildNeutralPaginationSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  const navControlRule = {
    base: {
      width: t.density.regular.hitH,
      height: t.density.regular.hitH,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      bg: t.colors.plate,
      borderWidth: t.stroke.hairline,
      borderColor: t.colors.border,
      radius: t.radius.sm,
      textColor: t.colors.soft,
      textSize: t.fontSize.md,
      fontWeight: t.fontWeight.medium,
      cursor: 'pointer' as const,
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
        width: t.density.compact.hitH,
        height: t.density.compact.hitH,
      },
      regular: {
        width: t.density.regular.hitH,
        height: t.density.regular.hitH,
      },
    },
    states: {
      focused: {
        focusRing,
      },
      disabled: {
        textColor: t.colors.disabled,
        opacity: t.opacity.disabled,
        cursor: 'not-allowed' as const,
        hover: null,
        active: null,
      },
    },
  };

  return {
    root: {
      base: {
        gap: t.space.s4,
        alignItems: 'center',
      },
    },
    previous: navControlRule,
    next: navControlRule,
    caption: {
      base: {
        minWidth: t.space.s32 + t.space.s32 + t.space.s16,
        height: t.density.regular.hitH,
        padding: { x: t.space.s8 },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
      },
      densities: {
        compact: {
          height: t.density.compact.hitH,
        },
        regular: {
          height: t.density.regular.hitH,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
        },
      },
    },
    current: {
      base: {
        textColor: t.colors.foreground,
        fontWeight: t.fontWeight.semibold,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    total: {
      base: {
        textColor: t.colors.soft,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    list: {
      base: {
        gap: t.space.s2,
        alignItems: 'center',
      },
    },
    page: {
      base: {
        minWidth: t.density.regular.hitH,
        height: t.density.regular.hitH,
        padding: { x: t.space.s6 },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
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
          minWidth: t.density.compact.hitH,
          height: t.density.compact.hitH,
        },
        regular: {
          minWidth: t.density.regular.hitH,
          height: t.density.regular.hitH,
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.semibold,
          edgeRules: {
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
          active: {
            bg: t.colors.press,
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
    ellipsis: {
      base: {
        minWidth: t.density.compact.discSize,
        height: t.density.regular.hitH,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.dim,
        textSize: t.fontSize.sm,
      },
      densities: {
        compact: {
          height: t.density.compact.hitH,
        },
        regular: {
          height: t.density.regular.hitH,
        },
      },
    },
    spinner: {
      base: {
        minWidth: t.control.iconSm,
        alignItems: 'center',
        justifyContent: 'center',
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

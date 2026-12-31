/**
 * Neutral default skin for `stepper`.
 *
 * Stage badges are 16px (compact) or 20px (regular), separated by 1px rule
 * connectors (solid/accented for completed transitions). Completed stages show
 * a checkmark, the current stage carries a cyan edge preserved through hover
 * and press, upcoming stages use soft secondary ink, and locked stages keep
 * their label and numeral visible in disabled ink.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `stepper` part. */
export function buildNeutralStepperSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        width: 'full',
        gap: t.space.s6,
        alignItems: 'center',
      },
      variants: {
        horizontal: {},
        vertical: {
          gap: t.space.s4,
          alignItems: 'stretch',
        },
      },
    },
    step: {
      base: {
        gap: t.space.s4,
        alignItems: 'center',
        flexShrink: t.space.s0,
      },
      variants: {
        horizontal: {},
        vertical: {
          width: 'full',
        },
      },
    },
    trigger: {
      base: {
        minHeight: t.density.regular.hitH,
        padding: { x: t.space.s8, y: t.space.s4 },
        gap: t.space.s4,
        alignItems: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.soft,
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
          minHeight: t.density.compact.hitH,
          padding: { x: t.space.s6, y: t.space.s2 },
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.space.s8, y: t.space.s4 },
        },
      },
      variants: {
        horizontal: {},
        vertical: {
          width: 'full',
        },
      },
      states: {
        checked: {
          textColor: t.colors.foreground,
        },
        selected: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
          textColor: t.colors.foreground,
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
    mark: {
      base: {
        width: t.space.s20,
        height: t.space.s20,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: t.space.s0,
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.pill,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          width: t.space.s16,
          height: t.space.s16,
          textSize: t.fontSize.nano,
        },
        regular: {
          width: t.space.s20,
          height: t.space.s20,
          textSize: t.fontSize.xs,
        },
      },
      states: {
        checked: {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
        },
        selected: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
          textColor: t.colors.foreground,
        },
        disabled: {
          bg: t.colors.surface,
          borderColor: t.colors.rule,
          textColor: t.colors.disabled,
        },
      },
    },
    label: {
      base: {
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.medium,
        truncate: true,
      },
      states: {
        checked: {
          textColor: t.colors.foreground,
        },
        selected: {
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.semibold,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    description: {
      base: {
        textColor: t.colors.dim,
        textSize: t.fontSize.xs,
        truncate: true,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    connector: {
      base: {
        height: t.stroke.hairline,
        minWidth: t.space.s16,
        flexGrow: t.space.s1,
        bg: t.colors.rule,
      },
      variants: {
        horizontal: {
          height: t.stroke.hairline,
          minWidth: t.space.s16,
          flexGrow: t.space.s1,
        },
        vertical: {
          width: t.stroke.hairline,
          height: t.space.s14,
          margin: { left: t.space.s10 },
          flexGrow: t.space.s0,
        },
      },
      states: {
        checked: {
          bg: t.colors.accent,
        },
        disabled: {
          bg: t.colors.rule,
        },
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

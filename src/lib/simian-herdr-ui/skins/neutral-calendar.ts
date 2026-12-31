/**
 * Neutral default skin for `calendar`.
 *
 * Renders a crisp month browser and 6x7 day grid using monospace readout
 * numerals so columns never jitter. Distinguishes selected days with a cyan
 * plate and bottom accent edge, today with accent tinting and a marker dot,
 * outside-month days with muted ink, unavailable days with disabled ink, and
 * keyboard focus with a warm inset focus frame.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin rules for every `calendar` part. */
export function buildNeutralCalendarSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  const navButtonRule = {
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
        borderColor: t.colors.borderStrong,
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
        textSize: t.fontSize.sm,
      },
      regular: {
        width: t.density.regular.hitH,
        height: t.density.regular.hitH,
        textSize: t.fontSize.md,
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
        padding: t.space.s12,
        gap: t.space.s8,
        alignItems: 'stretch',
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.md,
      },
      densities: {
        compact: {
          padding: t.space.s8,
          gap: t.space.s6,
        },
        regular: {
          padding: t.space.s12,
          gap: t.space.s8,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    header: {
      base: {
        width: 'full',
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
      },
    },
    prevButton: navButtonRule,
    nextButton: navButtonRule,
    monthLabel: {
      base: {
        flexGrow: t.space.s1,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          textSize: t.fontSize.sm,
        },
        regular: {
          textSize: t.fontSize.md,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    grid: {
      base: {
        gap: t.space.s2,
        alignItems: 'stretch',
      },
    },
    weekdayRow: {
      base: {
        gap: t.space.s2,
        alignItems: 'center',
      },
    },
    weekday: {
      base: {
        width: t.density.regular.hitH,
        height: t.control.xsH,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.semibold,
        fontFamily: READOUT_FONT,
      },
      densities: {
        compact: {
          width: t.density.compact.hitH,
          height: t.space.s20,
        },
        regular: {
          width: t.density.regular.hitH,
          height: t.control.xsH,
        },
      },
    },
    weekRow: {
      base: {
        gap: t.space.s2,
        alignItems: 'center',
      },
    },
    day: {
      base: {
        width: t.density.regular.hitH,
        height: t.density.regular.hitH,
        gap: t.space.s1,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.medium,
        fontFamily: READOUT_FONT,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.border,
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
          textSize: t.fontSize.xs,
        },
        regular: {
          width: t.density.regular.hitH,
          height: t.density.regular.hitH,
          textSize: t.fontSize.sm,
        },
      },
      variants: {
        'in-month': {},
        outside: {
          textColor: t.colors.muted,
          opacity: t.opacity.muted,
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.semibold,
          opacity: t.opacity.full,
          edgeRules: {
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
          hover: {
            bg: t.colors.selectedHover,
            borderColor: t.colors.accent,
            textColor: t.colors.foreground,
          },
          active: {
            bg: t.colors.press,
            textColor: t.colors.foreground,
          },
        },
        highlighted: {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
          fontWeight: t.fontWeight.semibold,
          edgeRules: {
            bottom: { width: t.stroke.hairline, color: t.colors.accent },
          },
        },
        readonly: {
          cursor: 'default',
          hover: null,
          active: null,
        },
        disabled: {
          bg: t.colors.transparent,
          borderColor: t.colors.transparent,
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
        focused: {
          focusRing,
        },
      },
      whenStates: [
        {
          all: ['selected', 'highlighted'],
          style: {
            bg: t.colors.selected,
            borderColor: t.colors.accent,
            textColor: t.colors.foreground,
            fontWeight: t.fontWeight.semibold,
            opacity: t.opacity.full,
            edgeRules: {
              bottom: { width: t.stroke.strong, color: t.colors.accent },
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
        {
          all: ['highlighted', 'disabled'],
          style: {
            bg: t.colors.transparent,
            borderColor: t.colors.rule,
            textColor: t.colors.disabled,
            opacity: t.opacity.disabled,
            edgeRules: null,
          },
        },
      ],
    },
    todayMarker: {
      base: {
        width: t.space.s4,
        height: t.space.s4,
        radius: t.radius.pill,
        bg: t.colors.accent,
      },
      states: {
        selected: {
          bg: t.colors.foreground,
        },
        disabled: {
          bg: t.colors.disabled,
        },
      },
    },
    footer: {
      base: {
        width: 'full',
        padding: { top: t.space.s6 },
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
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

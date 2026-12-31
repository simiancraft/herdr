/**
 * Neutral skin definition for `segmented-control`.
 *
 * Renders a single 28/32px plate strip with a 1px outer border and 1px
 * inter-segment divider rules, 8/12px horizontal padding by compact or regular
 * density, an active segment using the selected fill with a 2px accent bottom
 * baseline and foreground ink, and a reserved inset focus frame so moving
 * keyboard focus never shifts segment width.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

export function buildNeutralSegmentedControlSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = segmentedFocusRing(t);
  return {
    root: {
      base: {
        height: t.density.regular.hitH,
        alignItems: 'stretch',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.none,
        overflowHidden: true,
      },
      densities: {
        compact: {
          height: t.density.compact.hitH,
        },
        regular: {
          height: t.density.regular.hitH,
        },
      },
      sizes: {
        xs: { height: t.control.xsH },
        sm: { height: t.control.smH },
        md: { height: t.control.mdH },
        lg: { height: t.control.lgH },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    segment: {
      base: {
        height: 'full',
        padding: { x: t.density.regular.insetX },
        gap: t.space.s4,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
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
          textColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.insetX },
        },
        regular: {
          padding: { x: t.density.regular.insetX },
        },
      },
      sizes: {
        xs: {
          padding: { x: t.space.s6 },
          textSize: t.fontSize.xs,
        },
        sm: {
          padding: { x: t.space.s8 },
          textSize: t.fontSize.xs,
        },
        md: {
          padding: { x: t.space.s12 },
          textSize: t.fontSize.sm,
        },
        lg: {
          padding: { x: t.space.s16 },
          textSize: t.fontSize.md,
        },
      },
      states: {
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
          active: {
            bg: t.colors.press,
            textColor: t.colors.foreground,
          },
        },
        readonly: {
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
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
          },
        },
      ],
    },
    glyph: {
      base: {
        transitions: [{ property: 'top', duration: t.motion.fastMs, easing: 'ease-out' }],
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
      },
    },
    label: {
      base: {
        transitions: [{ property: 'top', duration: t.motion.fastMs, easing: 'ease-out' }],
        truncate: true,
      },
    },
    divider: {
      base: {
        width: t.stroke.hairline,
        height: 'full',
        flexShrink: t.space.s0,
        bg: t.colors.rule,
      },
    },
  };
}

function segmentedFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    radius: t.radius.none,
  };
}

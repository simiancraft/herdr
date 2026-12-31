/**
 * Neutral default skin rules for the `tag` component.
 *
 * Plate strip with a 1px structural rule, control typography (12/16 medium),
 * 4px internal gap, and 6px compact / 8px regular horizontal inset. Passive
 * tags remain free of hover and press patches; interactive main buttons and
 * square 28/32 remove buttons carry independent hover, press, and inset focus
 * framing, while selected state applies cyan left and bottom edge rules only
 * on selectable parts.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `tag`. */
export function buildNeutralTagSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildTagFocusRing(t, t.space.s0);
  const selectedFocusRing = buildTagFocusRing(t, t.stroke.strong);

  return {
    root: {
      base: {
        position: 'relative',
        minWidth: t.space.s0,
        minHeight: t.density.regular.hitH,
        padding: { x: t.space.s8 },
        gap: t.space.s4,
        alignItems: 'center',
        overflowHidden: true,
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.none,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.space.s6 },
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.space.s8 },
        },
      },
      variants: {
        passive: {},
        'passive-removable-compact': {
          padding: { left: t.space.s6, right: t.space.s0 },
        },
        'passive-removable-regular': {
          padding: { left: t.space.s8, right: t.space.s0 },
        },
        interactive: {
          padding: t.space.s0,
          gap: t.space.s0,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    action: {
      base: {
        position: 'relative',
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        height: t.density.regular.hitH,
        padding: { x: t.space.s8 },
        gap: t.space.s4,
        alignItems: 'center',
        overflowHidden: true,
        bg: t.colors.transparent,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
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
          height: t.density.compact.hitH,
          padding: { x: t.space.s6 },
        },
        regular: {
          height: t.density.regular.hitH,
          padding: { x: t.space.s8 },
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
          hover: {
            bg: t.colors.selectedHover,
          },
          active: {
            bg: t.colors.press,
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
            focusRing: selectedFocusRing,
          },
        },
      ],
    },
    glyph: {
      base: {
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
          textSize: t.fontSize.xs,
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
          textSize: t.fontSize.sm,
        },
      },
      tones: {
        neutral: { textColor: t.colors.soft },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
      states: {
        selected: {
          textColor: t.colors.foreground,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    label: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        selected: {
          textColor: t.colors.foreground,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    remove: {
      base: {
        position: 'relative',
        width: t.density.regular.hitH,
        height: t.density.regular.hitH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: { left: t.stroke.hairline },
        borderColor: t.colors.rule,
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
          width: t.density.compact.hitH,
          height: t.density.compact.hitH,
        },
        regular: {
          width: t.density.regular.hitH,
          height: t.density.regular.hitH,
        },
      },
      states: {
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
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: t.density.regular.indicator,
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
      densities: {
        compact: {
          minWidth: t.density.compact.indicator,
        },
        regular: {
          minWidth: t.density.regular.indicator,
        },
      },
    },
  };
}

function buildTagFocusRing(t: KitTokens, inset: number): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset,
    radius: t.radius.none,
  };
}

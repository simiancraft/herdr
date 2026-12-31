/**
 * Neutral default skin rules for the `toast` component.
 *
 * Uses `KitTokens` exclusively: opaque floating surface, 1px edge border with
 * a 2px tone-coded left edge rule, grayscale-distinct tone symbols, wrapping
 * description copy, monospace readout timestamp, compact and regular
 * densities, and a reserved inset focus frame on the dismiss button.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

const TOAST_MAX_WIDTH_COMPACT = 340;
const TOAST_MAX_WIDTH_REGULAR = 380;

/** Builds the neutral skin part table for `toast`. */
export function buildNeutralToastSkin(t: KitTokens): ComponentSkinParts {
  const dismissFocusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.xs,
  };

  return {
    region: {
      base: {
        width: 'full',
        maxWidth: TOAST_MAX_WIDTH_REGULAR,
        gap: t.space.s8,
        alignItems: 'stretch',
      },
      densities: {
        compact: {
          maxWidth: TOAST_MAX_WIDTH_COMPACT,
          gap: t.space.s6,
        },
        regular: {
          maxWidth: TOAST_MAX_WIDTH_REGULAR,
          gap: t.space.s8,
        },
      },
      variants: {
        inline: {},
        'top-right': {
          position: 'absolute',
          inset: { top: t.space.s16, right: t.space.s16 },
        },
        'top-left': {
          position: 'absolute',
          inset: { top: t.space.s16, left: t.space.s16 },
        },
        'bottom-right': {
          position: 'absolute',
          inset: { bottom: t.space.s16, right: t.space.s16 },
        },
        'bottom-left': {
          position: 'absolute',
          inset: { bottom: t.space.s16, left: t.space.s16 },
        },
      },
    },
    root: {
      base: {
        width: 'full',
        padding: { x: t.space.s12, y: t.space.s10 },
        gap: t.space.s10,
        alignItems: 'start',
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        shadow: 'md',
        edgeRules: {
          left: { width: t.stroke.strong, color: t.colors.soft },
        },
      },
      densities: {
        compact: {
          padding: { x: t.space.s10, y: t.space.s8 },
          gap: t.space.s8,
        },
        regular: {
          padding: { x: t.space.s12, y: t.space.s10 },
          gap: t.space.s10,
        },
      },
      tones: {
        neutral: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.soft },
          },
        },
        info: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.info },
          },
        },
        accent: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
        },
        success: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.success },
          },
        },
        warning: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.warning },
          },
        },
        danger: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.danger },
          },
        },
      },
    },
    symbol: {
      base: {
        width: t.control.iconMd,
        height: t.control.iconMd,
        margin: { top: t.space.s2 },
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.bold,
        glyph: {
          text: '●',
          color: t.colors.soft,
          size: t.control.iconMd,
        },
      },
      tones: {
        neutral: {
          textColor: t.colors.soft,
          glyph: { text: '●', color: t.colors.soft, size: t.control.iconMd },
        },
        info: {
          textColor: t.colors.info,
          glyph: { text: 'ℹ', color: t.colors.info, size: t.control.iconMd },
        },
        accent: {
          textColor: t.colors.accent,
          glyph: { text: '◆', color: t.colors.accent, size: t.control.iconMd },
        },
        success: {
          textColor: t.colors.success,
          glyph: { text: '✓', color: t.colors.success, size: t.control.iconMd },
        },
        warning: {
          textColor: t.colors.warning,
          glyph: { text: '!', color: t.colors.warning, size: t.control.iconMd },
        },
        danger: {
          textColor: t.colors.danger,
          glyph: { text: '×', color: t.colors.danger, size: t.control.iconMd },
        },
      },
    },
    content: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        gap: t.space.s4,
      },
      densities: {
        compact: {
          gap: t.space.s2,
        },
        regular: {
          gap: t.space.s4,
        },
      },
    },
    title: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.title,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.md,
        },
        regular: {
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.title,
        },
      },
    },
    description: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
      },
    },
    timestamp: {
      base: {
        flexShrink: t.space.s0,
        fontFamily: READOUT_FONT,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.regular,
      },
    },
    action: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        gap: t.space.s6,
      },
    },
    dismiss: {
      base: {
        position: 'relative',
        width: t.density.regular.hitH,
        height: t.density.regular.hitH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        radius: t.radius.xs,
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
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
        focused: {
          focusRing: dismissFocusRing,
        },
      },
    },
  };
}

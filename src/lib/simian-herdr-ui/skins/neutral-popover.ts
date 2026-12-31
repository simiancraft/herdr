/**
 * Neutral default skin rules for the `popover` component.
 *
 * Uses `KitTokens` exclusively: an opaque panel surface with a 1px edge border,
 * compact/regular padding (8/10) and maximum width (260/300), crisp header and
 * footer dividers, and a reserved inset focus frame on both trigger and close
 * controls.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const POPOVER_MAX_WIDTH_COMPACT = 260;
const POPOVER_MAX_WIDTH_REGULAR = 300;

/**
 * Builds the neutral skin part table for `popover`.
 */
export function buildNeutralPopoverSkin(t: KitTokens): ComponentSkinParts {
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
        position: 'relative',
        alignItems: 'center',
      },
    },
    trigger: {
      base: {
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.borderStrong,
        },
        active: {
          bg: t.colors.selected,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
          gap: t.space.s4,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
          gap: t.space.s6,
        },
      },
      variants: {
        default: {},
        custom: {
          minHeight: t.space.s0,
          padding: t.space.s0,
          bg: t.colors.transparent,
          borderWidth: t.stroke.none,
          borderColor: t.colors.transparent,
          radius: t.radius.none,
          hover: null,
          active: null,
        },
      },
      states: {
        open: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
        },
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
      compoundStates: {
        'custom:open': {
          bg: t.colors.transparent,
          borderColor: t.colors.transparent,
        },
      },
    },
    surface: {
      base: {
        maxWidth: POPOVER_MAX_WIDTH_REGULAR,
        padding: t.space.s10,
        gap: t.space.s8,
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        shadow: 'md',
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.md,
        cursor: 'default',
      },
      densities: {
        compact: {
          maxWidth: POPOVER_MAX_WIDTH_COMPACT,
          padding: t.space.s8,
          gap: t.space.s6,
        },
        regular: {
          maxWidth: POPOVER_MAX_WIDTH_REGULAR,
          padding: t.space.s10,
          gap: t.space.s8,
        },
      },
      variants: {
        bottom_left: { margin: { top: t.space.s4 } },
        bottom_right: { margin: { top: t.space.s4 } },
        bottom_center: { margin: { top: t.space.s4 } },
        top_left: { margin: { bottom: t.space.s4 } },
        top_right: { margin: { bottom: t.space.s4 } },
        top_center: { margin: { bottom: t.space.s4 } },
        left_center: { margin: { right: t.space.s4 } },
        right_center: { margin: { left: t.space.s4 } },
      },
    },
    header: {
      base: {
        width: 'full',
        alignItems: 'center',
        justifyContent: 'between',
        gap: t.space.s8,
        padding: { bottom: t.space.s6 },
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          gap: t.space.s6,
          padding: { bottom: t.space.s4 },
        },
        regular: {
          gap: t.space.s8,
          padding: { bottom: t.space.s6 },
        },
      },
    },
    title: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        truncate: 'end',
        textColor: t.colors.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        fontWeight: t.fontWeight.semibold,
      },
    },
    description: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.regular,
      },
    },
    body: {
      base: {
        width: 'full',
        gap: t.space.s6,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.md,
      },
      densities: {
        compact: {
          gap: t.space.s4,
        },
        regular: {
          gap: t.space.s6,
        },
      },
    },
    footer: {
      base: {
        width: 'full',
        alignItems: 'center',
        justifyContent: 'end',
        gap: t.space.s8,
        padding: { top: t.space.s6 },
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
      densities: {
        compact: {
          gap: t.space.s6,
          padding: { top: t.space.s4 },
        },
        regular: {
          gap: t.space.s8,
          padding: { top: t.space.s6 },
        },
      },
    },
    close: {
      base: {
        width: t.control.xsH,
        height: t.control.xsH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.xs,
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.border,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
        },
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
  };
}

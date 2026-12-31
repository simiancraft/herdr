/**
 * Neutral default skin rules for the `menu` component.
 *
 * Uses `KitTokens` exclusively: an opaque panel/plate surface with a 1px edge
 * border, subtle hover and active plate fills on enabled rows, danger tone ink
 * for destructive actions, disabled muted ink, and a reserved inset focus ring.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const MENU_MIN_WIDTH_COMPACT = 200;
const MENU_MIN_WIDTH_REGULAR = 240;

/** Builds the neutral skin part table for `menu`. */
export function buildNeutralMenuSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildMenuFocusRing(t);
  const interactiveRow = buildMenuRowRule(t, focusRing);

  return {
    root: {
      base: {
        minWidth: MENU_MIN_WIDTH_REGULAR,
        padding: t.space.s4,
        gap: t.space.s2,
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.md,
        shadow: 'md',
      },
      densities: {
        compact: {
          minWidth: MENU_MIN_WIDTH_COMPACT,
          padding: t.space.s3,
          gap: t.space.s1,
        },
        regular: {
          minWidth: MENU_MIN_WIDTH_REGULAR,
          padding: t.space.s4,
          gap: t.space.s2,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    groupLabel: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s4 },
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s2 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s4 },
        },
      },
    },
    separator: {
      base: {
        width: 'full',
        height: t.stroke.hairline,
        margin: { y: t.space.s4 },
        bg: t.colors.rule,
        flexShrink: t.space.s0,
      },
      densities: {
        compact: {
          margin: { y: t.space.s2 },
        },
        regular: {
          margin: { y: t.space.s4 },
        },
      },
    },
    item: interactiveRow,
    checkboxItem: interactiveRow,
    radioItem: interactiveRow,
    indicator: {
      base: {
        flexShrink: t.space.s0,
        width: t.density.regular.indicator,
        height: t.density.regular.indicator,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.accent,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.bold,
      },
      densities: {
        compact: {
          width: t.density.compact.indicator,
          height: t.density.compact.indicator,
        },
        regular: {
          width: t.density.regular.indicator,
          height: t.density.regular.indicator,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    glyph: {
      base: {
        flexShrink: t.space.s0,
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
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
        danger: { textColor: t.colors.danger },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    label: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        truncate: 'end',
      },
      tones: {
        neutral: { textColor: t.colors.foreground },
        danger: { textColor: t.colors.danger },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    shortcut: {
      base: {
        flexShrink: t.space.s0,
        margin: { left: t.space.s12 },
        alignItems: 'center',
        justifyContent: 'end',
      },
    },
  };
}

function buildMenuFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.sm,
  };
}

function buildMenuRowRule(t: KitTokens, focusRing: SkinFocusRingSpec) {
  return {
    base: {
      width: 'full' as const,
      minHeight: t.density.regular.hitH,
      padding: { x: t.density.regular.rowInsetX, y: t.space.s4 },
      gap: t.space.s8,
      alignItems: 'center' as const,
      bg: t.colors.transparent,
      radius: t.radius.sm,
      textColor: t.colors.foreground,
      textSize: t.fontSize.sm,
      lineHeight: t.lineHeight.md,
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
        minHeight: t.density.compact.hitH,
        padding: { x: t.density.compact.rowInsetX, y: t.space.s2 },
        gap: t.space.s6,
      },
      regular: {
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s4 },
        gap: t.space.s8,
      },
    },
    tones: {
      neutral: {},
      danger: {
        textColor: t.colors.danger,
        hover: {
          bg: t.colors.dangerSubtle,
          textColor: t.colors.danger,
        },
        active: {
          bg: t.colors.dangerSubtle,
          textColor: t.colors.danger,
        },
      },
    },
    states: {
      focused: {
        bg: t.colors.plate,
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
    whenStates: [
      {
        all: ['focused'] as const,
        tone: 'danger' as const,
        style: {
          bg: t.colors.dangerSubtle,
          textColor: t.colors.danger,
          focusRing,
        },
      },
      {
        all: ['disabled'] as const,
        tone: 'danger' as const,
        style: {
          textColor: t.colors.disabled,
        },
      },
    ],
  };
}

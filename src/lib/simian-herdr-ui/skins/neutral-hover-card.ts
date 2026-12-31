/**
 * Neutral default skin rules for the `hover-card` component.
 *
 * Uses `KitTokens` exclusively for a plate preview surface with a 1px edge
 * border, surface header band with glyph tile and stacked identity text,
 * compact/regular width and inset scales, ruled footer action bar, and
 * non-shifting warm focus frames on interactive triggers.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const HOVER_CARD_MIN_WIDTH_COMPACT = 248;
const HOVER_CARD_MIN_WIDTH_REGULAR = 280;
const HOVER_CARD_MAX_WIDTH_COMPACT = 320;
const HOVER_CARD_MAX_WIDTH_REGULAR = 360;

/** Builds the neutral skin part table for `hover-card`. */
export function buildNeutralHoverCardSkin(t: KitTokens): ComponentSkinParts {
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
        alignItems: 'center',
        gap: t.space.s6,
        padding: { x: t.space.s8, y: t.space.s4 },
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.none,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.rule,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          padding: { x: t.space.s6, y: t.space.s3 },
        },
        regular: {
          padding: { x: t.space.s8, y: t.space.s4 },
        },
      },
      states: {
        open: {
          bg: t.colors.selected,
          borderColor: t.colors.edge,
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
    surface: {
      base: {
        minWidth: HOVER_CARD_MIN_WIDTH_REGULAR,
        maxWidth: HOVER_CARD_MAX_WIDTH_REGULAR,
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.none,
        shadow: 'md',
        overflowHidden: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
        cursor: 'default',
      },
      densities: {
        compact: {
          minWidth: HOVER_CARD_MIN_WIDTH_COMPACT,
          maxWidth: HOVER_CARD_MAX_WIDTH_COMPACT,
        },
        regular: {
          minWidth: HOVER_CARD_MIN_WIDTH_REGULAR,
          maxWidth: HOVER_CARD_MAX_WIDTH_REGULAR,
        },
      },
      tones: {
        neutral: {},
        accent: { borderColor: t.colors.accent },
        info: { borderColor: t.colors.info },
        success: { borderColor: t.colors.success },
        warning: { borderColor: t.colors.warning },
        danger: { borderColor: t.colors.danger },
      },
    },
    header: {
      base: {
        width: 'full',
        alignItems: 'center',
        gap: t.space.s10,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        bg: t.colors.surface,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          gap: t.space.s8,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
        },
        regular: {
          gap: t.space.s10,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        },
      },
    },
    glyph: {
      base: {
        width: t.density.regular.discSize,
        height: t.density.regular.discSize,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.none,
        textColor: t.colors.accent,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          width: t.density.compact.discSize,
          height: t.density.compact.discSize,
        },
        regular: {
          width: t.density.regular.discSize,
          height: t.density.regular.discSize,
        },
      },
      tones: {
        neutral: { textColor: t.colors.foreground },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
    },
    eyebrow: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.muted,
        textSize: t.fontSize.nano,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.semibold,
      },
      tones: {
        neutral: {},
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
    },
    title: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        fontWeight: t.fontWeight.semibold,
      },
    },
    subtitle: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
    },
    body: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s8,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
          gap: t.space.s6,
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
          gap: t.space.s8,
        },
      },
    },
    footer: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s8 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'end',
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s6 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s8 },
        },
      },
    },
  };
}

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** What the neutral skin draws the same in `search` and in the search bar of `command`. */
export function neutralSearchField(t: KitTokens, focusRing: SkinFocusRingSpec) {
  return {
    glyph: {
      base: {
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.muted,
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
      states: {
        active: {
          textColor: t.colors.accent,
        },
        focused: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    clear: {
      base: {
        position: 'relative',
        width: t.density.regular.discSize,
        height: t.density.regular.discSize,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        radius: t.radius.xs,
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
          width: t.density.compact.discSize,
          height: t.density.compact.discSize,
          textSize: t.fontSize.xs,
        },
        regular: {
          width: t.density.regular.discSize,
          height: t.density.regular.discSize,
          textSize: t.fontSize.sm,
        },
      },
      states: {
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
    count: {
      base: {
        flexShrink: t.space.s0,
        fontFamily: READOUT_FONT,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      tones: {
        neutral: { textColor: t.colors.muted },
        warning: { textColor: t.colors.warning },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
  } satisfies ComponentSkinParts;
}

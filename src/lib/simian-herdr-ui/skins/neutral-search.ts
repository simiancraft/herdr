/**
 * Neutral default skin for `search`.
 *
 * Recessed well bar with 28/32px compact and regular heights, accent-tinted
 * leading glyph when focused or non-empty, monospace caption match counter,
 * inline pending spinner, square clear button, and reserved inset focus ring.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part table for `search`. */
export function buildNeutralSearchSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildSearchFocusRing(t);
  return {
    root: {
      base: {
        position: 'relative',
        width: 'full',
        minWidth: t.space.s0,
        height: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        hover: {
          borderColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          height: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
          gap: t.space.s4,
        },
        regular: {
          height: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
          gap: t.space.s6,
        },
      },
      states: {
        readonly: {
          bg: t.colors.surface,
          borderColor: t.colors.border,
          hover: null,
        },
        invalid: {
          borderColor: t.colors.danger,
        },
        focused: {
          borderColor: t.colors.accent,
          focusRing,
        },
        disabled: {
          bg: t.colors.surface,
          borderColor: t.colors.rule,
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
    icon: {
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
    input: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        height: 'full',
        alignItems: 'center',
        overflowHidden: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      states: {
        readonly: {
          cursor: 'default',
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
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
    spinner: {
      base: {
        width: t.density.regular.indicator,
        height: t.density.regular.indicator,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          size: t.density.regular.indicator,
          color: t.colors.accent,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.indicator,
          height: t.density.compact.indicator,
          pendingIndicator: {
            size: t.density.compact.indicator,
          },
        },
        regular: {
          width: t.density.regular.indicator,
          height: t.density.regular.indicator,
          pendingIndicator: {
            size: t.density.regular.indicator,
          },
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
          pendingIndicator: {
            color: t.colors.disabled,
          },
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
    shortcut: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
      },
    },
  };
}

function buildSearchFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };
}

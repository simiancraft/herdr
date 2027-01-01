/**
 * Neutral default skin for `search`.
 *
 * Recessed well bar with 28/32px compact and regular heights, accent-tinted
 * leading glyph when focused or non-empty, monospace caption match counter,
 * inline pending spinner, square clear button, and reserved inset focus ring.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { neutralSearchField } from './neutral-search-field.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `search`. */
export function buildNeutralSearchSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildSearchFocusRing(t);
  const field = neutralSearchField(t, focusRing);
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
    icon: field.glyph,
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
    count: field.count,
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
    clear: field.clear,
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

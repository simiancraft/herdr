/**
 * Neutral default skin for `virtual-list`.
 *
 * Renders a square-edged glass and well frame with a 1px rule border, a
 * monospace summary header, a reserved non-shifting inset focus ring on the
 * viewport, an active plate highlight on the highlighted keyboard target row,
 * and a 2px cyan left edge rule on committed selected rows.
 */

import type { ComponentSkinParts, SkinEdgeRules, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `virtual-list`. */
export function buildNeutralVirtualListSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildVirtualListFocusRing(t);
  const selectedEdge: SkinEdgeRules = {
    left: { width: t.stroke.strong, color: t.colors.accent },
  };

  return {
    root: {
      base: {
        width: 'full',
        bg: t.colors.glass,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.none,
        overflowHidden: true,
      },
      variants: {
        default: {},
        well: {
          bg: t.colors.well,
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
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.well,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontFamily: READOUT_FONT,
        fontWeight: t.fontWeight.medium,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        },
      },
    },
    viewport: {
      base: {
        position: 'relative',
        width: 'full',
        bg: t.colors.well,
        radius: t.radius.none,
        overflowHidden: true,
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          cursor: 'not-allowed',
        },
      },
    },
    row: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s4 },
        gap: t.space.s8,
        alignItems: 'center',
        bg: t.colors.transparent,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
        textColor: t.colors.foreground,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s2 },
          gap: t.space.s6,
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s4 },
          gap: t.space.s8,
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: selectedEdge,
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
        },
        highlighted: {
          bg: t.colors.plate,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.plate,
          textColor: t.colors.foreground,
        },
        disabled: {
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
      whenStates: [
        {
          all: ['selected', 'highlighted'],
          style: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
            edgeRules: selectedEdge,
          },
        },
        {
          all: ['selected', 'disabled'],
          style: {
            edgeRules: selectedEdge,
          },
        },
      ],
    },
    glyph: {
      base: {
        flexShrink: t.space.s0,
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        fontFamily: READOUT_FONT,
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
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
    title: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.md,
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
    subtitle: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.regular,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    meta: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontFamily: READOUT_FONT,
        fontWeight: t.fontWeight.medium,
      },
      tones: {
        neutral: { textColor: t.colors.soft },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: {
          textColor: t.colors.warning,
          fontWeight: t.fontWeight.semibold,
        },
        danger: {
          textColor: t.colors.danger,
          fontWeight: t.fontWeight.semibold,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    empty: {
      base: {
        width: 'full',
        height: 'full',
        padding: t.space.s16,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.muted,
        textSize: t.fontSize.sm,
        fontFamily: READOUT_FONT,
      },
    },
  };
}

function buildVirtualListFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };
}

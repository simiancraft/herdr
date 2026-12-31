/**
 * Neutral default skin rules for the `tree` component.
 *
 * Uses `KitTokens` exclusively: glass or surface outer frame, plate
 * `ancestryBar` header with a 1px bottom border and monospace readout trail,
 * 2px accent left edge rule on committed selected `treeitem` rows, plate
 * active highlight, warm inset focus frame (inset past the 2px accent rule
 * when both selected and focused), and a reserved fixed-width chevron slot
 * so branch and leaf labels align cleanly at every nesting depth.
 */

import type { ComponentSkinParts, SkinEdgeRules, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `tree`. */
export function buildNeutralTreeSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildTreeFocusRing(t);
  const selectedEdge: SkinEdgeRules = {
    left: { width: t.stroke.strong, color: t.colors.accent },
  };

  return {
    root: {
      base: {
        width: 'full',
        bg: t.colors.glass,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        overflowHidden: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
      },
      variants: {
        glass: {
          bg: t.colors.glass,
        },
        surface: {
          bg: t.colors.surface,
        },
      },
      states: {
        readonly: {
          bg: t.colors.surface,
        },
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    ancestryBar: {
      base: {
        width: 'full',
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.border,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
          gap: t.space.s6,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
          gap: t.space.s8,
        },
      },
    },
    ancestryTrail: {
      base: {
        minWidth: t.space.s0,
        flexGrow: t.space.s1,
        alignItems: 'center',
        overflowHidden: true,
        truncate: true,
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
    },
    ancestryDetail: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
        fontFamily: READOUT_FONT,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.regular,
      },
    },
    tree: {
      base: {
        width: 'full',
        padding: { y: t.space.s4 },
        gap: t.space.s1,
        bg: t.colors.transparent,
      },
    },
    item: {
      base: {
        position: 'relative',
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s6,
        alignItems: 'center',
        bg: t.colors.transparent,
        textColor: t.colors.foreground,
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
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
          gap: t.space.s4,
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
          gap: t.space.s6,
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
          active: {
            bg: t.colors.press,
            textColor: t.colors.foreground,
          },
        },
        active: {
          bg: t.colors.plate,
          textColor: t.colors.foreground,
        },
        readonly: {
          cursor: 'default',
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
          all: ['selected', 'active'],
          style: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
            edgeRules: selectedEdge,
          },
        },
        {
          all: ['selected', 'focused'],
          style: {
            edgeRules: selectedEdge,
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
          },
        },
        {
          all: ['selected', 'active', 'focused'],
          style: {
            bg: t.colors.selectedHover,
            edgeRules: selectedEdge,
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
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
    chevron: {
      base: {
        flexShrink: t.space.s0,
        width: t.density.regular.indicator,
        height: t.density.regular.indicator,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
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
      variants: {
        branch: {
          cursor: 'pointer',
          hover: {
            textColor: t.colors.foreground,
          },
        },
        leaf: {
          cursor: 'default',
        },
      },
      states: {
        open: {
          textColor: t.colors.foreground,
        },
        selected: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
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
        minWidth: t.space.s0,
        flexGrow: t.space.s1,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        selected: {
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.semibold,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    detail: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.regular,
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
    empty: {
      base: {
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        },
      },
    },
  };
}

function buildTreeFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };
}

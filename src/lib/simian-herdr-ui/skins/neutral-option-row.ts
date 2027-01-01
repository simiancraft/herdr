import type { ComponentSkinParts, SkinEdgeRules, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** What the neutral skin draws the same in every list of options one can choose from. */
export function neutralOptionRow(t: KitTokens) {
  const selectedEdge: SkinEdgeRules = {
    left: { width: t.stroke.strong, color: t.colors.accent },
  };

  return {
    groupLabel: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, top: t.space.s6, bottom: t.space.s2 },
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, top: t.space.s4, bottom: t.space.s2 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, top: t.space.s6, bottom: t.space.s2 },
        },
      },
    },
    option: {
      base: {
        position: 'relative',
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        bg: t.colors.plate,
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
          gap: t.space.s6,
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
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
        active: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
        readonly: {
          cursor: 'default',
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
    description: {
      base: {
        minWidth: t.space.s0,
        truncate: 'end',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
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
        fontWeight: t.fontWeight.medium,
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
  } satisfies ComponentSkinParts;
}

/** The option of `neutralOptionRow` where the row itself takes the keys, as in `listbox` and `tree`. */
export function neutralFocusableOption(t: KitTokens, focusRing: SkinFocusRingSpec) {
  const { option } = neutralOptionRow(t);
  const { selected } = option.states;
  // Past the edge that marks the selected option.
  const ringPastEdge = { ...focusRing, inset: t.stroke.strong };
  return {
    ...option,
    states: {
      ...option.states,
      selected: {
        ...selected,
        active: { bg: t.colors.press, textColor: t.colors.foreground },
      },
      focused: { focusRing },
    },
    whenStates: [
      ...option.whenStates,
      {
        all: ['selected', 'focused'],
        style: { edgeRules: selected.edgeRules, focusRing: ringPastEdge },
      },
    ],
  } satisfies ComponentSkinParts[string];
}

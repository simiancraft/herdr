/**
 * Neutral default skin rules for the `listbox` component.
 *
 * Keeps committed selection visually distinct from the active keyboard target:
 * committed `selected` rows carry a 2px accent left edge rule, tinted surface,
 * and accent check indicator; uncommitted `active` keyboard targets carry a
 * plate background highlight; keyboard `focused` rows add a warm inset focus
 * frame (inset past the 2px accent rule when both selected and focused).
 */

import type { ComponentSkinParts, SkinEdgeRules, SkinFocusRingSpec } from './contract.ts';
import { neutralOptionRow } from './neutral-option-row.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part map for `listbox`. */
export function buildNeutralListboxSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildListboxFocusRing(t);
  const selectedEdge: SkinEdgeRules = {
    left: { width: t.stroke.strong, color: t.colors.accent },
  };

  const row = neutralOptionRow(t);

  return {
    root: {
      base: {
        width: 'full',
        padding: { y: t.space.s4 },
        gap: t.space.s1,
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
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
    groupLabel: row.groupLabel,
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
          active: {
            bg: t.colors.press,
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
      variants: {
        multiple: {
          bg: t.colors.well,
          borderWidth: t.stroke.hairline,
          borderColor: t.colors.edge,
          radius: t.radius.xs,
        },
      },
      states: {
        selected: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
      compoundStates: {
        'multiple:selected': {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
        },
      },
    },
    glyph: row.glyph,
    label: row.label,
    description: row.description,
    meta: row.meta,
    empty: row.empty,
  };
}

function buildListboxFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };
}

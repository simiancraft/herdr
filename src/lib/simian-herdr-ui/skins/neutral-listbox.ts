/**
 * Neutral default skin rules for the `listbox` component.
 *
 * Keeps committed selection visually distinct from the active keyboard target:
 * committed `selected` rows carry a 2px accent left edge rule, tinted surface,
 * and accent check indicator; uncommitted `active` keyboard targets carry a
 * plate background highlight; keyboard `focused` rows add a warm inset focus
 * frame (inset past the 2px accent rule when both selected and focused).
 */

import type { ComponentSkinParts } from './contract.ts';
import { neutralFocusRing } from './neutral-focus-ring.ts';
import { neutralFocusableOption, neutralOptionRow } from './neutral-option-row.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part map for `listbox`. */
export function buildNeutralListboxSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = neutralFocusRing(t, { inset: t.space.s0, radius: t.radius.none });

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
    option: neutralFocusableOption(t, focusRing),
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

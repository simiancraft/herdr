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

import type { ComponentSkinParts } from './contract.ts';
import { neutralFocusRing } from './neutral-focus-ring.ts';
import { neutralFocusableOption, neutralOptionRow } from './neutral-option-row.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `tree`. */
export function buildNeutralTreeSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = neutralFocusRing(t, { inset: t.space.s0, radius: t.radius.none });

  const row = neutralOptionRow(t);
  const option = neutralFocusableOption(t, focusRing);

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
      ...option,
      base: { ...option.base, gap: t.space.s6, bg: t.colors.transparent },
      densities: {
        compact: { ...option.densities.compact, gap: t.space.s4 },
        regular: { ...option.densities.regular, gap: t.space.s6 },
      },
      states: {
        ...option.states,
        active: { bg: t.colors.plate, textColor: t.colors.foreground },
      },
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
    glyph: row.glyph,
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
    empty: row.empty,
  };
}

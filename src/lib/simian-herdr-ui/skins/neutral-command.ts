/**
 * Neutral default skin rules for the `command` palette component.
 *
 * Uses `KitTokens` exclusively: an opaque popover frame with a 1px edge border,
 * plate search header with a bottom 1px rule, active highlighted command rows
 * with a 2px cyan left edge rule and selected plate fill, muted ink for
 * disabled commands, monospace result count readout, and a reserved inset
 * focus frame on focusable controls.
 */

import type { ComponentSkinParts } from './contract.ts';
import { neutralFocusRing } from './neutral-focus-ring.ts';
import { neutralOptionRow } from './neutral-option-row.ts';
import { neutralSearchField } from './neutral-search-field.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

const COMMAND_MAX_WIDTH_COMPACT = 440;
const COMMAND_MAX_WIDTH_REGULAR = 520;

/** Builds the neutral skin part table for `command`. */
export function buildNeutralCommandSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = neutralFocusRing(t, { inset: t.space.s0, radius: t.radius.none });
  const field = neutralSearchField(t, focusRing);
  const row = neutralOptionRow(t);
  const highlighted = row.option.states.selected;

  return {
    root: {
      base: {
        width: 'full',
        maxWidth: COMMAND_MAX_WIDTH_REGULAR,
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.md,
        shadow: 'lg',
        overflowHidden: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          maxWidth: COMMAND_MAX_WIDTH_COMPACT,
        },
        regular: {
          maxWidth: COMMAND_MAX_WIDTH_REGULAR,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    searchBar: {
      base: {
        position: 'relative',
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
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
        focused: {
          focusRing,
        },
        disabled: {
          bg: t.colors.surface,
          cursor: 'not-allowed',
        },
      },
    },
    searchGlyph: field.glyph,
    input: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        minHeight: t.density.regular.hitH,
        alignItems: 'center',
        overflowHidden: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
        },
        regular: {
          minHeight: t.density.regular.hitH,
        },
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
    clearButton: field.clear,
    countReadout: field.count,
    list: {
      base: {
        width: 'full',
        padding: { y: t.space.s4 },
        gap: t.space.s2,
        bg: t.colors.popover,
      },
      densities: {
        compact: {
          padding: { y: t.space.s2 },
          gap: t.space.s1,
        },
        regular: {
          padding: { y: t.space.s4 },
          gap: t.space.s2,
        },
      },
    },
    group: {
      base: {
        width: 'full',
        gap: t.space.s1,
        padding: { bottom: t.space.s4 },
      },
      densities: {
        compact: {
          padding: { bottom: t.space.s2 },
        },
        regular: {
          padding: { bottom: t.space.s4 },
        },
      },
    },
    groupLabel: {
      ...row.groupLabel,
      base: { ...row.groupLabel.base, lineHeight: t.lineHeight.tight },
    },
    item: {
      base: { ...row.option.base, bg: t.colors.transparent },
      densities: row.option.densities,
      states: {
        selected: {
          ...highlighted,
          active: { bg: t.colors.press, textColor: t.colors.foreground },
        },
        active: highlighted,
        disabled: row.option.states.disabled,
      },
    },
    itemGlyph: {
      ...row.glyph,
      states: {
        selected: { textColor: t.colors.accent },
        active: { textColor: t.colors.accent },
        disabled: row.glyph.states.disabled,
      },
    },
    itemLabel: {
      ...row.label,
      states: { ...row.label.states, active: row.label.states.selected },
    },
    itemDescription: row.description,
    itemShortcut: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
        margin: { left: t.space.s8 },
      },
      densities: {
        compact: {
          margin: { left: t.space.s6 },
        },
        regular: {
          margin: { left: t.space.s8 },
        },
      },
    },
    empty: {
      base: {
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s16 },
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.muted,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.md,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s10 },
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s16 },
        },
      },
    },
    footer: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.plate,
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
          gap: t.space.s6,
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
          gap: t.space.s8,
        },
      },
    },
  };
}

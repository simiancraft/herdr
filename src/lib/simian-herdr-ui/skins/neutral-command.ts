/**
 * Neutral default skin rules for the `command` palette component.
 *
 * Uses `KitTokens` exclusively: an opaque popover frame with a 1px edge border,
 * plate search header with a bottom 1px rule, active highlighted command rows
 * with a 2px cyan left edge rule and selected plate fill, muted ink for
 * disabled commands, monospace result count readout, and a reserved inset
 * focus frame on focusable controls.
 */

import type { ComponentSkinParts, SkinEdgeRules, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

const COMMAND_MAX_WIDTH_COMPACT = 440;
const COMMAND_MAX_WIDTH_REGULAR = 520;

/** Builds the neutral skin part table for `command`. */
export function buildNeutralCommandSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildCommandFocusRing(t);
  const activeEdge: SkinEdgeRules = {
    left: { width: t.stroke.strong, color: t.colors.accent },
  };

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
    searchGlyph: {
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
    clearButton: {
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
    countReadout: {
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
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, top: t.space.s6, bottom: t.space.s2 },
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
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
    item: {
      base: {
        position: 'relative',
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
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
          edgeRules: activeEdge,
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
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: activeEdge,
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    itemGlyph: {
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
          textColor: t.colors.accent,
        },
        active: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    itemLabel: {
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
        active: {
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.semibold,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    itemDescription: {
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

function buildCommandFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };
}

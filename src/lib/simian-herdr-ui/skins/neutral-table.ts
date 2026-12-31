/**
 * Neutral default skin rules for the `table` data-grid component.
 *
 * Uses `KitTokens` exclusively for a translucent square-edged glass panel
 * (0 radius, 1 px rules), a stronger 36 px plate header (32 px compact),
 * 52 px rich rows and 36 px single-line rows (44 px and 32 px compact),
 * 12 px horizontal cell insets (10 px compact), 16 px glyph slots (14 px
 * compact), a 6 px icon gap, reserved fixed-width sort and unit slots,
 * continuous cyan row selection with a 2 px left edge rule, gentle full-row
 * hover brightening, and a thin inset focus ring on focused cells and triggers.
 */

import type { ComponentSkinParts, SkinEdgeRules, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `table`. */
export function buildNeutralTableSkin(t: KitTokens): ComponentSkinParts {
  const cellFocusRing = buildTableInsetFocusRing(t);
  const selectedEdge: SkinEdgeRules = {
    left: { width: t.stroke.strong, color: t.colors.accent },
  };
  const headerRegularH = t.control.lgH;
  const headerCompactH = t.density.compact.rowH;
  const singleRegularH = t.control.lgH;
  const singleCompactH = t.density.compact.rowH;
  const richRegularH = t.control.lgH + t.space.s16;
  const richCompactH = t.density.compact.rowH + t.space.s12;

  return {
    root: {
      base: {
        width: 'full',
        bg: t.colors.glass,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.none,
        overflowHidden: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.md,
      },
    },
    viewport: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
      },
    },
    table: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
      },
    },
    header: {
      base: {
        width: 'full',
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.border,
      },
    },
    headerRow: {
      base: {
        width: 'full',
        minHeight: headerRegularH,
        alignItems: 'stretch',
      },
      densities: {
        compact: {
          minHeight: headerCompactH,
        },
        regular: {
          minHeight: headerRegularH,
        },
      },
    },
    columnHeader: {
      base: {
        minWidth: t.space.s0,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s6,
        alignItems: 'center',
        overflowHidden: true,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        },
      },
      variants: {
        static: {},
        sortable: {
          padding: t.space.s0,
        },
      },
      states: {
        active: {
          textColor: t.colors.foreground,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    sortTrigger: {
      base: {
        width: 'full',
        height: 'full',
        minHeight: headerRegularH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s6,
        alignItems: 'center',
        bg: t.colors.transparent,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          minHeight: headerCompactH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
        },
        regular: {
          minHeight: headerRegularH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        },
      },
      states: {
        active: {
          textColor: t.colors.foreground,
        },
        focused: {
          focusRing: cellFocusRing,
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    sortIndicator: {
      base: {
        width: t.density.regular.indicator,
        height: t.density.regular.indicator,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.muted,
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
      states: {
        active: {
          textColor: t.colors.accent,
        },
      },
    },
    body: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
      },
    },
    row: {
      base: {
        width: 'full',
        minHeight: singleRegularH,
        alignItems: 'stretch',
        bg: t.colors.transparent,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
        hover: {
          bg: t.colors.hover,
        },
      },
      variants: {
        'single-compact': {
          minHeight: singleCompactH,
        },
        'single-regular': {
          minHeight: singleRegularH,
        },
        'rich-compact': {
          minHeight: richCompactH,
        },
        'rich-regular': {
          minHeight: richRegularH,
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          edgeRules: selectedEdge,
          hover: {
            bg: t.colors.selectedHover,
          },
        },
        disabled: {
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
          hover: null,
        },
      },
      whenStates: [
        {
          all: ['selected', 'disabled'],
          style: {
            edgeRules: selectedEdge,
            hover: null,
          },
        },
      ],
    },
    selectCheckbox: {
      base: {
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.none,
        textColor: t.colors.accentForeground,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.bold,
        lineHeight: t.lineHeight.tight,
        cursor: 'pointer',
        hover: {
          borderColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
          textSize: t.fontSize.nano,
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
          textSize: t.fontSize.xs,
        },
      },
      states: {
        checked: {
          bg: t.colors.accent,
          borderColor: t.colors.accent,
        },
        indeterminate: {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
        },
        focused: {
          focusRing: cellFocusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
    cell: {
      base: {
        minWidth: t.space.s0,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s6,
        alignItems: 'center',
        overflowHidden: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.md,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        },
      },
      variants: {
        left: {
          justifyContent: 'start',
        },
        center: {
          justifyContent: 'center',
        },
        right: {
          justifyContent: 'end',
          fontFamily: READOUT_FONT,
        },
        numeric: {
          justifyContent: 'end',
          fontFamily: READOUT_FONT,
        },
        action: {
          justifyContent: 'end',
        },
      },
      states: {
        focused: {
          focusRing: cellFocusRing,
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
        },
      },
    },
    thumbnail: {
      base: {
        width: t.space.s24 + t.space.s4,
        height: t.space.s24 + t.space.s4,
        flexShrink: t.space.s0,
        overflowHidden: true,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.none,
      },
      densities: {
        compact: {
          width: t.space.s24,
          height: t.space.s24,
        },
        regular: {
          width: t.space.s24 + t.space.s4,
          height: t.space.s24 + t.space.s4,
        },
      },
    },
    glyph: {
      base: {
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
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
      tones: {
        neutral: { textColor: t.colors.soft },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    cellText: {
      base: {
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.md,
        fontWeight: t.fontWeight.medium,
      },
      variants: {
        default: {},
        numeric: {
          fontFamily: READOUT_FONT,
          fontWeight: t.fontWeight.regular,
        },
        missing: {
          fontFamily: READOUT_FONT,
          textColor: t.colors.unknown,
          fontWeight: t.fontWeight.regular,
        },
      },
      tones: {
        neutral: { textColor: t.colors.foreground },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    secondaryText: {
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
    unit: {
      base: {
        minWidth: t.space.s32 + t.space.s8,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'start',
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.regular,
      },
      densities: {
        compact: {
          minWidth: t.space.s32,
        },
        regular: {
          minWidth: t.space.s32 + t.space.s8,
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
        minHeight: t.density.regular.rowH * 2,
        padding: { x: t.space.s16, y: t.space.s20 },
        gap: t.space.s4,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH * 2,
          padding: { x: t.space.s12, y: t.space.s14 },
        },
        regular: {
          minHeight: t.density.regular.rowH * 2,
          padding: { x: t.space.s16, y: t.space.s20 },
        },
      },
    },
  };
}

function buildTableInsetFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.hairline,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.hairline,
    inset: t.stroke.hairline,
    radius: t.radius.none,
  };
}

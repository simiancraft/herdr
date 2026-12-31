/**
 * Neutral default skin rules for the shared `chart-tooltip` component.
 *
 * Renders an opaque popover callout with a 1px edge border, a ruled datum
 * heading bar, keyed series rows with grayscale-distinct marker glyphs and
 * swatches, and right-aligned monospace values and units.
 */

import type { ComponentSkinParts } from './contract.ts';
import { HEADING_FONT, type KitTokens, READOUT_FONT } from './tokens.ts';

const TOOLTIP_MIN_WIDTH_COMPACT = 200;
const TOOLTIP_MIN_WIDTH_REGULAR = 236;
const TOOLTIP_MAX_WIDTH_COMPACT = 280;
const TOOLTIP_MAX_WIDTH_REGULAR = 320;
const SWATCH_SIZE_COMPACT = 8;
const SWATCH_SIZE_REGULAR = 10;

/** Builds the neutral skin part map for `chart-tooltip`. */
export function buildNeutralChartTooltipSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        minWidth: TOOLTIP_MIN_WIDTH_REGULAR,
        maxWidth: TOOLTIP_MAX_WIDTH_REGULAR,
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        shadow: 'md',
        overflowHidden: true,
      },
      densities: {
        compact: {
          minWidth: TOOLTIP_MIN_WIDTH_COMPACT,
          maxWidth: TOOLTIP_MAX_WIDTH_COMPACT,
        },
        regular: {
          minWidth: TOOLTIP_MIN_WIDTH_REGULAR,
          maxWidth: TOOLTIP_MAX_WIDTH_REGULAR,
        },
      },
    },
    header: {
      base: {
        width: 'full',
        padding: { x: t.space.s10, y: t.space.s6 },
        gap: t.space.s2,
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          padding: { x: t.space.s8, y: t.space.s4 },
        },
        regular: {
          padding: { x: t.space.s10, y: t.space.s6 },
        },
      },
    },
    title: {
      base: {
        fontFamily: HEADING_FONT,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
        truncate: 'end',
      },
      densities: {
        compact: {
          textSize: t.fontSize.xs,
        },
        regular: {
          textSize: t.fontSize.sm,
        },
      },
    },
    heading: {
      base: {
        width: 'full',
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
      },
    },
    note: {
      base: {
        flexShrink: t.space.s0,
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
    },
    subtitle: {
      base: {
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
    },
    list: {
      base: {
        width: 'full',
        padding: { y: t.space.s4 },
        gap: t.space.s1,
      },
      densities: {
        compact: {
          padding: { y: t.space.s2 },
        },
        regular: {
          padding: { y: t.space.s4 },
        },
      },
      sizes: {
        xs: { gap: t.space.s0 },
      },
    },
    row: {
      base: {
        position: 'relative',
        width: 'full',
        padding: { x: t.space.s10, y: t.space.s3 },
        gap: t.space.s6,
        alignItems: 'center',
      },
      densities: {
        compact: {
          padding: { x: t.space.s8, y: t.space.s2 },
          gap: t.space.s4,
        },
        regular: {
          padding: { x: t.space.s10, y: t.space.s3 },
          gap: t.space.s6,
        },
      },
      sizes: {
        xs: { padding: { x: t.space.s8, y: t.space.s0 } },
      },
      variants: {
        pressable: { cursor: 'pointer', hover: { bg: t.colors.hover } },
      },
      states: {
        highlighted: {
          bg: t.colors.selected,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
        },
      },
    },
    rank: {
      base: {
        flexShrink: t.space.s0,
        justifyContent: 'end',
        minWidth: t.space.s14,
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
    },
    marker: {
      base: {
        width: t.control.iconXs,
        height: t.control.iconXs,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: READOUT_FONT,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
    },
    swatch: {
      base: {
        width: SWATCH_SIZE_REGULAR,
        height: SWATCH_SIZE_REGULAR,
        flexShrink: t.space.s0,
        radius: t.radius.xs,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          width: SWATCH_SIZE_COMPACT,
          height: SWATCH_SIZE_COMPACT,
        },
        regular: {
          width: SWATCH_SIZE_REGULAR,
          height: SWATCH_SIZE_REGULAR,
        },
      },
    },
    seriesLabel: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        truncate: 'end',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      sizes: {
        xs: { lineHeight: t.lineHeight.tight },
      },
      states: {
        highlighted: {
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.semibold,
        },
      },
    },
    valueGroup: {
      base: {
        flexShrink: t.space.s0,
        gap: t.space.s3,
        alignItems: 'center',
        justifyContent: 'end',
      },
    },
    value: {
      base: {
        fontFamily: READOUT_FONT,
        textColor: t.colors.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
      },
      sizes: {
        xs: { lineHeight: t.lineHeight.tight },
      },
      variants: {
        present: {
          textColor: t.colors.foreground,
        },
        missing: {
          textColor: t.colors.unknown,
          fontWeight: t.fontWeight.regular,
        },
      },
      states: {
        highlighted: {
          textColor: t.colors.accent,
        },
      },
    },
    unit: {
      base: {
        fontFamily: READOUT_FONT,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
    },
    footer: {
      base: {
        width: 'full',
        padding: { x: t.space.s10, y: t.space.s4 },
        bg: t.colors.plate,
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
        fontFamily: READOUT_FONT,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
      densities: {
        compact: {
          padding: { x: t.space.s8, y: t.space.s3 },
        },
        regular: {
          padding: { x: t.space.s10, y: t.space.s4 },
        },
      },
    },
  };
}

/**
 * Neutral default skin rules for the charts that draw one or more series over the same plot:
 * `area-chart`, `bar-chart`, `line-chart`, and `radar-chart`.
 *
 * Frames the vector plot, focusable inspection surface, keyed legend row, tooltip slot, and
 * empty-state placeholder using `KitTokens` exclusively.
 */

import type { ComponentSkinParts } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

const EMPTY_MIN_HEIGHT_COMPACT = 112;
const EMPTY_MIN_HEIGHT_REGULAR = 152;

/**
 * Builds the neutral skin part map for `area-chart`, `bar-chart`, `line-chart`, and `radar-chart`.
 * `pie-chart` and `radial-chart` take it too, with a legend of their own.
 */
export function buildNeutralSeriesChartSkin(t: KitTokens) {
  return {
    root: {
      base: {
        padding: t.space.s12,
        gap: t.space.s8,
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          padding: t.space.s8,
          gap: t.space.s6,
        },
        regular: {
          padding: t.space.s12,
          gap: t.space.s8,
        },
      },
    },
    plotFrame: {
      base: {
        position: 'relative',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.xs,
        overflowHidden: true,
        cursor: 'pointer',
        hover: {
          borderColor: t.colors.edge,
        },
      },
      states: {
        active: {
          borderColor: t.colors.edge,
        },
        focused: {
          focusRing: {
            frameColor: t.colors.focusRing,
            frameWidth: t.stroke.focusFrame,
            separatorColor: t.colors.focusSeparator,
            separatorWidth: t.stroke.focusSeparator,
          },
        },
      },
    },
    legend: {
      base: {
        width: 'full',
        gap: t.space.s10,
        alignItems: 'center',
        padding: { y: t.space.s2 },
      },
      densities: {
        compact: {
          gap: t.space.s8,
          padding: { y: t.space.s1 },
        },
        regular: {
          gap: t.space.s10,
          padding: { y: t.space.s2 },
        },
      },
    },
    legendItem: {
      base: {
        gap: t.space.s4,
        alignItems: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          gap: t.space.s3,
        },
        regular: {
          gap: t.space.s4,
        },
      },
    },
    tooltipSlot: {
      base: {
        width: 'full',
        padding: { top: t.space.s2 },
      },
      densities: {
        compact: {
          padding: { top: t.space.s1 },
        },
        regular: {
          padding: { top: t.space.s2 },
        },
      },
    },
    empty: {
      base: {
        width: 'full',
        minHeight: EMPTY_MIN_HEIGHT_REGULAR,
        padding: t.space.s16,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.xs,
        fontFamily: READOUT_FONT,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          minHeight: EMPTY_MIN_HEIGHT_COMPACT,
          padding: t.space.s10,
        },
        regular: {
          minHeight: EMPTY_MIN_HEIGHT_REGULAR,
          padding: t.space.s16,
        },
      },
    },
  } satisfies ComponentSkinParts;
}

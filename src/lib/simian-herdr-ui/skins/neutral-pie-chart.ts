/**
 * Neutral default skin rules for the `pie-chart` component.
 *
 * Frames the donut or solid pie vector surface, focusable inspection frame,
 * clickable direct percentage legend rows, shared tooltip slot, and empty
 * state placeholder using `KitTokens` exclusively.
 */

import type { ComponentSkinParts } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

const EMPTY_MIN_HEIGHT_COMPACT = 112;
const EMPTY_MIN_HEIGHT_REGULAR = 152;
const LEGEND_MIN_WIDTH_COMPACT = 168;
const LEGEND_MIN_WIDTH_REGULAR = 200;

/** Builds the neutral skin part map for `pie-chart`. */
export function buildNeutralPieChartSkin(t: KitTokens): ComponentSkinParts {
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
        flexShrink: t.space.s0,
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
        flexGrow: t.space.s1,
        minWidth: LEGEND_MIN_WIDTH_REGULAR,
        gap: t.space.s2,
        padding: { y: t.space.s2 },
      },
      densities: {
        compact: {
          minWidth: LEGEND_MIN_WIDTH_COMPACT,
          gap: t.space.s1,
          padding: { y: t.space.s1 },
        },
        regular: {
          minWidth: LEGEND_MIN_WIDTH_REGULAR,
          gap: t.space.s2,
          padding: { y: t.space.s2 },
        },
      },
    },
    legendItem: {
      base: {
        position: 'relative',
        width: 'full',
        padding: { x: t.space.s8, y: t.space.s4 },
        gap: t.space.s6,
        alignItems: 'center',
        radius: t.radius.xs,
        cursor: 'pointer',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          padding: { x: t.space.s6, y: t.space.s2 },
          gap: t.space.s4,
        },
        regular: {
          padding: { x: t.space.s8, y: t.space.s4 },
          gap: t.space.s6,
        },
      },
      states: {
        active: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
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
  };
}

/**
 * Neutral default skin rules for the `radial-chart` component.
 *
 * Frames the concentric vector ring surface, focusable inspection dial,
 * interactive ring legend rows, tooltip slot, and empty-state placeholder
 * using `KitTokens` exclusively.
 */

import type { ComponentSkinParts } from './contract.ts';
import { buildNeutralSeriesChartSkin } from './neutral-series-chart.ts';
import type { KitTokens } from './tokens.ts';

const LEGEND_MIN_WIDTH_COMPACT = 156;
const LEGEND_MIN_WIDTH_REGULAR = 180;

/** Builds the neutral skin part map for `radial-chart`. */
export function buildNeutralRadialChartSkin(t: KitTokens): ComponentSkinParts {
  const chart = buildNeutralSeriesChartSkin(t);
  return {
    ...chart,
    plotFrame: {
      ...chart.plotFrame,
      base: { ...chart.plotFrame.base, flexShrink: t.space.s0, radius: t.radius.sm },
    },
    legend: {
      base: {
        flexGrow: t.space.s1,
        minWidth: LEGEND_MIN_WIDTH_REGULAR,
        gap: t.space.s4,
        padding: { y: t.space.s2 },
      },
      densities: {
        compact: {
          minWidth: LEGEND_MIN_WIDTH_COMPACT,
          gap: t.space.s2,
          padding: { y: t.space.s1 },
        },
        regular: {
          minWidth: LEGEND_MIN_WIDTH_REGULAR,
          gap: t.space.s4,
          padding: { y: t.space.s2 },
        },
      },
    },
    legendItem: {
      base: {
        width: 'full',
        gap: t.space.s6,
        padding: { x: t.space.s6, y: t.space.s4 },
        alignItems: 'center',
        radius: t.radius.xs,
        cursor: 'pointer',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        hover: {
          bg: t.colors.hover,
        },
      },
      densities: {
        compact: {
          gap: t.space.s4,
          padding: { x: t.space.s4, y: t.space.s2 },
        },
        regular: {
          gap: t.space.s6,
          padding: { x: t.space.s6, y: t.space.s4 },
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
  };
}

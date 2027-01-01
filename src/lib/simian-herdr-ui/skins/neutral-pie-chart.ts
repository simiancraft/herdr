/**
 * Neutral default skin rules for the `pie-chart` component.
 *
 * Frames the donut or solid pie vector surface, focusable inspection frame,
 * clickable direct percentage legend rows, shared tooltip slot, and empty
 * state placeholder using `KitTokens` exclusively.
 */

import type { ComponentSkinParts } from './contract.ts';
import { buildNeutralSeriesChartSkin } from './neutral-series-chart.ts';
import type { KitTokens } from './tokens.ts';

const LEGEND_MIN_WIDTH_COMPACT = 168;
const LEGEND_MIN_WIDTH_REGULAR = 200;

/** Builds the neutral skin part map for `pie-chart`. */
export function buildNeutralPieChartSkin(t: KitTokens): ComponentSkinParts {
  const chart = buildNeutralSeriesChartSkin(t);
  return {
    ...chart,
    plotFrame: {
      ...chart.plotFrame,
      base: { ...chart.plotFrame.base, flexShrink: t.space.s0 },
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
  };
}

import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralTrendChartSkin } from '../neutral-trend-chart.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function trendChart(t: KitTokens): ComponentSkinParts {
  const { square, caption } = surfacePaint(t);
  return paintParts(buildNeutralTrendChartSkin(t), {
    plotFrame: square,
    lineName: square,
    gapLabel: square,
    empty: caption,
  });
}

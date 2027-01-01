import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralSeriesChartSkin } from '../neutral-series-chart.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function barChart(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, caption } = surfacePaint(t);
  return paintParts(buildNeutralSeriesChartSkin(t), {
    root: { ...plate, bg: t.colors.glass },
    plotFrame: { ...square, borderWidth: 0, bg: t.colors.veil },
    legendItem: label,
    tooltipSlot: label,
    empty: caption,
  });
}

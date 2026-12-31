import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralRadarChartSkin } from '../neutral-radar-chart.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function radarChart(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, caption } = surfacePaint(t);
  return paintParts(buildNeutralRadarChartSkin(t), {
    root: { ...plate, bg: t.colors.glass },
    plotFrame: { ...square, bg: t.colors.veil },
    legendItem: label,
    tooltipSlot: label,
    empty: caption,
  });
}

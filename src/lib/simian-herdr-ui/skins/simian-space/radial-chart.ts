import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralRadialChartSkin } from '../neutral-radial-chart.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function radialChart(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, caption } = surfacePaint(t);
  return paintParts(buildNeutralRadialChartSkin(t), {
    root: { ...plate, bg: t.colors.glass },
    plotFrame: { ...square, bg: t.colors.veil },
    legend: { maxWidth: 390 },
    legendItem: label,
    tooltipSlot: label,
    empty: caption,
  });
}

import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralLineChartSkin } from '../neutral-line-chart.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function lineChart(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, caption } = surfacePaint(t);
  return paintParts(buildNeutralLineChartSkin(t), {
    root: { ...plate, bg: t.colors.glass, maxWidth: 500 },
    plotFrame: { ...square, bg: t.colors.veil },
    legendItem: label,
    tooltipSlot: label,
    empty: caption,
  });
}

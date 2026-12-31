import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralAreaChartSkin } from '../neutral-area-chart.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function areaChart(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, caption } = surfacePaint(t);
  return paintParts(buildNeutralAreaChartSkin(t), {
    root: { ...plate, bg: t.colors.glass },
    plotFrame: { ...square, bg: t.colors.veil },
    tooltipSlot: label,
    empty: caption,
  });
}

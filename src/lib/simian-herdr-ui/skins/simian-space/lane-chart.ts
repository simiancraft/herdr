import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralLaneChartSkin } from '../neutral-lane-chart.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function laneChart(t: KitTokens): ComponentSkinParts {
  const { square, plate, label } = surfacePaint(t);
  return paintParts(buildNeutralLaneChartSkin(t), {
    lane: square,
    readout: { ...plate, borderColor: t.colors.accent },
    legendItem: label,
  });
}

import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralFlowGraphSkin } from '../neutral-flow-graph.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function flowGraph(t: KitTokens): ComponentSkinParts {
  const { plate, band, label, rule, caption } = surfacePaint(t);
  return paintParts(buildNeutralFlowGraphSkin(t), {
    root: { ...plate, bg: t.colors.glass },
    toolbar: { ...band, ...rule },
    stage: { bg: t.colors.veil },
    node: plate,
    statusBanner: label,
    empty: caption,
  });
}

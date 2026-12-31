import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralChartTooltipSkin } from '../neutral-chart-tooltip.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function chartTooltip(t: KitTokens): ComponentSkinParts {
  const { square, title, label, rule, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralChartTooltipSkin(t), {
    root: panel,
    header: { ...rule, bg: t.colors.well },
    title,
    subtitle: caption,
    note: caption,
    rank: caption,
    seriesLabel: label,
    swatch: square,
    value: label,
    unit: { ...caption, minWidth: 32 },
    footer: caption,
  });
}

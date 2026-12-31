/**
 * Kitchen-sink catalogue scenes for `tick-strip`: a month with a gap, strips
 * that stand under each other, crowded moments, and a strip without moments.
 */

import { v_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { TickMoment } from '../../behaviors/tick-geometry.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTickStrip } from './tick-strip.ts';

const DAYS = 30;
const MONTH = { min: 0, max: DAYS };
const GAP = { from: 11, to: 14.5, label: 'Not recorded' };
const SHARED_LABEL_WIDTH = 90;
/** Spreads demo moments without a random number, so that every render looks the same. */
const SPREAD = 0.618;

const DELIVERIES = scatter('delivery', 84).filter(({ at }) => at < GAP.from || at > GAP.to);
const ROWS = [
  { label: 'Front door', moments: scatter('front', 22) },
  { label: 'Back door', moments: scatter('back', 9) },
  { label: 'Gate', moments: scatter('gate', 40) },
];
const CROWD: readonly TickMoment[] = [2, 9, 9.02, 9.04, 16, 23, 23.01].map((at, index) => ({
  id: `crowd-${index}`,
  at,
  label: `Delivery ${index + 1}, ${dayName(at)}`,
}));

export const TICK_STRIP_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'tick-strip',
  title: 'Tick Strip',
  category: 'canvas-and-charts',
  summary: 'See when things happened over a stretch of time.',
  parts: ['root', 'label', 'name', 'note', 'strip', 'count', 'reading', 'empty'],
  scenes: [
    {
      id: 'tick-strip-month',
      title: 'A month with a gap',
      description: 'Move along the strip to name each tick. Taller ticks weigh more.',
      render: (ctx) =>
        renderTickStrip(ctx, {
          id: 'scene-tick-strip-month',
          label: 'Deliveries',
          note: 'Last 30d',
          emptyLabel: 'Nothing was delivered in these 30 days.',
          width: 680,
          domain: MONTH,
          moments: DELIVERIES,
          gaps: [GAP],
          formatCount: (count) => `${count} deliveries`,
        }),
    },
    {
      id: 'tick-strip-rows',
      title: 'Strips under each other',
      description: 'With the same label width, the same day stands in the same column.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const colors = [tokens.colors.series1, tokens.colors.series2, tokens.colors.series3];
        return v_flex()
          .id('scene-tick-strip-rows')
          .gap(tokens.space.s8)
          .children(
            ROWS.map(({ label, moments }, index) =>
              renderTickStrip(ctx, {
                id: `scene-tick-strip-row-${index}`,
                label,
                labelWidth: SHARED_LABEL_WIDTH,
                emptyLabel: 'Nobody came.',
                height: 20,
                steps: 2,
                domain: MONTH,
                moments,
                color: colors[index],
              }),
            ),
          );
      },
    },
    {
      id: 'tick-strip-crowded',
      title: 'Moments too close to tell apart',
      description: 'Ticks closer than 2 px become one with a count. Press it to get all of them.',
      render: (ctx) =>
        renderTickStrip(ctx, {
          id: 'scene-tick-strip-crowded',
          label: 'Deliveries',
          emptyLabel: 'Nothing was delivered in these 30 days.',
          width: 420,
          domain: MONTH,
          moments: CROWD,
          onPress: () => {},
        }),
    },
    {
      id: 'tick-strip-empty',
      title: 'No moment',
      description: 'One sentence takes the place of the strip.',
      render: (ctx) =>
        renderTickStrip(ctx, {
          id: 'scene-tick-strip-empty',
          label: 'Deliveries',
          note: 'Last 30d',
          emptyLabel: 'Nothing was delivered in these 30 days.',
          domain: MONTH,
          moments: [],
        }),
    },
  ],
};

function scatter(name: string, count: number): readonly TickMoment[] {
  return Array.from({ length: count }, (_unused, index) => {
    const at = ((index + 1) * SPREAD * DAYS) % DAYS;
    return {
      id: `${name}-${index}`,
      at,
      label: `${dayName(at)}, no. ${index + 1}`,
      weight: 1 + ((index * 7) % 5),
    };
  });
}

function dayName(at: number): string {
  return `Day ${Math.floor(at) + 1}`;
}

/**
 * Kitchen-sink catalogue scenes for `stat`: a number with its comparison, all
 * tones, a number alone, a number that is not known, and a narrow column.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderStat, type StatOptions } from './stat.ts';

const WIDE = 320;
const NARROW = 160;

const TONE_EXAMPLES: readonly StatOptions[] = [
  {
    label: 'Orders finished',
    value: 26,
    unit: 'orders',
    missingLabel: 'No week has ended yet.',
    comparison: { text: '8 more than usual', tone: 'better' },
  },
  {
    label: 'Waiting time',
    value: 41,
    unit: 'min',
    missingLabel: 'Nobody has waited yet.',
    comparison: { text: '12 longer than usual', tone: 'worse' },
  },
  {
    label: 'Visits',
    value: 0,
    unit: 'visits',
    missingLabel: 'The door has not reported.',
    comparison: { text: 'as usual', tone: 'neutral' },
  },
];

export const STAT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'stat',
  title: 'Stat',
  category: 'basics',
  summary: 'Show one number, and whether it is better or worse than usual.',
  parts: [
    'root',
    'headline',
    'valueGroup',
    'value',
    'unit',
    'comparison',
    'mark',
    'note',
    'missing',
  ],
  scenes: [
    {
      id: 'stat-compared',
      title: 'Compared with usual',
      description: 'The number, its unit, how it compares, and what it is compared with.',
      render: (ctx) =>
        div()
          .w(WIDE)
          .child(
            renderStat(ctx, {
              id: 'scene-stat-compared',
              label: 'Orders finished this week',
              value: 26,
              unit: 'orders',
              missingLabel: 'No week has ended yet.',
              comparison: { text: '8 more than usual', tone: 'better' },
              note: 'Median 18, prior 12 weeks through Saturday',
            }),
          ),
    },
    {
      id: 'stat-tones',
      title: 'Better, worse, and neither',
      description: 'A mark and words carry the tone; the color repeats them.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-stat-tones')
          .gap(tokens.space.s12)
          .w(WIDE)
          .children(
            TONE_EXAMPLES.map((example, index) =>
              renderStat(ctx, { ...example, id: `scene-stat-tone-${index}` }),
            ),
          );
      },
    },
    {
      id: 'stat-missing',
      title: 'Not known, and a number alone',
      description: 'A missing number says why it is missing. It is never shown as zero.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-stat-missing')
          .gap(tokens.space.s32)
          .items_start()
          .children([
            renderStat(ctx, {
              id: 'scene-stat-unknown',
              label: 'Orders finished this week',
              value: null,
              unit: 'orders',
              missingLabel: 'No week has ended yet.',
              comparison: { text: '8 more than usual', tone: 'better' },
              note: 'The first week ends on Sunday',
            }),
            renderStat(ctx, {
              id: 'scene-stat-alone',
              label: 'Temperature',
              value: 21.456,
              unit: '°C',
              missingLabel: 'The sensor has not reported.',
            }),
          ]);
      },
    },
    {
      id: 'stat-narrow',
      title: 'Narrow',
      description: 'Without room beside the number, the comparison moves below it.',
      render: (ctx) =>
        div()
          .w(NARROW)
          .child(
            renderStat(ctx, {
              id: 'scene-stat-narrow',
              label: 'Waiting time',
              value: 12_840,
              unit: 'min',
              missingLabel: 'Nobody has waited yet.',
              comparison: { text: '1.2k longer', tone: 'worse' },
              note: 'Median 11.6k',
              formatValue: (value) => `${(value / 1000).toFixed(1)}k`,
            }),
          ),
    },
  ],
};

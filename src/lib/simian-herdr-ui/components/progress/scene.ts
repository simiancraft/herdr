/**
 * Kitchen-sink catalogue scenes for `progress`, comparing zero (no false 1px fill),
 * incomplete, full, unknown duration (indeterminate with explicit word),
 * unavailable, compact vs regular density, tones, and disabled states.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitTone } from '../../skins/contract.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderProgress } from './progress.ts';

const PROGRESS_TONES: readonly KitTone[] = [
  'accent',
  'success',
  'warning',
  'danger',
  'info',
  'neutral',
];

export const PROGRESS_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'progress',
  title: 'Progress',
  category: 'basics',
  summary:
    'Accessible progressbar comparing zero, incomplete, full, indeterminate with explicit status word, unavailable, and compact vs regular track density.',
  parts: ['root', 'header', 'label', 'value', 'track', 'fill'],
  scenes: [
    {
      id: 'progress-core-states',
      title: 'Zero, Incomplete, Full, Indeterminate & Unavailable',
      description:
        'Verifies zero has no false 1px fill, determinate clamping, indeterminate short segment with explicit word, and unavailable empty track.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-progress-core-states')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderProgress(ctx, {
              id: 'sink-progress-zero',
              label: 'Queued transfer',
              value: 0,
            }),
            renderProgress(ctx, {
              id: 'sink-progress-incomplete',
              label: 'Artifact build',
              value: 42,
            }),
            renderProgress(ctx, {
              id: 'sink-progress-full',
              label: 'Verification complete',
              value: 100,
              tone: 'success',
            }),
            renderProgress(ctx, {
              id: 'sink-progress-indeterminate',
              label: 'Indexing workspace',
              indeterminate: true,
            }),
            renderProgress(ctx, {
              id: 'sink-progress-unavailable',
              label: 'Remote telemetry',
              unavailable: true,
            }),
          ]);
      },
    },
    {
      id: 'progress-density-and-tones',
      title: 'Compact vs Regular Density, Tones & Disabled',
      description:
        'Compares 4px compact vs 6px regular tracks, semantic tones, long label truncation preserving value text, and disabled legibility.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-progress-density-and-tones')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderProgress(ctx, {
              id: 'sink-progress-compact',
              label: 'Compact track (4px)',
              value: 64,
              density: 'compact',
            }),
            renderProgress(ctx, {
              id: 'sink-progress-regular',
              label: 'Regular track (6px)',
              value: 64,
              density: 'regular',
            }),
            renderProgress(ctx, {
              id: 'sink-progress-long-label',
              label:
                'Long background synchronization task title that truncates cleanly while keeping the value visible',
              value: 78,
              valueText: '78 / 100',
            }),
            renderProgress(ctx, {
              id: 'sink-progress-disabled',
              label: 'Paused job (disabled)',
              value: 35,
              disabled: true,
            }),
            ...PROGRESS_TONES.map((tone, idx) =>
              renderProgress(ctx, {
                id: `sink-progress-tone-${tone}`,
                label: `Tone: ${capitalizeWord(tone)}`,
                value: 25 + idx * 12,
                tone,
                density: 'compact',
              }),
            ),
          ]);
      },
    },
  ],
};

function capitalizeWord(word: string): string {
  return word.length === 0 ? word : `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
}

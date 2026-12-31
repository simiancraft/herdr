/**
 * Kitchen-sink catalogue scenes for `radio`, covering interactive vertical and
 * horizontal groups, an unselected focused choice beside a selected choice, a
 * disabled group preserving the selected dot, and compact versus regular density.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type RadioItemInput, renderRadio } from './radio.ts';

const SYNC_MODE_ITEMS: readonly RadioItemInput[] = [
  {
    value: 'realtime',
    label: 'Real-time stream',
    description: 'Pushes updates as soon as events arrive.',
  },
  {
    value: 'batched',
    label: 'Batched interval',
    description: 'Groups changes on a steady cadence.',
  },
  {
    value: 'manual',
    label: 'Manual refresh',
    description: 'Updates only when explicitly requested.',
  },
];

const ORIENTATION_ITEMS: readonly RadioItemInput[] = [
  { value: 'low', label: 'Low' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'high', label: 'High' },
];

export const RADIO_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'radio',
  title: 'Radio',
  category: 'basics',
  summary: 'Choose one option from a group.',
  parts: ['root', 'item', 'circle', 'dot', 'label', 'description'],
  scenes: [
    {
      id: 'radio-interactive',
      title: 'Group direction',
      description: 'Use the arrow keys to change the selection in either group.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-radio-interactive')
          .gap(tokens.space.s16)
          .children([
            renderRadio(ctx, {
              id: 'sink-radio-vertical',
              ariaLabel: 'Synchronization mode',
              defaultValue: 'realtime',
              items: SYNC_MODE_ITEMS,
            }),
            renderRadio(ctx, {
              id: 'sink-radio-horizontal',
              ariaLabel: 'Throughput preset',
              orientation: 'horizontal',
              defaultValue: 'balanced',
              items: ORIENTATION_ITEMS,
            }),
          ]);
      },
    },
    {
      id: 'radio-focus-and-disabled',
      title: 'Focus and selection',
      description: 'The frame shows focus. The dot shows the current choice, even when disabled.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-radio-focus-and-disabled')
          .gap(tokens.space.s24)
          .items_start()
          .flex_wrap()
          .children([
            renderRadio(ctx, {
              id: 'sink-radio-unselected-focus',
              ariaLabel: 'Inspection focus comparison',
              value: 'alpha',
              items: [
                {
                  value: 'alpha',
                  label: 'Selected choice',
                  description: 'Keeps its active cyan dot.',
                },
                {
                  value: 'beta',
                  label: 'Focused unselected choice',
                  description: 'Carries the rectangular focus frame.',
                  focused: true,
                },
                {
                  value: 'gamma',
                  label: 'Disabled choice',
                  disabled: true,
                },
              ],
            }),
            renderRadio(ctx, {
              id: 'sink-radio-disabled-group',
              ariaLabel: 'Locked deployment policy',
              value: 'canary',
              disabled: true,
              items: [
                {
                  value: 'canary',
                  label: 'Canary rollout',
                  description: 'Selected dot stays visible while disabled.',
                },
                {
                  value: 'staged',
                  label: 'Staged rollout',
                  description: 'Unavailable while policy is locked.',
                },
              ],
            }),
          ]);
      },
    },
    {
      id: 'radio-density',
      title: 'Density',
      description: 'Compare the circle size and spacing in compact and regular groups.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-radio-density')
          .gap(tokens.space.s24)
          .items_start()
          .flex_wrap()
          .children([
            renderRadio(ctx, {
              id: 'sink-radio-compact',
              ariaLabel: 'Compact radio options',
              density: 'compact',
              defaultValue: 'compact-b',
              items: [
                { value: 'compact-a', label: 'Compact Alpha' },
                { value: 'compact-b', label: 'Compact Beta' },
                { value: 'compact-c', label: 'Compact Gamma' },
              ],
            }),
            renderRadio(ctx, {
              id: 'sink-radio-regular',
              ariaLabel: 'Regular radio options',
              density: 'regular',
              defaultValue: 'regular-b',
              items: [
                { value: 'regular-a', label: 'Regular Alpha' },
                { value: 'regular-b', label: 'Regular Beta' },
                { value: 'regular-c', label: 'Regular Gamma' },
              ],
            }),
          ]);
      },
    },
  ],
};

/**
 * Kitchen-sink catalogue scenes for `segmented-control`, covering interactive
 * adjacent choices, a long middle segment with non-shifting focus movement,
 * disabled segments and strips, glyph-plus-label choices, and compact versus
 * regular density.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSegmentedControl, type SegmentedItemInput } from './segmented-control.ts';

const INTERACTIVE_CHOICES: readonly SegmentedItemInput[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'telemetry', label: 'Telemetry' },
  { value: 'events', label: 'Events' },
  { value: 'history', label: 'History' },
];

const LONG_MIDDLE_CHOICES: readonly SegmentedItemInput[] = [
  { value: 'short', label: 'Brief' },
  {
    value: 'extended',
    label: 'Extended Telemetry Diagnostics Channel',
    focused: true,
  },
  { value: 'end', label: 'Raw' },
];

const GLYPH_CHOICES: readonly SegmentedItemInput[] = [
  { value: 'grid', label: 'Grid', glyphText: '▦' },
  { value: 'list', label: 'List', glyphText: '☰' },
  { value: 'split', label: 'Split', glyphText: '◫' },
];

const DENSITY_CHOICES: readonly SegmentedItemInput[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

export const SEGMENTED_CONTROL_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'segmented-control',
  title: 'Segmented Control',
  category: 'basics',
  summary:
    'Single plate strip for switching one of a small set of adjacent choices with roving keyboard navigation, 1px inter-segment dividers, and a non-shifting inset focus ring.',
  parts: ['root', 'segment', 'glyph', 'label', 'divider'],
  scenes: [
    {
      id: 'segmented-control-interactive',
      title: 'Interactive Adjacent Choices',
      description:
        'Click, Space, or ArrowLeft, ArrowRight, Home, and End keys switch the active choice.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderSegmentedControl(ctx, {
          id: 'sink-seg-interactive',
          ariaLabel: 'View mode',
          defaultValue: 'overview',
          items: INTERACTIVE_CHOICES,
        }),
    },
    {
      id: 'segmented-control-long-focus',
      title: 'Long Middle Segment & Reserved Focus',
      description:
        'Moving keyboard focus onto or across a long middle segment uses a reserved inset frame without shifting width.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-segmented-control-long-focus')
          .gap(tokens.space.s8)
          .items_start()
          .children([
            renderSegmentedControl(ctx, {
              id: 'sink-seg-long-focused',
              ariaLabel: 'Diagnostic stream with focused middle segment',
              defaultValue: 'extended',
              items: LONG_MIDDLE_CHOICES,
            }),
            renderSegmentedControl(ctx, {
              id: 'sink-seg-long-rest',
              ariaLabel: 'Diagnostic stream at rest',
              defaultValue: 'short',
              items: [
                { value: 'short', label: 'Brief', focused: true },
                { value: 'extended', label: 'Extended Telemetry Diagnostics Channel' },
                { value: 'end', label: 'Raw' },
              ],
            }),
          ]);
      },
    },
    {
      id: 'segmented-control-disabled',
      title: 'Disabled Segment & Disabled Strip',
      description:
        'A disabled segment is skipped by arrow navigation, and a disabled strip preserves its active selection.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-segmented-control-disabled')
          .gap(tokens.space.s8)
          .items_start()
          .children([
            renderSegmentedControl(ctx, {
              id: 'sink-seg-disabled-item',
              ariaLabel: 'Channel with disabled choice',
              defaultValue: 'alpha',
              items: [
                { value: 'alpha', label: 'Alpha' },
                {
                  value: 'beta',
                  label: 'Maintenance',
                  disabled: true,
                  tooltip: 'Temporarily unavailable',
                },
                { value: 'gamma', label: 'Gamma' },
              ],
            }),
            renderSegmentedControl(ctx, {
              id: 'sink-seg-disabled-strip',
              ariaLabel: 'Locked strip',
              disabled: true,
              value: 'locked',
              items: [
                { value: 'open', label: 'Open' },
                { value: 'locked', label: 'Locked' },
                { value: 'archived', label: 'Archived' },
              ],
            }),
          ]);
      },
    },
    {
      id: 'segmented-control-glyphs',
      title: 'Glyph & Label Segments',
      description: 'Leading glyph marks paired with concise segment labels.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderSegmentedControl(ctx, {
          id: 'sink-seg-glyphs',
          ariaLabel: 'Layout style',
          defaultValue: 'grid',
          items: GLYPH_CHOICES,
        }),
    },
    {
      id: 'segmented-control-density',
      title: 'Compact vs Regular Density',
      description: 'Compares 28px/8px compact strips against 32px/12px regular strips.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-segmented-control-density')
          .gap(tokens.space.s12)
          .items_center()
          .flex_wrap()
          .children([
            renderSegmentedControl(ctx, {
              id: 'sink-seg-density-compact',
              ariaLabel: 'Compact range',
              density: 'compact',
              defaultValue: 'day',
              items: DENSITY_CHOICES,
            }),
            renderSegmentedControl(ctx, {
              id: 'sink-seg-density-regular',
              ariaLabel: 'Regular range',
              density: 'regular',
              defaultValue: 'week',
              items: DENSITY_CHOICES,
            }),
          ]);
      },
    },
  ],
};

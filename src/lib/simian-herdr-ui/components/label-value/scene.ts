/**
 * Kitchen-sink catalogue scenes for `label-value`, demonstrating an aligned
 * telemetry stack comparing positive, negative, missing, pending, disabled,
 * and long truncating values with full tooltips, inline versus narrow stacked
 * layout, and compact versus regular density.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderLabelValue } from './label-value.ts';

export const LABEL_VALUE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'label-value',
  title: 'Label Value',
  category: 'basics',
  summary:
    'Telemetry and fact key-value row with optional leading glyph, soft control caption, end-aligned truncating body value with tooltip, caption unit, missing fallback, and inline or stacked layout.',
  parts: ['root', 'labelGroup', 'glyph', 'caption', 'valueGroup', 'value', 'unit', 'spinner'],
  scenes: [
    {
      id: 'label-value-telemetry-stack',
      title: 'Aligned Telemetry Stack',
      description:
        'Aligned stack comparing positive, negative (-14.2), missing (Not reported), pending, disabled, and long truncating values with full tooltip detail.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const panelWidth =
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s24;

        return v_flex()
          .id('scene-label-value-telemetry-stack')
          .w(panelWidth)
          .gap(tokens.space.s2)
          .p(tokens.space.s12)
          .bg(tokens.colors.plate)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.rule)
          .rounded(tokens.radius.sm)
          .children([
            renderLabelValue(ctx, {
              id: 'sink-lv-positive',
              glyphText: '◆',
              label: 'Orbital Velocity',
              value: '7.66',
              unit: 'km/s',
              tone: 'accent',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-negative',
              glyphText: '▼',
              label: 'Surface Temp',
              value: '-14.2',
              unit: '°C',
              tone: 'info',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-missing',
              glyphText: '◇',
              label: 'Beacon Drift',
              value: null,
              unit: 'ms',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-long',
              glyphText: '▲',
              label: 'Active Relay',
              value: 'deep-sector-telemetry-collector-alpha-09.mesh.local',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-pending',
              glyphText: '●',
              label: 'Uplink Latency',
              value: '42',
              unit: 'ms',
              pending: true,
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-disabled',
              glyphText: '■',
              label: 'Archived Range',
              value: '128.4',
              unit: 'AU',
              disabled: true,
            }),
          ]);
      },
    },
    {
      id: 'label-value-inline-vs-stacked',
      title: 'Inline vs. Narrow Stacked Layout',
      description:
        'Compares standard inline rows against narrow stacked rows where captions sit above values.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const wideWidth =
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s16;
        const narrowWidth =
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s24;

        const inlineColumn = v_flex()
          .id('scene-label-value-inline-col')
          .w(wideWidth)
          .gap(tokens.space.s2)
          .p(tokens.space.s12)
          .bg(tokens.colors.plate)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.rule)
          .rounded(tokens.radius.sm)
          .children([
            div()
              .id('sink-lv-inline-heading')
              .text_size(tokens.fontSize.xs)
              .text_color(tokens.colors.soft)
              .child('Inline'),
            renderLabelValue(ctx, {
              id: 'sink-lv-inline-pos',
              layout: 'inline',
              glyphText: '◆',
              label: 'Throughput',
              value: '1,240',
              unit: 'ops/s',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-inline-neg',
              layout: 'inline',
              glyphText: '▼',
              label: 'Thermal Delta',
              value: '-14.2',
              unit: '°C',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-inline-miss',
              layout: 'inline',
              glyphText: '◇',
              label: 'Remote Clock',
              value: null,
            }),
          ]);

        const stackedColumn = v_flex()
          .id('scene-label-value-stacked-col')
          .w(narrowWidth)
          .gap(tokens.space.s6)
          .p(tokens.space.s10)
          .bg(tokens.colors.plate)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.rule)
          .rounded(tokens.radius.sm)
          .children([
            div()
              .id('sink-lv-stacked-heading')
              .text_size(tokens.fontSize.xs)
              .text_color(tokens.colors.soft)
              .child('Narrow Stacked'),
            renderLabelValue(ctx, {
              id: 'sink-lv-stacked-pos',
              layout: 'stacked',
              glyphText: '◆',
              label: 'Throughput',
              value: '1,240',
              unit: 'ops/s',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-stacked-long',
              layout: 'stacked',
              glyphText: '▲',
              label: 'Target Endpoint',
              value: 'telemetry-ingest-primary-cluster-west-04.internal',
              tooltip: 'Full endpoint: telemetry-ingest-primary-cluster-west-04.internal',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-stacked-miss',
              layout: 'stacked',
              glyphText: '◇',
              label: 'Remote Clock',
              value: null,
            }),
          ]);

        return h_flex()
          .id('scene-label-value-inline-vs-stacked')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([inlineColumn, stackedColumn]);
      },
    },
    {
      id: 'label-value-densities',
      title: 'Compact vs. Regular Density',
      description:
        'Compares compact (14 px glyph, 28 px row) and regular (16 px glyph, 32 px row) densities.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const colWidth =
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s24;

        const compactCol = v_flex()
          .id('scene-label-value-compact-col')
          .w(colWidth)
          .gap(tokens.space.s2)
          .p(tokens.space.s10)
          .bg(tokens.colors.plate)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.rule)
          .rounded(tokens.radius.sm)
          .children([
            div()
              .id('sink-lv-compact-heading')
              .text_size(tokens.fontSize.xs)
              .text_color(tokens.colors.soft)
              .child('Compact'),
            renderLabelValue(ctx, {
              id: 'sink-lv-compact-1',
              density: 'compact',
              glyphText: '◆',
              label: 'Frame Time',
              value: '8.4',
              unit: 'ms',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-compact-2',
              density: 'compact',
              glyphText: '▼',
              label: 'Clock Skew',
              value: '-14.2',
              unit: 'ms',
            }),
          ]);

        const regularCol = v_flex()
          .id('scene-label-value-regular-col')
          .w(colWidth)
          .gap(tokens.space.s4)
          .p(tokens.space.s12)
          .bg(tokens.colors.plate)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.rule)
          .rounded(tokens.radius.sm)
          .children([
            div()
              .id('sink-lv-regular-heading')
              .text_size(tokens.fontSize.xs)
              .text_color(tokens.colors.soft)
              .child('Regular'),
            renderLabelValue(ctx, {
              id: 'sink-lv-regular-1',
              density: 'regular',
              glyphText: '◆',
              label: 'Frame Time',
              value: '8.4',
              unit: 'ms',
            }),
            renderLabelValue(ctx, {
              id: 'sink-lv-regular-2',
              density: 'regular',
              glyphText: '▼',
              label: 'Clock Skew',
              value: '-14.2',
              unit: 'ms',
            }),
          ]);

        return h_flex()
          .id('scene-label-value-densities')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([compactCol, regularCol]);
      },
    },
  ],
};

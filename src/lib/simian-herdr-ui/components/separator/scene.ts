/**
 * Kitchen-sink catalogue scenes for `separator`, demonstrating vertical tool
 * group division, plain and inset horizontal panel section dividers, and
 * captioned section breaks without doubled rules.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSeparator } from './separator.ts';

export const SEPARATOR_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'separator',
  title: 'Separator',
  category: 'basics',
  summary:
    'Quiet horizontal or vertical structural hairline rule with optional density-aware inset and inline soft caption.',
  parts: ['root', 'leadingRule', 'caption', 'trailingRule'],
  scenes: [
    {
      id: 'separator-vertical-toolbar',
      title: 'Vertical Tool Groups',
      description: 'Two compact tool groups joined by a vertical hairline separator.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-separator-vertical-toolbar')
          .h(tokens.density.regular.hitH)
          .gap(tokens.space.s8)
          .px(tokens.space.s10)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderButton(ctx, {
              id: 'sink-sep-tool-build',
              label: 'Build',
              variant: 'ghost',
              density: 'compact',
            }),
            renderButton(ctx, {
              id: 'sink-sep-tool-test',
              label: 'Test',
              variant: 'ghost',
              density: 'compact',
            }),
            renderSeparator(ctx, {
              id: 'sink-sep-vertical-plain',
              orientation: 'vertical',
            }),
            renderButton(ctx, {
              id: 'sink-sep-tool-inspect',
              label: 'Inspect',
              variant: 'ghost',
              density: 'compact',
            }),
            renderSeparator(ctx, {
              id: 'sink-sep-vertical-inset',
              orientation: 'vertical',
              inset: true,
              density: 'compact',
            }),
            renderButton(ctx, {
              id: 'sink-sep-tool-export',
              label: 'Export',
              variant: 'ghost',
              density: 'compact',
            }),
          ]);
      },
    },
    {
      id: 'separator-horizontal-sections',
      title: 'Horizontal Panel Sections',
      description: 'Plain full-bleed and density-inset horizontal dividers between panel sections.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-separator-horizontal-sections')
          .w_full()
          .gap(tokens.space.s10)
          .py(tokens.space.s10)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            div()
              .id('sink-sep-panel-section-top')
              .px(tokens.space.s12)
              .text_size(tokens.fontSize.sm)
              .text_color(tokens.colors.foreground)
              .child('Active Sessions'),
            renderSeparator(ctx, {
              id: 'sink-sep-horizontal-plain',
              orientation: 'horizontal',
            }),
            div()
              .id('sink-sep-panel-section-mid')
              .px(tokens.space.s12)
              .text_size(tokens.fontSize.sm)
              .text_color(tokens.colors.foreground)
              .child('Pinned Workspaces'),
            renderSeparator(ctx, {
              id: 'sink-sep-horizontal-inset-regular',
              orientation: 'horizontal',
              inset: true,
              density: 'regular',
            }),
            div()
              .id('sink-sep-panel-section-low')
              .px(tokens.space.s12)
              .text_size(tokens.fontSize.sm)
              .text_color(tokens.colors.foreground)
              .child('Compact Inset Section'),
            renderSeparator(ctx, {
              id: 'sink-sep-horizontal-inset-compact',
              orientation: 'horizontal',
              inset: true,
              density: 'compact',
            }),
            div()
              .id('sink-sep-panel-section-end')
              .px(tokens.space.s12)
              .text_size(tokens.fontSize.xs)
              .text_color(tokens.colors.soft)
              .child('Recent diagnostics'),
          ]);
      },
    },
    {
      id: 'separator-captioned',
      title: 'Captioned Section Breaks',
      description:
        'Soft inline caption breaks a single rule with an 8px gap on each side without doubled lines.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-separator-captioned')
          .w_full()
          .gap(tokens.space.s12)
          .p(tokens.space.s12)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderSeparator(ctx, {
              id: 'sink-sep-captioned-plain',
              caption: 'Secondary Controls',
            }),
            renderSeparator(ctx, {
              id: 'sink-sep-captioned-semantic',
              caption: 'Diagnostics',
              decorative: false,
              inset: true,
            }),
          ]);
      },
    },
  ],
};

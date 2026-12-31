/**
 * Kitchen-sink catalogue scenes for `tooltip`, covering interactive hover and
 * focus triggers, all four placements, long path wrapping and two-line help
 * text, disabled-control reason tooltips, and compact versus regular density.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTooltip, type TooltipPlacement } from './tooltip.ts';

const PLACEMENT_ORDER: readonly TooltipPlacement[] = ['left', 'top', 'bottom', 'right'];

export const TOOLTIP_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'tooltip',
  title: 'Tooltip',
  category: 'basics',
  summary: 'Show a short hint on hover or focus.',
  parts: ['root', 'anchor', 'surface'],
  scenes: [
    {
      id: 'tooltip-interactive-triggers',
      title: 'Hover and focus',
      description: 'Hover or press Tab to show help. Press Escape to dismiss it.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-tooltip-interactive')
          .w_full()
          .gap(tokens.space.s16)
          .p(tokens.space.s16)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderTooltip(ctx, {
              id: 'sink-tooltip-hover-btn',
              text: 'Sync files with the active workspace.',
              placement: 'top',
              anchorZone: renderButton(ctx, {
                id: 'sink-tooltip-btn-sync',
                label: 'Sync',
                variant: 'outline',
              }),
            }),
            renderTooltip(ctx, {
              id: 'sink-tooltip-focus-label',
              text: 'Press Escape to close this hint.',
              placement: 'bottom',
              anchorLabel: 'Help',
            }),
          ]);
      },
    },
    {
      id: 'tooltip-placements',
      title: 'Placement',
      description: 'Compare the gap on each side of the control.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-tooltip-placements')
          .w_full()
          .gap(tokens.space.s32)
          .px(tokens.space.s16)
          .py(tokens.space.s32 + tokens.space.s16)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            h_flex()
              .id('scene-tooltip-placements-row')
              .w_full()
              .px(tokens.space.s32 + tokens.space.s24)
              .gap(tokens.space.s6)
              .justify_around()
              .items_center()
              .children(
                PLACEMENT_ORDER.map((side) =>
                  renderTooltip(ctx, {
                    id: `sink-tooltip-side-${side}`,
                    placement: side,
                    defaultOpen: true,
                    text: `6 px`,
                    anchorZone: div()
                      .id(`sink-tooltip-anchor-box-${side}`)
                      .px(tokens.space.s6)
                      .py(tokens.space.s6)
                      .bg(tokens.colors.raised)
                      .border(tokens.stroke.hairline)
                      .border_color(tokens.colors.edge)
                      .text_size(tokens.fontSize.sm)
                      .text_color(tokens.colors.foreground)
                      .child(side.toUpperCase()),
                  }),
                ),
              ),
          ]);
      },
    },
    {
      id: 'tooltip-long-wrap-and-multiline',
      title: 'Paths and line breaks',
      description:
        'Element.tooltip(str) fits one line. The kit also wraps paths and preserves line breaks.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-tooltip-multiline')
          .w_full()
          .gap(tokens.space.s32 * 3)
          .px(tokens.space.s16)
          .pt(tokens.space.s16)
          .pb(tokens.space.s32 * 3)
          .items_start()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderTooltip(ctx, {
              id: 'sink-tooltip-long-path',
              placement: 'bottom',
              defaultOpen: true,
              text: '/opt/workspaces/simian-herdr-ui/packages/kit/components/tooltip/surface.ts',
              anchorLabel: 'File path',
            }),
            renderTooltip(ctx, {
              id: 'sink-tooltip-two-line',
              placement: 'bottom',
              defaultOpen: true,
              text: 'Press Enter to inspect the build.\nPress Escape to close help.',
              anchorLabel: 'Keyboard shortcuts',
            }),
          ]);
      },
    },
    {
      id: 'tooltip-disabled-reason',
      title: 'Unavailable action',
      description: 'Explain how to enable the action.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-tooltip-disabled-reason')
          .w_full()
          .gap(tokens.space.s24)
          .px(tokens.space.s16)
          .py(tokens.space.s32 + tokens.space.s16)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderTooltip(ctx, {
              id: 'sink-tooltip-disabled-action',
              placement: 'right',
              defaultOpen: true,
              text: 'Connect a workspace to deploy.',
              anchorZone: renderButton(ctx, {
                id: 'sink-tooltip-disabled-btn',
                label: 'Deploy',
                disabled: true,
                focusableWhenDisabled: true,
              }),
            }),
          ]);
      },
    },
    {
      id: 'tooltip-density',
      title: 'Compact and regular',
      description: 'Compare the padding and line length of the same hint.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-tooltip-density')
          .w_full()
          .gap(tokens.space.s32 * 3)
          .px(tokens.space.s16)
          .pt(tokens.space.s16)
          .pb(tokens.space.s32 * 3)
          .items_start()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderTooltip(ctx, {
              id: 'sink-tooltip-compact',
              density: 'compact',
              placement: 'bottom',
              defaultOpen: true,
              text: 'Select a workspace to see its active sessions.',
              anchorLabel: 'Compact',
            }),
            renderTooltip(ctx, {
              id: 'sink-tooltip-regular',
              density: 'regular',
              placement: 'bottom',
              defaultOpen: true,
              text: 'Select a workspace to see its active sessions.',
              anchorLabel: 'Regular',
            }),
          ]);
      },
    },
  ],
};

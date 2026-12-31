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

const PLACEMENT_ORDER: readonly TooltipPlacement[] = ['top', 'bottom', 'left', 'right'];

export const TOOLTIP_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'tooltip',
  title: 'Tooltip',
  category: 'basics',
  summary:
    'Brief non-interactive explanation revealed on hover or focus without shifting the owner, pairing native host .tooltip(text) with a positioned multi-line kit surface.',
  parts: ['root', 'anchor', 'surface'],
  scenes: [
    {
      id: 'tooltip-interactive-triggers',
      title: 'Interactive Hover & Focus Triggers',
      description:
        'Hover or Tab onto an anchor to reveal the tooltip without shifting layout, and press Escape to dismiss. Host limit: GPUI native Element.tooltip(str) is string-only with fixed host placement and cannot wrap multi-line help, so the kit pairs native .tooltip(text) with a positioned whitespace_normal surface.',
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
              text: 'Synchronize workspace artifacts with the active target.',
              placement: 'top',
              anchorZone: renderButton(ctx, {
                id: 'sink-tooltip-btn-sync',
                label: 'Hover or Focus: Sync',
                variant: 'outline',
              }),
            }),
            renderTooltip(ctx, {
              id: 'sink-tooltip-focus-label',
              text: 'Keyboard focus reveals this surface; press Escape to dismiss.',
              placement: 'bottom',
              anchorLabel: 'Focusable Info Anchor',
            }),
          ]);
      },
    },
    {
      id: 'tooltip-placements',
      title: 'All Four Placements (Top, Bottom, Left, Right)',
      description:
        'Positioned surfaces offset 6px from the anchor on every side without shifting the owner box.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-tooltip-placements')
          .w_full()
          .gap(tokens.space.s32)
          .p(tokens.space.s32)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            h_flex()
              .id('scene-tooltip-placements-row')
              .w_full()
              .gap(tokens.space.s32)
              .justify_around()
              .items_center()
              .children(
                PLACEMENT_ORDER.map((side) =>
                  renderTooltip(ctx, {
                    id: `sink-tooltip-side-${side}`,
                    placement: side,
                    defaultOpen: true,
                    text: `Placement: ${side} (6px gap)`,
                    anchorZone: div()
                      .id(`sink-tooltip-anchor-box-${side}`)
                      .px(tokens.space.s10)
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
      title: 'Long Path Wrap & Two-Line Help Text',
      description:
        'Verifies wrapping within the 280/320 maximum width for long filesystem paths and explicit two-line help text with preserved line breaks.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-tooltip-multiline')
          .w_full()
          .gap(tokens.space.s32)
          .p(tokens.space.s32)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderTooltip(ctx, {
              id: 'sink-tooltip-long-path',
              placement: 'bottom',
              defaultOpen: true,
              text: '/opt/workspaces/simian-herdr-ui/packages/kit/components/tooltip/surface.ts',
              anchorLabel: 'Long Path Anchor',
            }),
            renderTooltip(ctx, {
              id: 'sink-tooltip-two-line',
              placement: 'bottom',
              defaultOpen: true,
              text: 'Press Enter to inspect the current build target.\nPress Escape to close the help readout.',
              anchorLabel: 'Two-Line Help Anchor',
            }),
          ]);
      },
    },
    {
      id: 'tooltip-disabled-reason',
      title: 'Disabled-Control Reason Tooltip',
      description:
        'Wraps a disabled control so hover and focus still report the reason the action is unavailable.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-tooltip-disabled-reason')
          .w_full()
          .gap(tokens.space.s24)
          .p(tokens.space.s32)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderTooltip(ctx, {
              id: 'sink-tooltip-disabled-action',
              placement: 'right',
              defaultOpen: true,
              text: 'Unavailable: connect an active workspace before deploying.',
              anchorZone: renderButton(ctx, {
                id: 'sink-tooltip-disabled-btn',
                label: 'Deploy Build',
                disabled: true,
                focusableWhenDisabled: true,
              }),
            }),
          ]);
      },
    },
    {
      id: 'tooltip-density',
      title: 'Compact vs Regular Density',
      description:
        'Compares compact (280px max width, 6px padding) and regular (320px max width, 8px padding) tooltip surfaces.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-tooltip-density')
          .w_full()
          .gap(tokens.space.s32)
          .p(tokens.space.s32)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderTooltip(ctx, {
              id: 'sink-tooltip-compact',
              density: 'compact',
              placement: 'bottom',
              defaultOpen: true,
              text: 'Compact tooltip surface: 280px maximum width and 6px inset padding for dense toolbars.',
              anchorLabel: 'Compact Density',
            }),
            renderTooltip(ctx, {
              id: 'sink-tooltip-regular',
              density: 'regular',
              placement: 'bottom',
              defaultOpen: true,
              text: 'Regular tooltip surface: 320px maximum width and 8px inset padding for standard views.',
              anchorLabel: 'Regular Density',
            }),
          ]);
      },
    },
  ],
};

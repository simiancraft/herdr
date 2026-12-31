/**
 * Kitchen-sink catalogue scenes for `resizable`, covering interactive
 * horizontal and vertical split panes, min and max bounds legibility without
 * grip overlap, focused and disabled handles, and compact vs regular density.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { HEADING_FONT, type KitTokens } from '../../skins/tokens.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderResizable } from './resizable.ts';

export const RESIZABLE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'resizable',
  title: 'Resizable',
  category: 'basics',
  summary: 'Adjust how much space each pane uses.',
  parts: ['root', 'firstPane', 'handle', 'line', 'grip', 'secondPane'],
  scenes: [
    {
      id: 'resizable-orientations',
      title: 'Split direction',
      description: 'Drag the divider or use the arrow keys. Press Enter to reset.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const horizontalH = tokens.space.s32 * 4;
        const verticalH = tokens.space.s32 * 5;
        return v_flex()
          .id('scene-resizable-orientations')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            frameSplit(
              tokens,
              'sink-resizable-frame-h',
              horizontalH,
              renderResizable(ctx, {
                id: 'sink-resizable-horizontal',
                orientation: 'horizontal',
                defaultRatio: 0.45,
                ariaLabel: 'Resize inspector and detail panes',
                firstPane: paneBody(tokens, 'Navigation', 'Use Left and Right.'),
                secondPane: paneBody(tokens, 'Workspace', 'Double-click to reset.'),
              }),
            ),
            frameSplit(
              tokens,
              'sink-resizable-frame-v',
              verticalH,
              renderResizable(ctx, {
                id: 'sink-resizable-vertical',
                orientation: 'vertical',
                defaultRatio: 0.5,
                ariaLabel: 'Resize editor and output panes',
                firstPane: paneBody(tokens, 'Output', 'Use Up and Down.'),
                secondPane: paneBody(tokens, 'Diagnostics', 'No warnings.'),
              }),
            ),
          ]);
      },
    },
    {
      id: 'resizable-bounds',
      title: 'Limits',
      description: 'Compare the same panes at each end of the range.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const boxH = tokens.space.s32 * 3 + tokens.space.s16;
        return v_flex()
          .id('scene-resizable-bounds')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            frameSplit(
              tokens,
              'sink-resizable-frame-min',
              boxH,
              renderResizable(ctx, {
                id: 'sink-resizable-min',
                orientation: 'horizontal',
                defaultRatio: 0.2,
                minRatio: 0.2,
                maxRatio: 0.8,
                ariaLabel: 'Minimum bound split',
                firstPane: paneBody(tokens, 'Files', '20%'),
                secondPane: paneBody(tokens, 'Editor', '80%'),
              }),
            ),
            frameSplit(
              tokens,
              'sink-resizable-frame-max',
              boxH,
              renderResizable(ctx, {
                id: 'sink-resizable-max',
                orientation: 'horizontal',
                defaultRatio: 0.8,
                minRatio: 0.2,
                maxRatio: 0.8,
                ariaLabel: 'Maximum bound split',
                firstPane: paneBody(tokens, 'Files', '80%'),
                secondPane: paneBody(tokens, 'Editor', '20%'),
              }),
            ),
          ]);
      },
    },
    {
      id: 'resizable-states',
      title: 'Handle states',
      description: 'Compare keyboard focus, dragging, and a locked split.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const boxH = tokens.space.s32 * 3;
        return v_flex()
          .id('scene-resizable-states')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            frameSplit(
              tokens,
              'sink-resizable-frame-focused',
              boxH,
              renderResizable(ctx, {
                id: 'sink-resizable-focused',
                defaultRatio: 0.5,
                focused: true,
                ariaLabel: 'Focused divider handle',
                firstPane: paneBody(tokens, 'Focused', 'Try the arrow keys.'),
                secondPane: paneBody(tokens, 'Preview', 'Ready'),
              }),
            ),
            frameSplit(
              tokens,
              'sink-resizable-frame-active',
              boxH,
              renderResizable(ctx, {
                id: 'sink-resizable-active',
                defaultRatio: 0.5,
                pressed: true,
                ariaLabel: 'Active dragging divider handle',
                firstPane: paneBody(tokens, 'Dragging', 'Move the divider.'),
                secondPane: paneBody(tokens, 'Preview', 'Updating'),
              }),
            ),
            frameSplit(
              tokens,
              'sink-resizable-frame-disabled',
              boxH,
              renderResizable(ctx, {
                id: 'sink-resizable-disabled',
                defaultRatio: 0.5,
                disabled: true,
                ariaLabel: 'Disabled divider handle',
                firstPane: paneBody(tokens, 'Locked', 'Resizing is off.'),
                secondPane: paneBody(tokens, 'Preview', 'Paused'),
              }),
            ),
          ]);
      },
    },
    {
      id: 'resizable-density',
      title: 'Compact and regular',
      description: 'Compare the space around each divider.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const boxH = tokens.space.s32 * 3;
        return v_flex()
          .id('scene-resizable-density')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            frameSplit(
              tokens,
              'sink-resizable-frame-compact',
              boxH,
              renderResizable(ctx, {
                id: 'sink-resizable-compact',
                density: 'compact',
                defaultRatio: 0.5,
                ariaLabel: 'Compact split panes',
                firstPane: paneBody(tokens, 'Compact', '10 px handle'),
                secondPane: paneBody(tokens, 'Preview', '10 px inset'),
              }),
            ),
            frameSplit(
              tokens,
              'sink-resizable-frame-regular',
              boxH,
              renderResizable(ctx, {
                id: 'sink-resizable-regular',
                density: 'regular',
                defaultRatio: 0.5,
                ariaLabel: 'Regular split panes',
                firstPane: paneBody(tokens, 'Regular', '12 px handle'),
                secondPane: paneBody(tokens, 'Preview', '12 px inset'),
              }),
            ),
          ]);
      },
    },
  ],
};

function frameSplit(
  t: KitTokens,
  id: string,
  height: number,
  content: NativeElement,
): NativeElement {
  return div()
    .id(id)
    .w_full()
    .h(height)
    .bg(t.colors.surface)
    .border(t.stroke.hairline)
    .border_color(t.colors.border)
    .rounded(t.radius.sm)
    .overflow_hidden()
    .child(content);
}

function paneBody(t: KitTokens, title: string, detail: string): NativeElement {
  return v_flex()
    .w_full()
    .gap(t.space.s4)
    .children([
      div()
        .truncate()
        .font_family(HEADING_FONT)
        .text_size(t.fontSize.title)
        .font_weight(t.fontWeight.semibold)
        .text_color(t.colors.foreground)
        .child(title),
      div().text_size(t.fontSize.xs).text_color(t.colors.soft).child(detail),
    ]);
}

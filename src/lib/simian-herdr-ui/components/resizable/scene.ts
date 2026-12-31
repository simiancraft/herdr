/**
 * Kitchen-sink catalogue scenes for `resizable`, covering interactive
 * horizontal and vertical split panes, min and max bounds legibility without
 * grip overlap, focused and disabled handles, and compact vs regular density.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderResizable } from './resizable.ts';

export const RESIZABLE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'resizable',
  title: 'Resizable',
  category: 'basics',
  summary:
    'Adjustable horizontal or vertical split panes with a 1px divider centered in a 10px or 12px hit strip, centered grip states, keyboard stepping, and pointer drag.',
  parts: ['root', 'firstPane', 'handle', 'line', 'grip', 'secondPane'],
  scenes: [
    {
      id: 'resizable-orientations',
      title: 'Horizontal & Vertical Split Panes',
      description:
        'Interactive horizontal (ArrowLeft, ArrowRight, Home, End, and Enter) and vertical (ArrowUp, ArrowDown, Home, End, and Enter) split panes with drag handles.',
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
                firstPane: paneBody(
                  tokens,
                  'Navigation',
                  'Use ArrowLeft, ArrowRight, Home, End, Enter, or drag the 2x20 grip.',
                ),
                secondPane: paneBody(
                  tokens,
                  'Workspace Detail',
                  'Adjacent pane grows and shrinks cleanly while the divider stays legible.',
                ),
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
                firstPane: paneBody(
                  tokens,
                  'Primary Output',
                  'Vertical split uses a 20x2 grip with ArrowUp, ArrowDown, Home, End, and Enter.',
                ),
                secondPane: paneBody(
                  tokens,
                  'Diagnostics Stream',
                  'Bottom pane retains padding and clipping across all split positions.',
                ),
              }),
            ),
          ]);
      },
    },
    {
      id: 'resizable-bounds',
      title: 'Min & Max Bounds Legibility',
      description:
        'Minimum (20%) and maximum (80%) ratio bounds keep the divider visible and prevent the centered grip from covering pane text.',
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
                firstPane: paneBody(
                  tokens,
                  'Min 20% Pane',
                  'Inset text stays clear of the divider hit strip.',
                ),
                secondPane: paneBody(
                  tokens,
                  'Expanded 80% Pane',
                  'Grip remains centered inside its own 12px hit strip without covering text.',
                ),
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
                firstPane: paneBody(
                  tokens,
                  'Expanded 80% Pane',
                  'Longer content clips cleanly inside the pane bounds before the divider.',
                ),
                secondPane: paneBody(
                  tokens,
                  'Max 20% Trailing Pane',
                  'Divider stays crisp and clear of trailing copy.',
                ),
              }),
            ),
          ]);
      },
    },
    {
      id: 'resizable-states',
      title: 'Focused, Active & Disabled Handles',
      description:
        'Warm focus frame outlines the handle only, active drag tints the grip cyan, and disabled state mutes the divider and handle.',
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
                firstPane: paneBody(
                  tokens,
                  'Focused Handle',
                  'Warm focus frame wraps handle only.',
                ),
                secondPane: paneBody(
                  tokens,
                  'Adjacent Pane',
                  'Panes remain unframed during focus.',
                ),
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
                firstPane: paneBody(
                  tokens,
                  'Active Press',
                  'Grip shifts to accent cyan during drag.',
                ),
                secondPane: paneBody(tokens, 'Live Target', 'Ratio tracks pointer movement.'),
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
                firstPane: paneBody(
                  tokens,
                  'Disabled Split',
                  'Muted divider and non-interactive grip.',
                ),
                secondPane: paneBody(tokens, 'Locked Layout', 'Preserves current pane ratio.'),
              }),
            ),
          ]);
      },
    },
    {
      id: 'resizable-density',
      title: 'Compact vs Regular Density',
      description:
        'Compares the 10px compact hit strip and insets against the 12px regular hit strip and insets.',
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
                firstPane: paneBody(
                  tokens,
                  'Compact (10px hit strip)',
                  'Compact 10px pane insets.',
                ),
                secondPane: paneBody(
                  tokens,
                  'Compact Trailing',
                  'Centered 1px rule and 2x20 grip.',
                ),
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
                firstPane: paneBody(
                  tokens,
                  'Regular (12px hit strip)',
                  'Regular 12px pane insets.',
                ),
                secondPane: paneBody(
                  tokens,
                  'Regular Trailing',
                  'Centered 1px rule and 2x20 grip.',
                ),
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
        .text_size(t.fontSize.title)
        .font_weight(t.fontWeight.semibold)
        .text_color(t.colors.foreground)
        .child(title),
      div().text_size(t.fontSize.xs).text_color(t.colors.soft).child(detail),
    ]);
}

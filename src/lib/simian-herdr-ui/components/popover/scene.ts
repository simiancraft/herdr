/**
 * Kitchen-sink catalogue scenes for `popover`, covering an open anchored system
 * summary with numeric telemetry facts, interactive placement variants, and
 * disabled trigger plus non-dismissible outside-press guard variants.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { PopupAnchor } from '../../behaviors/popup.ts';
import { renderLabelValue } from '../label-value/label-value.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderPopover } from './popover.ts';

const PLACEMENT_ANCHORS: ReadonlyArray<{
  readonly anchor: PopupAnchor;
  readonly label: string;
  readonly note: string;
}> = [
  { anchor: 'bottom_left', label: 'Bottom left', note: 'Aligns below the trigger start edge.' },
  { anchor: 'bottom_right', label: 'Bottom right', note: 'Aligns below the trigger end edge.' },
  { anchor: 'top_center', label: 'Top center', note: 'Opens above the trigger midpoint.' },
  { anchor: 'right_center', label: 'Right center', note: 'Opens to the right of the trigger.' },
];

export const POPOVER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'popover',
  title: 'Popover',
  category: 'layers-and-collections',
  summary: 'Open a short anchored panel on demand, keeping its trigger visible.',
  parts: [
    'root',
    'trigger',
    'surface',
    'header',
    'title',
    'description',
    'body',
    'footer',
    'close',
  ],
  scenes: [
    {
      id: 'popover-system-summary',
      title: 'Anchored system summary',
      description:
        'Open an anchored panel with numeric telemetry facts and a close control while keeping the trigger visible.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-popover-system-summary')
          .w_full()
          .p(tokens.space.s16)
          .items_start()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderPopover(ctx, {
              id: 'sink-popover-summary',
              defaultOpen: true,
              anchor: 'bottom_left',
              triggerGlyph: '◈',
              triggerLabel: 'Node telemetry',
              title: 'Cluster node 04',
              description: 'Live status metrics for the active compute worker.',
              contentZone: v_flex()
                .id('sink-popover-summary-facts')
                .w_full()
                .gap(tokens.space.s4)
                .children([
                  renderLabelValue(ctx, {
                    id: 'sink-popover-fact-latency',
                    label: 'Latency',
                    value: 14,
                    unit: 'ms',
                  }),
                  renderLabelValue(ctx, {
                    id: 'sink-popover-fact-load',
                    label: 'CPU load',
                    value: 62,
                    unit: '%',
                  }),
                  renderLabelValue(ctx, {
                    id: 'sink-popover-fact-jobs',
                    label: 'Active jobs',
                    value: 8,
                  }),
                ]),
              footerZone: div()
                .id('sink-popover-summary-timestamp')
                .text_size(tokens.fontSize.xs)
                .text_color(tokens.colors.soft)
                .child('Updated 2 s ago'),
            }),
          ]);
      },
    },
    {
      id: 'popover-placements',
      title: 'Placement showcase',
      description:
        'Activate each trigger to compare bottom_left, bottom_right, top_center, and right_center anchors.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-popover-placements')
          .w_full()
          .gap(tokens.space.s12)
          .p(tokens.space.s16)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children(
            PLACEMENT_ANCHORS.map((item) =>
              renderPopover(ctx, {
                id: `sink-popover-place-${item.anchor}`,
                anchor: item.anchor,
                triggerLabel: item.label,
                title: item.label,
                description: item.note,
                content: `Anchor: ${item.anchor}`,
              }),
            ),
          );
      },
    },
    {
      id: 'popover-disabled-and-guarded',
      title: 'Disabled and outside-press guard',
      description:
        'Compare a disabled trigger with a custom-trigger popover that ignores outside presses.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-popover-guards')
          .w_full()
          .gap(tokens.space.s16)
          .p(tokens.space.s16)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderPopover(ctx, {
              id: 'sink-popover-disabled',
              disabled: true,
              triggerLabel: 'Offline node',
              title: 'Unavailable',
              description: 'Reconnect the host before inspecting live settings.',
            }),
            renderPopover(ctx, {
              id: 'sink-popover-guarded',
              defaultOpen: true,
              anchor: 'bottom_left',
              dismissOnOutsidePress: false,
              triggerAriaLabel: 'Pinned inspection summary',
              triggerZone: h_flex()
                .id('sink-popover-custom-trigger-badge')
                .px(tokens.space.s10)
                .py(tokens.space.s6)
                .gap(tokens.space.s6)
                .items_center()
                .bg(tokens.colors.plate)
                .border(tokens.stroke.hairline)
                .border_color(tokens.colors.edge)
                .text_size(tokens.fontSize.sm)
                .text_color(tokens.colors.foreground)
                .child('Pinned summary'),
              title: 'Persistent popover',
              description: 'Outside presses are ignored. Press Escape or use the close button.',
              contentZone: renderLabelValue(ctx, {
                id: 'sink-popover-guard-fact',
                label: 'Outside dismiss',
                value: 'Disabled',
              }),
            }),
          ]);
      },
    },
  ],
};

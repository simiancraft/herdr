/**
 * Kitchen-sink catalogue scenes for `tag`, covering passive tags free of hover,
 * selectable tags with cyan edge markers, removable tags with long truncating
 * labels before the remove control, disabled and pending states, and compact vs
 * regular density.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTag } from './tag.ts';

export const TAG_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'tag',
  title: 'Tag',
  category: 'basics',
  summary: 'Label an item or let people select and remove a filter.',
  parts: ['root', 'action', 'glyph', 'label', 'remove', 'spinner'],
  scenes: [
    {
      id: 'tag-passive',
      title: 'Status labels',
      description: 'Pair a short label with a symbol to show status.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-tag-passive')
          .gap(tokens.space.s8)
          .items_center()
          .flex_wrap()
          .children([
            renderTag(ctx, {
              id: 'sink-tag-passive-plain',
              label: 'Telemetry',
            }),
            renderTag(ctx, {
              id: 'sink-tag-passive-glyph',
              glyphText: '◆',
              label: 'Primary Node',
              tone: 'accent',
            }),
            renderTag(ctx, {
              id: 'sink-tag-passive-success',
              glyphText: '●',
              label: 'Healthy',
              tone: 'success',
            }),
            renderTag(ctx, {
              id: 'sink-tag-passive-warning',
              glyphText: '▲',
              label: 'High Latency',
              tone: 'warning',
            }),
            renderTag(ctx, {
              id: 'sink-tag-passive-danger',
              glyphText: '■',
              label: 'Read Only',
              tone: 'danger',
            }),
          ]);
      },
    },
    {
      id: 'tag-selectable',
      title: 'Filter selection',
      description: 'Select Logs or Errors. The cyan edge marks each active filter.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-tag-selectable')
          .gap(tokens.space.s8)
          .items_center()
          .flex_wrap()
          .children([
            renderTag(ctx, {
              id: 'sink-tag-select-off',
              glyphText: '○',
              label: 'Logs',
              selectable: true,
              defaultSelected: false,
            }),
            renderTag(ctx, {
              id: 'sink-tag-select-on',
              glyphText: '◉',
              label: 'Errors',
              selectable: true,
              defaultSelected: true,
              tone: 'accent',
            }),
            renderTag(ctx, {
              id: 'sink-tag-select-focused',
              glyphText: '◉',
              label: 'Selected + Focused',
              selectable: true,
              selected: true,
              focused: true,
            }),
            renderTag(ctx, {
              id: 'sink-tag-press-only',
              glyphText: '↗',
              label: 'Open Filter',
              onPress: () => {},
            }),
          ]);
      },
    },
    {
      id: 'tag-removable',
      title: 'Removing tags',
      description: 'Long labels shorten to keep the remove button visible.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const narrowWidth =
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32;

        return v_flex()
          .id('scene-tag-removable')
          .gap(tokens.space.s8)
          .items_start()
          .children([
            h_flex()
              .id('scene-tag-removable-row')
              .gap(tokens.space.s8)
              .items_center()
              .flex_wrap()
              .children([
                renderTag(ctx, {
                  id: 'sink-tag-remove-passive',
                  glyphText: '◇',
                  label: 'Release 2.4',
                  removable: true,
                }),
                renderTag(ctx, {
                  id: 'sink-tag-remove-selectable',
                  glyphText: '◉',
                  label: 'Active Branch',
                  selectable: true,
                  defaultSelected: true,
                  removable: true,
                }),
                renderTag(ctx, {
                  id: 'sink-tag-remove-focused',
                  label: 'Remove Focused',
                  removable: true,
                  removeFocused: true,
                }),
              ]),
            div()
              .id('scene-tag-truncate-box')
              .max_w(narrowWidth)
              .child(
                renderTag(ctx, {
                  id: 'sink-tag-long-removable',
                  glyphText: '◆',
                  label: 'Long diagnostic filter name that truncates before remove',
                  removable: true,
                }),
              ),
          ]);
      },
    },
    {
      id: 'tag-states-density',
      title: 'States and density',
      description: 'Compare locked and pending filters, then check the two tag sizes.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-tag-states-density')
          .gap(tokens.space.s8)
          .items_start()
          .children([
            h_flex()
              .id('scene-tag-disabled-row')
              .gap(tokens.space.s8)
              .items_center()
              .flex_wrap()
              .children([
                renderTag(ctx, {
                  id: 'sink-tag-disabled-passive',
                  label: 'Archived',
                  disabled: true,
                }),
                renderTag(ctx, {
                  id: 'sink-tag-disabled-selected',
                  glyphText: '◉',
                  label: 'Locked Filter',
                  selectable: true,
                  selected: true,
                  disabled: true,
                }),
                renderTag(ctx, {
                  id: 'sink-tag-disabled-removable',
                  label: 'Protected',
                  removable: true,
                  removeDisabled: true,
                }),
                renderTag(ctx, {
                  id: 'sink-tag-pending',
                  glyphText: '◈',
                  label: 'Syncing Tag',
                  selectable: true,
                  defaultSelected: true,
                  pending: true,
                }),
              ]),
            h_flex()
              .id('scene-tag-density-row')
              .gap(tokens.space.s8)
              .items_center()
              .flex_wrap()
              .children([
                renderTag(ctx, {
                  id: 'sink-tag-compact-passive',
                  glyphText: '◆',
                  label: 'Compact Passive',
                  density: 'compact',
                }),
                renderTag(ctx, {
                  id: 'sink-tag-compact-removable',
                  glyphText: '◉',
                  label: 'Compact Selectable',
                  selectable: true,
                  defaultSelected: true,
                  removable: true,
                  density: 'compact',
                }),
                renderTag(ctx, {
                  id: 'sink-tag-regular-passive',
                  glyphText: '◆',
                  label: 'Regular Passive',
                  density: 'regular',
                }),
                renderTag(ctx, {
                  id: 'sink-tag-regular-removable',
                  glyphText: '◉',
                  label: 'Regular Selectable',
                  selectable: true,
                  defaultSelected: true,
                  removable: true,
                  density: 'regular',
                }),
              ]),
          ]);
      },
    },
  ],
};

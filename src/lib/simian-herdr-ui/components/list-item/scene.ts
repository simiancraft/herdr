/**
 * Kitchen-sink catalogue scenes for `list-item`, demonstrating selection
 * coexisting with warning symbols, narrow opposite-end title and file-path
 * truncation, compact vs regular single-line and two-line densities, and
 * passive vs disabled row states.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderListItem } from './list-item.ts';

export const LIST_ITEM_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'list-item',
  title: 'List Item',
  category: 'basics',
  summary: 'Show a title, a value, and an optional action in one row.',
  parts: [
    'root',
    'main',
    'glyph',
    'content',
    'title',
    'subtitle',
    'metadata',
    'trailingAction',
    'spinner',
  ],
  scenes: [
    {
      id: 'list-item-illustrated',
      title: 'Operations',
      description: 'Select an operation to stage it. Locked operations show their requirements.',
      render: (ctx) => {
        const { tokens: t } = resolveRenderEnvironment(ctx);
        const c = t.colors;
        return v_flex()
          .w_full()
          .max_w(t.space.s32 * 19)
          .gap(t.space.s8)
          .children(
            [
              {
                id: 'survey',
                title: 'Survey orbit',
                image: 'planet-1.webp',
                description: 'Map active relays and mark gaps in coverage.',
                impact: '3 relays',
                cost: '12',
                locked: false,
              },
              {
                id: 'link',
                title: 'Link clusters',
                image: 'galaxy-15.webp',
                description: 'Connect two clusters to share idle workers.',
                impact: '2 clusters',
                cost: '24',
                locked: false,
              },
              {
                id: 'archive',
                title: 'Archive sector',
                image: 'planet-3.webp',
                description: 'Finish the running jobs before archiving.',
                impact: '6 jobs',
                cost: '40',
                locked: true,
              },
            ].map((item) =>
              renderListItem(ctx, {
                id: `sink-op-${item.id}`,
                title: item.title,
                subtitle: item.description,
                selectable: true,
                disabled: item.locked,
                ariaLabel: [item.title, item.description, item.impact, `${item.cost} credits`].join(
                  ', ',
                ),
                artwork: {
                  src: `mods/simian-space/${item.image}`,
                  alt: item.title,
                  footer: h_flex()
                    .w_full()
                    .items_center()
                    .justify_between()
                    .text_color(c.soft)
                    .child(
                      h_flex()
                        .gap(t.space.s6)
                        .child(item.locked ? 'Locked' : 'Impact')
                        .child(
                          div()
                            .text_color(item.locked ? c.warning : c.success)
                            .child(`◇ ${item.impact}`),
                        ),
                    )
                    .child(
                      h_flex()
                        .gap(t.space.s6)
                        .child('Cost')
                        .child(div().text_color(c.warning).child(`${item.cost} ◆`)),
                    ),
                },
              }),
            ),
          );
      },
    },
    {
      id: 'list-item-selection-warning',
      title: 'Selection and actions',
      description: 'Select the storage row or use Inspect. The first row also shows a warning.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-list-item-selection-warning')
          .w_full()
          .gap(tokens.space.s2)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderListItem(ctx, {
              id: 'sink-li-selected-warning',
              title: 'Telemetry relay',
              subtitle: 'Signal drift detected in sector four',
              glyphText: '◆',
              metadata: '!',
              metadataTone: 'warning',
              selected: true,
              selectable: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-selectable-action',
              title: 'Storage indexer',
              subtitle: 'Select this row or inspect it separately.',
              glyphText: '●',
              metadata: '18 ms',
              selectable: true,
              defaultSelected: false,
              trailingActionZone: renderButton(ctx, {
                id: 'sink-li-trailing-inspect',
                label: 'Inspect',
                variant: 'ghost',
                density: 'compact',
              }),
            }),
            renderListItem(ctx, {
              id: 'sink-li-selected-focused',
              title: 'Current session',
              glyphText: '▸',
              metadata: 'Online',
              metadataTone: 'success',
              selected: true,
              focused: true,
              selectable: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-pending',
              title: 'Syncing workspace',
              glyphText: '◎',
              metadata: '42%',
              pending: true,
              interactive: true,
            }),
          ]);
      },
    },
    {
      id: 'list-item-truncation',
      title: 'Long text',
      description: 'The title keeps its beginning. The path keeps the file name.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const narrowWidth = tokens.space.s32 * 8;
        return div()
          .id('scene-list-item-truncation')
          .w(narrowWidth)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderListItem(ctx, {
              id: 'sink-li-narrow-path',
              title: 'Station diagnostics and recent signal readings',
              subtitle: '/workspace/projects/simian-space/src/views/inspector/station.ts',
              subtitleTruncate: 'start',
              glyphText: '▸',
              metadata: '!',
              metadataTone: 'warning',
              selected: true,
              selectable: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-narrow-end-subtitle',
              title: 'Storage index and replication report',
              subtitle: 'Last updated after the overnight storage check.',
              subtitleTruncate: 'end',
              glyphText: '●',
              metadata: 'TS',
              interactive: true,
            }),
          ]);
      },
    },
    {
      id: 'list-item-densities',
      title: 'Row height',
      description: 'Compare one and two lines at both densities.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-list-item-densities')
          .w_full()
          .gap(tokens.space.s4)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderListItem(ctx, {
              id: 'sink-li-single-compact',
              title: 'Compact',
              glyphText: '●',
              metadata: '32',
              density: 'compact',
              interactive: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-single-regular',
              title: 'Regular',
              glyphText: '●',
              metadata: '40',
              density: 'regular',
              interactive: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-two-line-compact',
              title: 'Compact',
              subtitle: 'With a caption',
              glyphText: '◆',
              metadata: '48',
              density: 'compact',
              interactive: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-two-line-regular',
              title: 'Regular',
              subtitle: 'With a caption',
              glyphText: '◆',
              metadata: '56',
              density: 'regular',
              interactive: true,
            }),
          ]);
      },
    },
    {
      id: 'list-item-passive-disabled',
      title: 'Passive and disabled rows',
      description: 'The summary is read-only. Disabled rows keep their values.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-list-item-passive-disabled')
          .w_full()
          .gap(tokens.space.s2)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderListItem(ctx, {
              id: 'sink-li-passive',
              title: 'Version',
              subtitle: 'Installed locally',
              metadata: 'v2.4',
            }),
            renderListItem(ctx, {
              id: 'sink-li-disabled',
              title: 'Archived worker',
              subtitle: 'Unavailable while offline',
              glyphText: '○',
              metadata: '42 jobs',
              disabled: true,
              selectable: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-disabled-selected',
              title: 'Locked selection',
              glyphText: '◆',
              metadata: '!',
              metadataTone: 'warning',
              selected: true,
              disabled: true,
              focusableWhenDisabled: true,
              selectable: true,
            }),
          ]);
      },
    },
  ],
};

/**
 * Kitchen-sink catalogue scenes for `list-item`, demonstrating selection
 * coexisting with warning symbols, narrow opposite-end title and file-path
 * truncation, compact vs regular single-line and two-line densities, and
 * passive vs disabled row states.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderListItem } from './list-item.ts';

export const LIST_ITEM_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'list-item',
  title: 'List Item',
  category: 'basics',
  summary:
    'Single-line (32/40) and two-line (48/56) selectable or passive row with leading glyph, opposite-end truncation, trailing metadata, and separate action target.',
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
      id: 'list-item-selection-warning',
      title: 'Selection, Warning, and Trailing Actions',
      description:
        'Selection keeps its 2px accent left rule alongside a warning mark, focus frame, pending indicator, and separate trailing action.',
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
              title: 'Orbital Telemetry Relay',
              subtitle: 'Signal drift detected in sector four',
              glyphText: '◆',
              metadata: '!',
              metadataTone: 'warning',
              selected: true,
              selectable: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-selectable-action',
              title: 'Storage Indexer',
              subtitle: 'Click row to toggle selection, or press Inspect independently',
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
              title: 'Active Session Target',
              glyphText: '▸',
              metadata: 'Online',
              metadataTone: 'success',
              selected: true,
              focused: true,
              selectable: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-pending',
              title: 'Synchronizing Workspace Manifest',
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
      title: 'Opposite-End Truncation',
      description:
        'A narrow row clips the long title at the end and the long file path at the start so opposite ends remain readable.',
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
              title: 'Station Inspector Diagnostics Overview and Telemetry Summary',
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
              title: 'Standard Description Row With Long Title Text',
              subtitle: 'Secondary caption text that clips cleanly at the trailing edge',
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
      title: 'Single-Line vs Two-Line Densities',
      description:
        'Compares compact (32/48) and regular (40/56) rows across single-line and two-line layouts.',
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
              title: 'Single-line compact row (32px)',
              glyphText: '●',
              metadata: '32',
              density: 'compact',
              interactive: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-single-regular',
              title: 'Single-line regular row (40px)',
              glyphText: '●',
              metadata: '40',
              density: 'regular',
              interactive: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-two-line-compact',
              title: 'Two-line compact row (48px)',
              subtitle: 'Soft caption inside compact density',
              glyphText: '◆',
              metadata: '48',
              density: 'compact',
              interactive: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-two-line-regular',
              title: 'Two-line regular row (56px)',
              subtitle: 'Soft caption inside regular density',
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
      title: 'Passive and Disabled Rows',
      description:
        'Passive rows stay non-focusable without hover fills, and disabled rows dim ink while keeping metadata values and selection markers intact.',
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
              title: 'Static Summary Row',
              subtitle: 'Informational row without activation',
              metadata: 'v2.4',
            }),
            renderListItem(ctx, {
              id: 'sink-li-disabled',
              title: 'Archived Worker',
              subtitle: 'Unavailable while offline',
              glyphText: '○',
              metadata: '42 jobs',
              disabled: true,
              selectable: true,
            }),
            renderListItem(ctx, {
              id: 'sink-li-disabled-selected',
              title: 'Locked Selection Row',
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

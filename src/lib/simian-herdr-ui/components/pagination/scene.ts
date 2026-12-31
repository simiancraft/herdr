/**
 * Kitchen-sink catalogue scenes for `pagination`, covering boundary disabled
 * controls at first and last pages, fixed-width comparison of 9 of 12 against
 * 10 of 12 without horizontal shift, selectable page lists with ellipsis,
 * focus framing, pending reserve, and disabled state.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderPagination } from './pagination.ts';

export const PAGINATION_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'pagination',
  title: 'Pagination',
  category: 'basics',
  summary:
    'Discrete page navigation with compact fixed-width current-of-total caption, selectable ellipsis page lists, and persistent disabled boundary controls.',
  parts: [
    'root',
    'previous',
    'list',
    'page',
    'ellipsis',
    'caption',
    'current',
    'total',
    'next',
    'spinner',
  ],
  scenes: [
    {
      id: 'pagination-width-and-boundaries',
      title: '9 of 12 vs 10 of 12 & Boundary Controls',
      description:
        'Stacked 9 of 12 and 10 of 12 compact strips keep identical control alignment, and first/last pages retain both previous and next buttons.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-pagination-boundaries')
          .gap(tokens.space.s8)
          .children([
            renderPagination(ctx, {
              id: 'sink-page-first',
              ariaLabel: 'First page',
              page: 1,
              totalPages: 12,
            }),
            renderPagination(ctx, {
              id: 'sink-page-nine',
              ariaLabel: 'Page nine of twelve',
              page: 9,
              totalPages: 12,
            }),
            renderPagination(ctx, {
              id: 'sink-page-ten',
              ariaLabel: 'Page ten of twelve',
              page: 10,
              totalPages: 12,
            }),
            renderPagination(ctx, {
              id: 'sink-page-last',
              ariaLabel: 'Last page',
              page: 12,
              totalPages: 12,
            }),
          ]);
      },
    },
    {
      id: 'pagination-selectable-pages',
      title: 'Selectable Page List & Ellipsis',
      description:
        'Interactive page strip with ellipsis ranges, cyan lower rule on the current page, and warm focus frame.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-pagination-pages')
          .gap(tokens.space.s10)
          .children([
            renderPagination(ctx, {
              id: 'sink-page-list-live',
              ariaLabel: 'Selectable pages',
              mode: 'pages',
              defaultPage: 6,
              totalPages: 12,
            }),
            renderPagination(ctx, {
              id: 'sink-page-list-focused',
              ariaLabel: 'Focused page item',
              mode: 'pages',
              page: 5,
              totalPages: 12,
              focusedPart: 5,
              density: 'compact',
            }),
          ]);
      },
    },
    {
      id: 'pagination-states',
      title: 'Interactive Compact, Disabled, and Pending',
      description:
        'Live compact pagination beside disabled (value intact) and pending (trailing indicator reserved) states.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-pagination-states')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderPagination(ctx, {
              id: 'sink-page-live-compact',
              ariaLabel: 'Interactive compact pagination',
              defaultPage: 3,
              totalPages: 12,
            }),
            renderPagination(ctx, {
              id: 'sink-page-disabled',
              ariaLabel: 'Disabled pagination',
              page: 4,
              totalPages: 12,
              disabled: true,
            }),
            renderPagination(ctx, {
              id: 'sink-page-pending',
              ariaLabel: 'Pending pagination',
              page: 7,
              totalPages: 12,
              pending: true,
              reservePendingSpace: true,
            }),
          ]);
      },
    },
  ],
};

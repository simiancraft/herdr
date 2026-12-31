/**
 * Kitchen-sink catalogue scenes for `search`, showcasing empty shortcut hints,
 * active queries with match counts, visible carets, clear buttons, zero-match
 * readouts, async pending spinners, disabled inputs, and compact vs regular
 * density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSearch } from './search.ts';

export const SEARCH_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'search',
  title: 'Search',
  category: 'text-entry',
  summary: 'Filter lists, lanes, and rosters with instant match counts and clear controls.',
  parts: ['root', 'icon', 'input', 'count', 'spinner', 'clear', 'shortcut'],
  scenes: [
    {
      id: 'search-empty-and-active',
      title: 'Empty hint and active query',
      description:
        'Compare an idle search bar with a keyboard hint against a focused query with a match count, caret, and clear action.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-search-empty-and-active')
          .gap(tokens.space.s8)
          .children([
            renderSearch(ctx, {
              id: 'sink-search-empty',
              placeholder: 'Filter lanes, workers, or logs...',
              shortcutKeys: ['/'],
              ariaLabel: 'Filter workspace items',
            }),
            renderSearch(ctx, {
              id: 'sink-search-active',
              defaultValue: 'worker-pool',
              placeholder: 'Filter lanes, workers, or logs...',
              resultCount: 14,
              focused: true,
              ariaLabel: 'Active query filter',
            }),
          ]);
      },
    },
    {
      id: 'search-zero-pending-disabled',
      title: 'Zero matches, pending, and disabled',
      description: 'Inspect empty result feedback, async loading spinners, and disabled fields.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-search-zero-pending-disabled')
          .gap(tokens.space.s8)
          .children([
            renderSearch(ctx, {
              id: 'sink-search-zero',
              defaultValue: 'missing-route',
              resultCount: 0,
              ariaLabel: 'Zero-match query',
            }),
            renderSearch(ctx, {
              id: 'sink-search-pending',
              defaultValue: 'sync-queue',
              pending: true,
              ariaLabel: 'Pending remote search',
            }),
            renderSearch(ctx, {
              id: 'sink-search-disabled',
              defaultValue: 'archived-index',
              resultCount: 3,
              disabled: true,
              ariaLabel: 'Disabled search field',
            }),
          ]);
      },
    },
    {
      id: 'search-densities',
      title: 'Compact vs regular density',
      description: 'Compare 28px compact and 32px regular bar heights with chord hints.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-search-densities')
          .gap(tokens.space.s8)
          .children([
            renderSearch(ctx, {
              id: 'sink-search-compact',
              placeholder: 'Compact roster filter...',
              shortcutKeys: ['Ctrl', 'K'],
              shortcutJoiner: '+',
              density: 'compact',
              ariaLabel: 'Compact search bar',
            }),
            renderSearch(ctx, {
              id: 'sink-search-regular',
              defaultValue: 'active-tasks',
              resultCount: 6,
              density: 'regular',
              ariaLabel: 'Regular search bar',
            }),
          ]);
      },
    },
  ],
};

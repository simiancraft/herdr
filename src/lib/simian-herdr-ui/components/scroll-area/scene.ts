/**
 * Kitchen-sink catalogue scenes for `scroll-area`, verifying long paths and
 * last lines visible at scroll end, zero content-width shift when pointer
 * enters the reserved rail, active cyan grip, focus frame, and disabled/pending.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderScrollArea } from './scroll-area.ts';

const SAMPLE_LINES = [
  '01  src/lib/simian-herdr-ui/components/scroll-area/scroll-area.ts',
  '02  src/lib/simian-herdr-ui/skins/neutral-scroll-area.ts',
  '03  src/lib/simian-herdr-ui/behaviors/roving-focus.ts',
  '04  src/lib/simian-herdr-ui/adapter/render-part.ts',
  '05  src/lib/simian-herdr-ui/adapter/apply-skin.ts',
  '06  src/lib/simian-herdr-ui/skins/contract.ts',
  '07  src/lib/simian-herdr-ui/skins/tokens.ts',
  '08  tests/lib/simian-herdr-ui/components/scroll-area.test.ts (last line)',
] as const;

export const SCROLL_AREA_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'scroll-area',
  title: 'Scroll Area',
  category: 'basics',
  summary:
    'Bounded scroll viewport with reserved edge rail, proportional thumb math, wheel and keyboard scrolling, and zero width shift on pointer enter.',
  parts: ['root', 'viewport', 'content', 'rail', 'thumb', 'spinner'],
  scenes: [
    {
      id: 'scroll-area-rest-hover-and-end',
      title: 'Resting vs Hovered Rail & Scroll End Visibility',
      description:
        'Resting transparent rail beside hovered well rail + ink thumb inside identical reserved padding, plus scroll-end view keeping the long path and last line visible.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const rows = SAMPLE_LINES.map((line) => div().child(line));
        return v_flex()
          .id('scene-scroll-area-comparison')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderScrollArea(ctx, {
              id: 'sink-scroll-rest',
              ariaLabel: 'Resting scroll area',
              viewportSize: 120,
              contentSize: 280,
              defaultScrollOffset: 0,
              children: rows,
            }),
            renderScrollArea(ctx, {
              id: 'sink-scroll-hovered',
              ariaLabel: 'Hovered scroll area',
              viewportSize: 120,
              contentSize: 280,
              scrollOffset: 80,
              hovered: true,
              children: rows,
            }),
            renderScrollArea(ctx, {
              id: 'sink-scroll-end',
              ariaLabel: 'Scroll area at end',
              viewportSize: 120,
              contentSize: 280,
              scrollOffset: 160,
              hovered: true,
              children: rows,
            }),
          ]);
      },
    },
    {
      id: 'scroll-area-states',
      title: 'Active Grip, Focus Frame, Compact, Disabled, and Pending',
      description:
        'Shows cyan active grip, warm keyboard focus frame, compact 10px reserved rail, disabled muted handle, and pending cue.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const rows = SAMPLE_LINES.slice(0, 5).map((line) => div().child(line));
        return h_flex()
          .id('scene-scroll-area-states')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderScrollArea(ctx, {
              id: 'sink-scroll-active',
              ariaLabel: 'Active dragging scroll area',
              viewportSize: 100,
              contentSize: 240,
              scrollOffset: 60,
              dragging: true,
              focused: true,
              density: 'compact',
              children: rows,
            }),
            renderScrollArea(ctx, {
              id: 'sink-scroll-disabled',
              ariaLabel: 'Disabled scroll area',
              viewportSize: 100,
              contentSize: 240,
              scrollOffset: 40,
              disabled: true,
              pending: true,
              children: rows,
            }),
          ]);
      },
    },
  ],
};

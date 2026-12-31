/**
 * Kitchen-sink catalogue scenes for `scroll-area`, verifying long paths and
 * last lines visible at scroll end, zero content-width shift when pointer
 * enters the reserved rail, active cyan grip, focus frame, and disabled/pending.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { resolvePartStyle } from '../../skins/contract.ts';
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
  summary: 'Browse a long list in a fixed space.',
  parts: ['root', 'viewport', 'content', 'rail', 'thumb', 'spinner'],
  scenes: [
    {
      id: 'scroll-area-rest-hover-and-end',
      title: 'Scroll position',
      description: 'Compare the start, middle, and end of the file list. Hover to reveal the rail.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const list = sampleList(ctx, SAMPLE_LINES);
        const viewportSize = 120;
        const end = list.contentSize - viewportSize;
        return v_flex()
          .id('scene-scroll-area-comparison')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderScrollArea(ctx, {
              id: 'sink-scroll-rest',
              ariaLabel: 'Resting scroll area',
              ...list,
              viewportSize,
              defaultScrollOffset: 0,
            }),
            renderScrollArea(ctx, {
              id: 'sink-scroll-hovered',
              ariaLabel: 'Hovered scroll area',
              ...sampleList(ctx, SAMPLE_LINES),
              viewportSize,
              scrollOffset: Math.round(end / 2),
              hovered: true,
            }),
            renderScrollArea(ctx, {
              id: 'sink-scroll-end',
              ariaLabel: 'Scroll area at end',
              ...sampleList(ctx, SAMPLE_LINES),
              viewportSize,
              scrollOffset: end,
              hovered: true,
            }),
          ]);
      },
    },
    {
      id: 'scroll-area-states',
      title: 'Focus and availability',
      description: 'Compare the active grip with a disabled list awaiting an update.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const lines = SAMPLE_LINES.slice(0, 5);
        return h_flex()
          .id('scene-scroll-area-states')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderScrollArea(ctx, {
              id: 'sink-scroll-active',
              ariaLabel: 'Active dragging scroll area',
              viewportSize: 100,
              ...sampleList(ctx, lines, 'compact'),
              scrollOffset: 32,
              dragging: true,
              focused: true,
            }),
            renderScrollArea(ctx, {
              id: 'sink-scroll-disabled',
              ariaLabel: 'Disabled scroll area',
              viewportSize: 100,
              ...sampleList(ctx, lines),
              scrollOffset: 40,
              disabled: true,
              pending: true,
            }),
          ]);
      },
    },
  ],
};

function sampleList(
  ctx: KitRenderContext,
  lines: readonly string[],
  density = ctx.density ?? 'regular',
) {
  const { skin, tokens } = resolveRenderEnvironment(ctx);
  const query = { component: 'scroll-area', variant: 'vertical', density };
  const { padding } = resolvePartStyle(skin, tokens, { ...query, part: 'viewport' });
  const { gap = 0 } = resolvePartStyle(skin, tokens, { ...query, part: 'content' });
  const inset =
    typeof padding === 'number'
      ? 2 * padding
      : (padding?.top ?? padding?.y ?? 0) + (padding?.bottom ?? padding?.y ?? 0);
  const height = tokens.space.s24;
  const children = lines.map((line) =>
    div().h(height).flex_shrink(0).truncate().text_ellipsis_start().child(line),
  );
  const contentSize = children.length * height + (children.length - 1) * gap + inset;
  return { children, contentSize, density };
}

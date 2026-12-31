/**
 * Kitchen-sink catalogue scenes for `badge`, comparing 0, 1, 100, and unknown
 * readings, semantic tones paired with grayscale-distinct leading symbols, and
 * compact vs regular density alongside live, pending, and disabled states.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitTone } from '../../skins/contract.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderBadge } from './badge.ts';

interface ToneSpecimen {
  readonly id: string;
  readonly tone: KitTone;
  readonly symbolText: string;
  readonly count: number | string;
  readonly label: string;
}

const TONE_SPECIMENS: readonly ToneSpecimen[] = [
  { id: 'neutral', tone: 'neutral', symbolText: '•', count: 4, label: 'Neutral' },
  { id: 'accent', tone: 'accent', symbolText: '◆', count: 12, label: 'Accent' },
  { id: 'info', tone: 'info', symbolText: '○', count: 3, label: 'Info' },
  { id: 'success', tone: 'success', symbolText: '✓', count: 18, label: 'Success' },
  { id: 'warning', tone: 'warning', symbolText: '▲', count: 2, label: 'Warning' },
  { id: 'danger', tone: 'danger', symbolText: '✕', count: 1, label: 'Danger' },
];

export const BADGE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'badge',
  title: 'Badge',
  category: 'basics',
  summary:
    'Flat status and count plate with caption ink, 12px tone-tinted leading symbol, reserved live-update width, and optional pending mark.',
  parts: ['root', 'symbol', 'count', 'spinner'],
  scenes: [
    {
      id: 'badge-counts-and-unknown',
      title: 'Counts & Unknown Scale',
      description:
        'Compares 0, 1, 100, and unknown (null) readings with reserved width so live count updates do not shift neighbors.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-badge-counts-and-unknown')
          .w_full()
          .gap(tokens.space.s8)
          .p(tokens.space.s12)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            h_flex()
              .id('sink-badge-scale-row')
              .gap(tokens.space.s8)
              .items_center()
              .children([
                renderBadge(ctx, {
                  id: 'sink-badge-zero',
                  symbolText: '•',
                  tone: 'neutral',
                  count: 0,
                  live: true,
                  ariaLabel: 'Zero queued jobs',
                }),
                renderBadge(ctx, {
                  id: 'sink-badge-one',
                  symbolText: '◆',
                  tone: 'accent',
                  count: 1,
                  live: true,
                  ariaLabel: 'One queued job',
                }),
                renderBadge(ctx, {
                  id: 'sink-badge-hundred',
                  symbolText: '✓',
                  tone: 'success',
                  count: 100,
                  live: true,
                  ariaLabel: 'One hundred completed jobs',
                }),
                renderBadge(ctx, {
                  id: 'sink-badge-unknown',
                  symbolText: '?',
                  count: null,
                  live: true,
                  ariaLabel: 'Job count unknown',
                }),
              ]),
            h_flex()
              .id('sink-badge-width-row')
              .gap(tokens.space.s8)
              .items_center()
              .children([
                div()
                  .id('sink-badge-width-caption')
                  .text_size(tokens.fontSize.xs)
                  .text_color(tokens.colors.soft)
                  .child('Unreserved vs reserved:'),
                renderBadge(ctx, {
                  id: 'sink-badge-unreserved',
                  count: 1,
                  reserveCountWidth: false,
                }),
                renderBadge(ctx, {
                  id: 'sink-badge-reserved',
                  count: 1,
                  reserveCountWidth: true,
                }),
              ]),
          ]);
      },
    },
    {
      id: 'badge-semantic-tones',
      title: 'Semantic Tones & Grayscale Symbols',
      description:
        'Tone color stays strictly on the 12px leading symbol while distinct glyph shapes preserve meaning in grayscale.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-badge-semantic-tones')
          .w_full()
          .gap(tokens.space.s8)
          .p(tokens.space.s12)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children(
            TONE_SPECIMENS.map((item) =>
              renderBadge(ctx, {
                id: `sink-badge-tone-${item.id}`,
                symbolText: item.symbolText,
                tone: item.tone,
                count: item.count,
                ariaLabel: `${item.label}: ${item.count}`,
              }),
            ),
          );
      },
    },
    {
      id: 'badge-density-and-states',
      title: 'Compact vs Regular Density & States',
      description:
        'Compares compact and regular plates alongside pending spinner and disabled visibility states.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-badge-density-and-states')
          .w_full()
          .gap(tokens.space.s8)
          .p(tokens.space.s12)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            h_flex()
              .id('sink-badge-density-compact-row')
              .gap(tokens.space.s8)
              .items_center()
              .children([
                div()
                  .id('sink-badge-compact-label')
                  .text_size(tokens.fontSize.xs)
                  .text_color(tokens.colors.soft)
                  .child('Compact'),
                renderBadge(ctx, {
                  id: 'sink-badge-compact-ready',
                  density: 'compact',
                  symbolText: '✓',
                  tone: 'success',
                  count: 24,
                }),
                renderBadge(ctx, {
                  id: 'sink-badge-compact-pending',
                  density: 'compact',
                  symbolText: '▲',
                  tone: 'warning',
                  count: 3,
                  pending: true,
                }),
                renderBadge(ctx, {
                  id: 'sink-badge-compact-disabled',
                  density: 'compact',
                  symbolText: '•',
                  tone: 'neutral',
                  count: 7,
                  disabled: true,
                }),
              ]),
            h_flex()
              .id('sink-badge-density-regular-row')
              .gap(tokens.space.s8)
              .items_center()
              .children([
                div()
                  .id('sink-badge-regular-label')
                  .text_size(tokens.fontSize.xs)
                  .text_color(tokens.colors.soft)
                  .child('Regular'),
                renderBadge(ctx, {
                  id: 'sink-badge-regular-ready',
                  density: 'regular',
                  symbolText: '✓',
                  tone: 'success',
                  count: 24,
                }),
                renderBadge(ctx, {
                  id: 'sink-badge-regular-pending',
                  density: 'regular',
                  symbolText: '▲',
                  tone: 'warning',
                  count: 3,
                  pending: true,
                }),
                renderBadge(ctx, {
                  id: 'sink-badge-regular-disabled',
                  density: 'regular',
                  symbolText: '•',
                  tone: 'neutral',
                  count: 7,
                  disabled: true,
                }),
              ]),
          ]);
      },
    },
  ],
};

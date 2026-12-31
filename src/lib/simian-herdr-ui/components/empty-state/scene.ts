/**
 * Kitchen-sink catalogue scenes for `empty-state`, comparing empty, filtered,
 * and unavailable conditions with distinct copy and recovery actions alongside
 * compact versus regular density framing.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderEmptyState } from './empty-state.ts';

export const EMPTY_STATE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'empty-state',
  title: 'Empty State',
  category: 'basics',
  summary:
    'Minimal centered feedback leaving the surrounding scene visible, with distinct empty, filtered, and unavailable states and an optional recovery action.',
  parts: ['root', 'heading', 'reason', 'action'],
  scenes: [
    {
      id: 'empty-state-kinds',
      title: 'Empty, Filtered, and Unavailable',
      description:
        'Compares empty, filtered empty with Clear filters, and unavailable with Retry using distinct copy over visible backdrop cards.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const frameBackdrop = (
          id: string,
          caption: string,
          content: NativeElement,
        ): NativeElement =>
          v_flex()
            .id(id)
            .w_full()
            .gap(tokens.space.s6)
            .p(tokens.space.s12)
            .bg(tokens.colors.surface)
            .border(tokens.stroke.hairline)
            .border_color(tokens.colors.border)
            .rounded(tokens.radius.sm)
            .children([
              div()
                .id(`${id}-caption`)
                .text_size(tokens.fontSize.xs)
                .text_color(tokens.colors.muted)
                .child(caption),
              content,
            ]);

        return v_flex()
          .id('scene-empty-state-kinds')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            frameBackdrop(
              'sink-empty-state-card-empty',
              'Empty (no items yet)',
              renderEmptyState(ctx, {
                id: 'sink-empty-state-empty',
                kind: 'empty',
                heading: 'No workspaces yet',
                reason: 'Create or pin a workspace to see recent activity here.',
              }),
            ),
            frameBackdrop(
              'sink-empty-state-card-filtered',
              'Filtered (no matches)',
              renderEmptyState(ctx, {
                id: 'sink-empty-state-filtered',
                kind: 'filtered',
                heading: 'No matching entries',
                reason: 'None of the active items match the current search and status filters.',
                actionLabel: 'Clear filters',
                onAction: () => {},
              }),
            ),
            frameBackdrop(
              'sink-empty-state-card-unavailable',
              'Unavailable (feed offline)',
              renderEmptyState(ctx, {
                id: 'sink-empty-state-unavailable',
                kind: 'unavailable',
                heading: 'Activity feed unavailable',
                reason: 'The telemetry stream is offline and cannot be read right now.',
                actionLabel: 'Retry',
                onAction: () => {},
              }),
            ),
          ]);
      },
    },
    {
      id: 'empty-state-density',
      title: 'Compact vs Regular Density',
      description:
        'Contrasts compact inspector framing against regular canvas padding and button height.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const densityCard = (id: string, label: string, content: NativeElement): NativeElement =>
          v_flex()
            .id(id)
            .flex_1()
            .gap(tokens.space.s6)
            .p(tokens.space.s10)
            .bg(tokens.colors.surface)
            .border(tokens.stroke.hairline)
            .border_color(tokens.colors.border)
            .rounded(tokens.radius.sm)
            .children([
              div()
                .id(`${id}-label`)
                .text_size(tokens.fontSize.xs)
                .text_color(tokens.colors.muted)
                .child(label),
              content,
            ]);

        return h_flex()
          .id('scene-empty-state-density')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            densityCard(
              'sink-empty-state-density-compact-card',
              'Compact density',
              renderEmptyState(ctx, {
                id: 'sink-empty-state-compact',
                kind: 'filtered',
                density: 'compact',
                heading: 'No matching runs',
                reason: 'Reset the narrow inspector filter to restore all runs.',
                actionLabel: 'Clear filters',
                onAction: () => {},
              }),
            ),
            densityCard(
              'sink-empty-state-density-regular-card',
              'Regular density',
              renderEmptyState(ctx, {
                id: 'sink-empty-state-regular',
                kind: 'unavailable',
                density: 'regular',
                heading: 'Metrics feed offline',
                reason: 'Reconnect the telemetry channel to resume live readings.',
                actionLabel: 'Retry',
                onAction: () => {},
              }),
            ),
          ]);
      },
    },
  ],
};

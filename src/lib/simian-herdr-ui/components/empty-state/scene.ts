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
  summary: 'Explain why a view is empty and offer a next step.',
  parts: ['root', 'heading', 'reason', 'action'],
  scenes: [
    {
      id: 'empty-state-kinds',
      title: 'Empty views',
      description: 'Compare a new workspace list, a filtered search, and an offline feed.',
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
              'Empty',
              renderEmptyState(ctx, {
                id: 'sink-empty-state-empty',
                kind: 'empty',
                heading: 'No workspaces yet',
                reason: 'Create or pin a workspace to see recent activity.',
              }),
            ),
            frameBackdrop(
              'sink-empty-state-card-filtered',
              'Filtered',
              renderEmptyState(ctx, {
                id: 'sink-empty-state-filtered',
                kind: 'filtered',
                heading: 'No matching entries',
                reason: 'Try a different search or clear the filters.',
                actionLabel: 'Clear filters',
                onAction: () => {},
              }),
            ),
            frameBackdrop(
              'sink-empty-state-card-unavailable',
              'Unavailable',
              renderEmptyState(ctx, {
                id: 'sink-empty-state-unavailable',
                kind: 'unavailable',
                heading: 'Activity unavailable',
                reason: 'The activity feed is offline.',
                actionLabel: 'Retry',
                onAction: () => {},
              }),
            ),
          ]);
      },
    },
    {
      id: 'empty-state-density',
      title: 'Spacing',
      description: 'Compare the space around the message and action at both densities.',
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
                reason: 'Clear the filters to see all runs.',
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
                reason: 'Reconnect to see live readings.',
                actionLabel: 'Retry',
                onAction: () => {},
              }),
            ),
          ]);
      },
    },
  ],
};

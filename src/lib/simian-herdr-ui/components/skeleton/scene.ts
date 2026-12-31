/**
 * Kitchen-sink catalogue scenes for `skeleton`, comparing static rule-filled
 * loading rows swapping to loaded rows without shifting neighboring controls,
 * and demonstrating that empty never displays a skeleton placeholder.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSkeleton } from './skeleton.ts';

export const SKELETON_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'skeleton',
  title: 'Skeleton',
  category: 'basics',
  summary: 'Reserve space while a row loads.',
  parts: ['root', 'image', 'title', 'value', 'empty'],
  scenes: [
    {
      id: 'skeleton-swap-alignment',
      title: 'Loading and loaded rows',
      description: 'Compare the position of Inspect before and after the data arrives.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-skeleton-swap')
          .gap(tokens.space.s8)
          .w_full()
          .children([
            h_flex()
              .id('scene-skeleton-loading-row')
              .gap(tokens.space.s8)
              .items_center()
              .w_full()
              .children([
                renderSkeleton(ctx, {
                  id: 'sink-skeleton-loading',
                  status: 'loading',
                  ariaLabel: 'Loading telemetry row',
                }),
                renderButton(ctx, {
                  id: 'sink-skeleton-neighbor-loading',
                  label: 'Inspect',
                  variant: 'outline',
                  size: 'sm',
                }),
              ]),
            h_flex()
              .id('scene-skeleton-loaded-row')
              .gap(tokens.space.s8)
              .items_center()
              .w_full()
              .children([
                renderSkeleton(ctx, {
                  id: 'sink-skeleton-loaded',
                  status: 'loaded',
                  loadedImage: '◈',
                  loadedTitle: 'Relay Node Alpha',
                  loadedValue: '14 active sessions',
                }),
                renderButton(ctx, {
                  id: 'sink-skeleton-neighbor-loaded',
                  label: 'Inspect',
                  variant: 'outline',
                  size: 'sm',
                }),
              ]),
          ]);
      },
    },
    {
      id: 'skeleton-empty-and-density',
      title: 'Empty and loading states',
      description: 'Compare an empty result with a compact row and a card that are still loading.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-skeleton-empty')
          .gap(tokens.space.s8)
          .w_full()
          .children([
            renderSkeleton(ctx, {
              id: 'sink-skeleton-empty',
              status: 'empty',
              emptyLabel: 'No pending jobs reported',
            }),
            renderSkeleton(ctx, {
              id: 'sink-skeleton-compact',
              status: 'loading',
              density: 'compact',
              ariaLabel: 'Loading compact row',
            }),
            renderSkeleton(ctx, {
              id: 'sink-skeleton-card',
              status: 'loading',
              variant: 'card',
              ariaLabel: 'Loading card',
            }),
          ]);
      },
    },
  ],
};

/**
 * Kitchen-sink catalogue scenes for `card`, demonstrating edge-flush artwork vs
 * plain glass surfaces, selectable interactive headers with cyan selected edge
 * rules, embedded footer buttons taking independent focus and hover, and
 * compact vs regular density metrics.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderCard } from './card.ts';

export const CARD_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'card',
  title: 'Card',
  category: 'basics',
  summary: 'Group a title, details, and actions in one card.',
  parts: ['root', 'art', 'identity', 'selectTrigger', 'title', 'subtitle', 'rows', 'footer'],
  scenes: [
    {
      id: 'card-art-vs-plain',
      title: 'Artwork',
      description: 'Compare a card with an image and one with just a title.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-card-art-vs-plain')
          .w_full()
          .gap(tokens.space.s12)
          .items_start()
          .children([
            renderCard(ctx, {
              id: 'sink-card-with-art',
              artSrc: 'mods/simian-space/galaxy.webp',
              artAlt: 'Sector spiral backdrop',
              title: 'Vega Relay',
              subtitle: 'Core sector · 4 active nodes',
              rows: [
                { id: 'status', label: 'Status', value: 'Nominal' },
                { id: 'throughput', label: 'Throughput', value: '1.8 GB/s' },
                { id: 'queue', label: 'Queue depth', value: '2' },
              ],
            }),
            renderCard(ctx, {
              id: 'sink-card-without-art',
              title: 'Local build cache',
              subtitle: 'Last cleared yesterday',
              rows: [
                { id: 'hit-rate', label: 'Hit rate', value: '94%' },
                { id: 'storage', label: 'Storage', value: '412 MB' },
                { id: 'workers', label: 'Workers', value: '6' },
              ],
            }),
          ]);
      },
    },
    {
      id: 'card-interactive-selected',
      title: 'Header selection',
      description: 'Click a heading or press Enter or Space to toggle selection.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-card-interactive-selected')
          .w_full()
          .gap(tokens.space.s10)
          .children([
            renderCard(ctx, {
              id: 'sink-card-selectable-rest',
              title: 'Standby cluster',
              subtitle: 'North region',
              selectable: true,
              defaultSelected: false,
              rows: [
                { id: 'region', label: 'Region', value: 'North' },
                { id: 'load', label: 'Load', value: '18%' },
              ],
            }),
            renderCard(ctx, {
              id: 'sink-card-selectable-active',
              title: 'Primary cluster',
              subtitle: 'Central region',
              selectable: true,
              defaultSelected: true,
              rows: [
                { id: 'region', label: 'Region', value: 'Central' },
                { id: 'load', label: 'Load', value: '64%' },
              ],
            }),
            renderCard(ctx, {
              id: 'sink-card-selectable-focused',
              title: 'Backup cluster',
              subtitle: 'South region',
              selectable: true,
              defaultSelected: true,
              focused: true,
              rows: [
                { id: 'region', label: 'Region', value: 'South' },
                { id: 'load', label: 'Load', value: '41%' },
              ],
            }),
          ]);
      },
    },
    {
      id: 'card-embedded-actions',
      title: 'Footer actions',
      description: 'The footer buttons work independently of the header.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCard(ctx, {
          id: 'sink-card-embedded-actions',
          artSrc: 'mods/simian-space/galaxy.webp',
          artAlt: 'Deep field backdrop',
          title: 'Relay monitor',
          subtitle: 'Live status',
          selectable: true,
          defaultSelected: true,
          rows: [
            { id: 'agents', label: 'Active agents', value: '5' },
            { id: 'uptime', label: 'Uptime', value: '14h 22m' },
            { id: 'alerts', label: 'Alerts', value: '0' },
          ],
          footerZone: [
            renderButton(ctx, {
              id: 'sink-card-action-inspect',
              label: 'Inspect',
              variant: 'ghost',
              density: 'compact',
            }),
            renderButton(ctx, {
              id: 'sink-card-action-focus',
              label: 'Focus',
              variant: 'outline',
              density: 'compact',
            }),
            renderButton(ctx, {
              id: 'sink-card-action-deploy',
              label: 'Sync',
              variant: 'solid',
              tone: 'accent',
              density: 'compact',
            }),
          ],
        }),
    },
    {
      id: 'card-density',
      title: 'Card spacing',
      description: 'Compare the margins around the title, rows, and footer.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-card-density')
          .w_full()
          .gap(tokens.space.s12)
          .items_start()
          .children([
            renderCard(ctx, {
              id: 'sink-card-compact',
              title: 'Compact view',
              subtitle: '10 px inset',
              density: 'compact',
              rows: [
                { id: 'frames', label: 'Frame time', value: '4.1 ms' },
                { id: 'memory', label: 'Heap', value: '62 MB' },
              ],
              footerZone: renderButton(ctx, {
                id: 'sink-card-compact-btn',
                label: 'Reset',
                variant: 'subtle',
                density: 'compact',
              }),
            }),
            renderCard(ctx, {
              id: 'sink-card-regular',
              title: 'Regular view',
              subtitle: '12 px inset',
              density: 'regular',
              rows: [
                { id: 'frames', label: 'Frame time', value: '4.1 ms' },
                { id: 'memory', label: 'Heap', value: '62 MB' },
              ],
              footerZone: renderButton(ctx, {
                id: 'sink-card-regular-btn',
                label: 'Reset',
                variant: 'subtle',
                density: 'regular',
              }),
            }),
          ]);
      },
    },
  ],
};

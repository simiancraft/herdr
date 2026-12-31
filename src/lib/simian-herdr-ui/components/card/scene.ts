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
  summary:
    'Square glass surface with optional flush artwork, plate identity header, selectable cyan edge trigger, label-value rows, and ruled action footer.',
  parts: ['root', 'art', 'identity', 'selectTrigger', 'title', 'subtitle', 'rows', 'footer'],
  scenes: [
    {
      id: 'card-art-vs-plain',
      title: 'With Art vs Without Art',
      description:
        'Edge-flush artwork above a plate title band paired beside a plain glass card without artwork.',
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
                { id: 'queue', label: 'Queue Depth', value: '2' },
              ],
            }),
            renderCard(ctx, {
              id: 'sink-card-without-art',
              title: 'Local Build Cache',
              subtitle: 'No artwork · glass surface',
              rows: [
                { id: 'hit-rate', label: 'Hit Rate', value: '94%' },
                { id: 'storage', label: 'Storage', value: '412 MB' },
                { id: 'workers', label: 'Workers', value: '6' },
              ],
            }),
          ]);
      },
    },
    {
      id: 'card-interactive-selected',
      title: 'Selected & Interactive Header',
      description:
        'Selectable card headers expose a tab-stop button with a 2px cyan edge when selected, keeping focus framed inside the edge.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-card-interactive-selected')
          .w_full()
          .gap(tokens.space.s10)
          .children([
            renderCard(ctx, {
              id: 'sink-card-selectable-rest',
              title: 'Standby Cluster',
              subtitle: 'Click, Enter, or Space to select',
              selectable: true,
              defaultSelected: false,
              rows: [
                { id: 'region', label: 'Region', value: 'North' },
                { id: 'load', label: 'Load', value: '18%' },
              ],
            }),
            renderCard(ctx, {
              id: 'sink-card-selectable-active',
              title: 'Primary Cluster',
              subtitle: 'Selected header with cyan edge',
              selectable: true,
              defaultSelected: true,
              rows: [
                { id: 'region', label: 'Region', value: 'Central' },
                { id: 'load', label: 'Load', value: '64%' },
              ],
            }),
            renderCard(ctx, {
              id: 'sink-card-selectable-focused',
              title: 'Focused Selected Cluster',
              subtitle: 'Warm focus frame inset inside cyan edge',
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
      title: 'Embedded Footer Actions',
      description:
        'Interactive card with flush art and embedded footer buttons that own independent focus, hover, and press handlers without nested buttons.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCard(ctx, {
          id: 'sink-card-embedded-actions',
          artSrc: 'mods/simian-space/galaxy.webp',
          artAlt: 'Deep field backdrop',
          title: 'Orbital Watchdog',
          subtitle: 'Interactive header + independent footer actions',
          selectable: true,
          defaultSelected: true,
          rows: [
            { id: 'agents', label: 'Active Agents', value: '5' },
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
      title: 'Compact vs Regular Density',
      description:
        'Independent compact (10px inset) and regular (12px inset) spacing across header, body rows, and ruled footer.',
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
              title: 'Compact Telemetry',
              subtitle: '10px inset',
              density: 'compact',
              rows: [
                { id: 'frames', label: 'Frame Time', value: '4.1 ms' },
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
              title: 'Regular Telemetry',
              subtitle: '12px inset',
              density: 'regular',
              rows: [
                { id: 'frames', label: 'Frame Time', value: '4.1 ms' },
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

/**
 * Kitchen-sink catalogue scenes for the `viewport` 2D pan and zoom component.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { READOUT_FONT } from '../../skins/tokens.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderViewport, type ViewportItem } from './viewport.ts';

const SECTOR_BEACON_ITEMS: readonly ViewportItem[] = [
  { id: 'b-north', label: 'North Relay', x: 40, y: 32, badge: 'N-01' },
  { id: 'b-core', label: 'Central Hub', x: 184, y: 96, badge: 'C-04' },
  { id: 'b-east', label: 'East Array', x: 332, y: 54, badge: 'E-09' },
  { id: 'b-south', label: 'South Gate', x: 112, y: 172, badge: 'S-12' },
  { id: 'b-west', label: 'West Probe', x: 296, y: 168, badge: 'W-07' },
];

const CLUSTER_BASE_ITEMS: readonly ViewportItem[] = [
  { id: 'c-primary', label: 'Relay Alpha', x: 100, y: 60, badge: '98%' },
  { id: 'c-secondary', label: 'Relay Beta', x: 210, y: 110, badge: '94%' },
  { id: 'c-tertiary', label: 'Relay Gamma', x: 64, y: 148, badge: '89%' },
];

const READONLY_ITEMS: readonly ViewportItem[] = [
  { id: 'ro-a', label: 'Anchor 01', x: 48, y: 48, badge: 'LOCK' },
  { id: 'ro-b', label: 'Anchor 02', x: 152, y: 112, badge: 'LOCK' },
];

const CLUSTER_INITIAL_TRANSFORM = { panX: -48, panY: -28, zoom: 1.4 } as const;
const SIDE_BY_SIDE_WIDTH = 280;
const SIDE_BY_SIDE_HEIGHT = 180;

export const VIEWPORT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'viewport',
  title: 'Viewport',
  category: 'canvas-and-charts',
  summary:
    'Interactive 2D pan and zoom spatial canvas supporting drag panning, wheel zoom-toward-pointer, keyboard navigation, fit-to-bounds, and projected item selection.',
  parts: ['root', 'toolbar', 'hud', 'stage', 'item'],
  scenes: [
    {
      id: 'viewport-sector-map',
      title: 'Interactive sector beacon map',
      description:
        'Supports pointer drag pan, wheel zoom-at-pointer, keyboard navigation (Arrow keys, +, -, 0, Home key, and Fit), and toolbar 100% and Fit controls.',
      render: (ctx) =>
        renderViewport(ctx, {
          id: 'scene-viewport-sector-map',
          ariaLabel: 'Sector beacon map',
          items: SECTOR_BEACON_ITEMS,
          defaultSelectedItemId: 'b-core',
        }),
    },
    {
      id: 'viewport-cluster-inspection',
      title: 'Pre-zoomed cluster inspection with custom contentZone',
      description:
        'Starts zoomed into a relay cluster with a selected beacon and a custom telemetry card passed via the named contentZone prop.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const clusterItems: readonly ViewportItem[] = CLUSTER_BASE_ITEMS.map((item) =>
          item.id === 'c-primary'
            ? {
                ...item,
                selected: true,
                contentZone: v_flex()
                  .id('scene-viewport-cluster-card')
                  .gap(tokens.space.s2)
                  .children([
                    div()
                      .text_size(tokens.fontSize.xs)
                      .font_weight(tokens.fontWeight.semibold)
                      .text_color(tokens.colors.foreground)
                      .child('Relay Alpha · Primary'),
                    div()
                      .font_family(READOUT_FONT)
                      .text_size(tokens.fontSize.nano)
                      .text_color(tokens.colors.accent)
                      .child('link 98% · 14 ms'),
                  ]),
              }
            : item,
        );
        return renderViewport(ctx, {
          id: 'scene-viewport-cluster',
          ariaLabel: 'Cluster inspection viewport',
          defaultTransform: CLUSTER_INITIAL_TRANSFORM,
          defaultSelectedItemId: 'c-primary',
          items: clusterItems,
        });
      },
    },
    {
      id: 'viewport-empty-and-disabled',
      title: 'Empty spatial stage and disabled read-only viewport',
      description:
        'Shows an empty spatial stage alongside a disabled read-only viewport with locked controls and crosshair.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-viewport-empty-disabled-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderViewport(ctx, {
              id: 'scene-viewport-empty',
              ariaLabel: 'Empty spatial stage',
              width: SIDE_BY_SIDE_WIDTH,
              height: SIDE_BY_SIDE_HEIGHT,
              items: [],
            }),
            renderViewport(ctx, {
              id: 'scene-viewport-disabled',
              ariaLabel: 'Read-only locked viewport',
              width: SIDE_BY_SIDE_WIDTH,
              height: SIDE_BY_SIDE_HEIGHT,
              disabled: true,
              items: READONLY_ITEMS,
            }),
          ]);
      },
    },
  ],
};

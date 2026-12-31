/**
 * Kitchen-sink catalogue scenes for `panel`, comparing an overlay panel above
 * a bright simulated backdrop against a docked glass panel, showing dense
 * groups divided by `renderSeparator`, and demonstrating right-aligned
 * `renderButton` utilities with single focus.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSeparator } from '../separator/separator.ts';
import { renderPanel } from './panel.ts';

export const PANEL_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'panel',
  title: 'Panel',
  category: 'basics',
  summary:
    'Glass or opaque overlay section and inspector shell with a plate heading band, right-aligned utilities, 16px section gap, and visually attached footer.',
  parts: ['root', 'header', 'heading', 'utilities', 'body', 'footer'],
  scenes: [
    {
      id: 'panel-overlay-vs-docked',
      title: 'Overlay Above Bright Backdrop vs Docked',
      description:
        'Overlay panels switch to opaque surface backing so titles and rows remain legible over bright backdrops, while docked panels use the glass shell.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-panel-overlay-vs-docked')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            v_flex()
              .id('sink-panel-bright-backdrop')
              .w_full()
              .p(tokens.space.s12)
              .gap(tokens.space.s8)
              .bg(tokens.colors.warning)
              .rounded(tokens.radius.sm)
              .children([
                div()
                  .id('sink-panel-bright-label')
                  .text_size(tokens.fontSize.xs)
                  .font_weight(tokens.fontWeight.semibold)
                  .text_color(tokens.colors.accentForeground)
                  .child('Simulated bright backdrop'),
                renderPanel(ctx, {
                  id: 'sink-panel-overlay',
                  title: 'Sector Telemetry',
                  variant: 'overlay',
                  utilitiesZone: [
                    renderButton(ctx, {
                      id: 'sink-panel-overlay-pin',
                      label: 'Pin',
                      variant: 'ghost',
                      density: 'compact',
                    }),
                    renderButton(ctx, {
                      id: 'sink-panel-overlay-close',
                      label: 'Close',
                      variant: 'ghost',
                      density: 'compact',
                    }),
                  ],
                  bodyZone: [
                    buildMetricGroup(ctx, 'sink-panel-overlay-group-a', [
                      ['Active Relays', '14 / 16'],
                      ['Signal Drift', '0.02 ms'],
                    ]),
                    renderSeparator(ctx, { id: 'sink-panel-overlay-sep' }),
                    buildMetricGroup(ctx, 'sink-panel-overlay-group-b', [
                      ['Uplink Queue', '3 pending'],
                      ['Window Mode', 'Overlay'],
                    ]),
                  ],
                  footerZone: [
                    div()
                      .id('sink-panel-overlay-status')
                      .text_size(tokens.fontSize.xs)
                      .text_color(tokens.colors.soft)
                      .child('Updated just now'),
                    renderButton(ctx, {
                      id: 'sink-panel-overlay-apply',
                      label: 'Sync Now',
                      variant: 'outline',
                      density: 'compact',
                    }),
                  ],
                }),
              ]),
            v_flex()
              .id('sink-panel-docked-backdrop')
              .w_full()
              .p(tokens.space.s12)
              .gap(tokens.space.s8)
              .bg(tokens.colors.well)
              .rounded(tokens.radius.sm)
              .children([
                div()
                  .id('sink-panel-docked-label')
                  .text_size(tokens.fontSize.xs)
                  .font_weight(tokens.fontWeight.medium)
                  .text_color(tokens.colors.soft)
                  .child('Docked workspace column'),
                renderPanel(ctx, {
                  id: 'sink-panel-docked',
                  title: 'Workspace Inspector',
                  variant: 'docked',
                  utilitiesZone: [
                    renderButton(ctx, {
                      id: 'sink-panel-docked-refresh',
                      label: 'Refresh',
                      variant: 'ghost',
                      density: 'compact',
                    }),
                  ],
                  bodyZone: [
                    buildMetricGroup(ctx, 'sink-panel-docked-group-a', [
                      ['Session Count', '6 active'],
                      ['Memory Footprint', '184 MB'],
                    ]),
                    renderSeparator(ctx, { id: 'sink-panel-docked-sep' }),
                    buildMetricGroup(ctx, 'sink-panel-docked-group-b', [
                      ['Active Profile', 'Default'],
                      ['Layout Mode', 'Docked'],
                    ]),
                  ],
                  footerZone: div()
                    .id('sink-panel-docked-footer-note')
                    .text_size(tokens.fontSize.xs)
                    .text_color(tokens.colors.soft)
                    .child('Footer attached with 1px top rule'),
                }),
              ]),
          ]);
      },
    },
    {
      id: 'panel-dense-utilities-focus',
      title: 'Dense Groups & Single Utility Focus',
      description:
        'Dense key-value groups separated by hairline rules with right-aligned button utilities where focus frames only the targeted button.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderPanel(ctx, {
          id: 'sink-panel-dense-focus',
          title: 'Build Pipeline Inspector',
          headingLevel: 3,
          utilitiesZone: [
            renderButton(ctx, {
              id: 'sink-panel-focus-filter',
              label: 'Filter',
              variant: 'ghost',
              density: 'compact',
              focused: true,
            }),
            renderButton(ctx, {
              id: 'sink-panel-focus-export',
              label: 'Export',
              variant: 'ghost',
              density: 'compact',
            }),
          ],
          bodyZone: [
            buildMetricGroup(ctx, 'sink-panel-dense-a', [
              ['Target', 'linux-x64'],
              ['Compiler', 'TypeScript 7'],
            ]),
            renderSeparator(ctx, {
              id: 'sink-panel-dense-sep-a',
              caption: 'Checks',
            }),
            buildMetricGroup(ctx, 'sink-panel-dense-b', [
              ['Biome Lint', 'Clean'],
              ['Unit Suite', 'Passing'],
            ]),
          ],
          footerZone: [
            div().id('sink-panel-dense-summary').child('All verification targets ready'),
            renderButton(ctx, {
              id: 'sink-panel-dense-run',
              label: 'Run Gate',
              variant: 'solid',
              tone: 'accent',
              density: 'compact',
            }),
          ],
        }),
    },
    {
      id: 'panel-density-and-selection',
      title: 'Compact vs Regular Density & Selection',
      description:
        'Independent 10px compact and 12px regular insets, optional selected accent edge, and clean omission of unused utilities or footer slots.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-panel-density-and-selection')
          .w_full()
          .gap(tokens.space.s10)
          .children([
            renderPanel(ctx, {
              id: 'sink-panel-compact-selected',
              title: 'Selected Compact Inspector',
              density: 'compact',
              selected: true,
              bodyZone: buildMetricGroup(ctx, 'sink-panel-compact-group', [
                ['Inset', '10px compact'],
                ['Section Gap', '16px'],
              ]),
            }),
            renderPanel(ctx, {
              id: 'sink-panel-regular-plain',
              title: 'Regular Minimal Panel',
              density: 'regular',
              bodyZone: buildMetricGroup(ctx, 'sink-panel-regular-group', [
                ['Inset', '12px regular'],
                ['Optional Slots', 'Utilities and footer omitted'],
              ]),
            }),
          ]);
      },
    },
  ],
};

function buildMetricGroup(
  ctx: KitRenderContext,
  idPrefix: string,
  rows: ReadonlyArray<readonly [string, string]>,
): NativeElement {
  const { tokens } = resolveRenderEnvironment(ctx);
  return v_flex()
    .id(idPrefix)
    .w_full()
    .gap(tokens.space.s6)
    .children(
      rows.map(([label, value], index) =>
        h_flex()
          .id(`${idPrefix}-row-${index}`)
          .w_full()
          .items_center()
          .justify_between()
          .gap(tokens.space.s8)
          .children([
            div()
              .id(`${idPrefix}-label-${index}`)
              .text_size(tokens.fontSize.sm)
              .text_color(tokens.colors.soft)
              .child(label),
            div()
              .id(`${idPrefix}-value-${index}`)
              .text_size(tokens.fontSize.sm)
              .font_weight(tokens.fontWeight.medium)
              .text_color(tokens.colors.foreground)
              .child(value),
          ]),
      ),
    );
}

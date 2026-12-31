/**
 * Kitchen-sink catalogue scenes for `drawer`, demonstrating a right-docked
 * inspector beside a visible sector telemetry canvas, left and bottom docked
 * edge variants, and a modal veil drawer with Escape and focus return to the
 * invoking trigger.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { HEADING_FONT, type KitTokens } from '../../skins/tokens.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderDrawer } from './drawer.ts';

export const DRAWER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'drawer',
  title: 'Drawer',
  category: 'layers-and-collections',
  summary: 'Reveal an edge panel while retaining spatial context beside it.',
  parts: [
    'root',
    'context',
    'trigger',
    'veil',
    'panel',
    'header',
    'title',
    'description',
    'body',
    'footer',
    'close',
  ],
  scenes: [
    {
      id: 'drawer-right-inspector',
      title: 'Right-docked inspector',
      description:
        'Inspect selected details while the sector telemetry canvas remains interactive.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const frameH = tokens.space.s32 * 8;
        const panelW = tokens.space.s32 * 8;
        return frameWorkspace(
          tokens,
          'scene-drawer-right-inspector',
          frameH,
          renderDrawer(ctx, {
            id: 'sink-drawer-right',
            side: 'right',
            modal: false,
            defaultOpen: true,
            size: panelW,
            triggerLabel: 'Toggle inspector',
            title: 'Sector inspector',
            description: 'Live readouts beside the active viewport.',
            contextZone: buildTelemetryCanvas(tokens, 'sink-drawer-right-canvas', 'Sector 04', [
              ['Active beacons', '12 online'],
              ['Relay latency', '1.4 ms'],
              ['Signal margin', '98.2%'],
            ]),
            bodyZone: buildMetricList(tokens, 'sink-drawer-right-metrics', [
              ['Selected relay', 'North array'],
              ['Power draw', '42.6 kW'],
              ['Drift guard', 'Nominal'],
            ]),
            footerZone: [
              renderButton(ctx, {
                id: 'sink-drawer-right-reset',
                label: 'Reset',
                variant: 'ghost',
                density: 'compact',
              }),
              renderButton(ctx, {
                id: 'sink-drawer-right-apply',
                label: 'Apply',
                variant: 'solid',
                tone: 'accent',
                density: 'compact',
              }),
            ],
          }),
        );
      },
    },
    {
      id: 'drawer-left-and-bottom',
      title: 'Left and bottom edge docks',
      description: 'Compare a left navigation rail and a bottom diagnostics tray.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const leftFrameH = tokens.space.s32 * 6;
        const bottomFrameH = tokens.space.s32 * 8;
        const railW = tokens.space.s32 * 7;
        const trayH = tokens.space.s32 * 4;
        return v_flex()
          .id('scene-drawer-left-and-bottom')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            frameWorkspace(
              tokens,
              'sink-drawer-left-frame',
              leftFrameH,
              renderDrawer(ctx, {
                id: 'sink-drawer-left',
                side: 'left',
                modal: false,
                defaultOpen: true,
                size: railW,
                triggerLabel: 'Toggle rail',
                title: 'Waypoints',
                description: 'Docked on the left edge.',
                contextZone: buildTelemetryCanvas(
                  tokens,
                  'sink-drawer-left-canvas',
                  'Corridor map',
                  [
                    ['Open routes', '4 corridors'],
                    ['Traffic load', 'Low'],
                  ],
                ),
                bodyZone: buildMetricList(tokens, 'sink-drawer-left-items', [
                  ['Hub alpha', 'Docked'],
                  ['Relay beta', 'Standby'],
                ]),
              }),
            ),
            frameWorkspace(
              tokens,
              'sink-drawer-bottom-frame',
              bottomFrameH,
              renderDrawer(ctx, {
                id: 'sink-drawer-bottom',
                side: 'bottom',
                modal: false,
                defaultOpen: true,
                size: trayH,
                triggerLabel: 'Toggle log tray',
                title: 'Event stream',
                description: 'Docked along the bottom edge.',
                contextZone: buildTelemetryCanvas(
                  tokens,
                  'sink-drawer-bottom-canvas',
                  'Telemetry feed',
                  [
                    ['Packet rate', '120 / s'],
                    ['Dropped frames', '0'],
                  ],
                ),
                bodyZone: buildMetricList(tokens, 'sink-drawer-bottom-items', [
                  ['12:04:18', 'Relay link verified'],
                  ['12:04:22', 'Checksums matched'],
                ]),
              }),
            ),
          ]);
      },
    },
    {
      id: 'drawer-modal-veil',
      title: 'Modal veil drawer',
      description: 'Press Escape, click Close, or click the veil; keyboard close returns focus.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const frameH = tokens.space.s32 * 8;
        const panelW = tokens.space.s32 * 8;
        return frameWorkspace(
          tokens,
          'scene-drawer-modal-veil',
          frameH,
          renderDrawer(ctx, {
            id: 'sink-drawer-modal',
            side: 'right',
            modal: true,
            containFocus: false,
            defaultOpen: true,
            size: panelW,
            triggerLabel: 'Review handoff',
            title: 'Relay handoff',
            description: 'Translucent veil preserves workspace framing behind the overlay.',
            contextZone: buildTelemetryCanvas(
              tokens,
              'sink-drawer-modal-canvas',
              'Active workspace',
              [
                ['Primary link', 'Channel A'],
                ['Backup link', 'Channel B'],
                ['Queue state', 'Ready'],
              ],
            ),
            bodyZone: buildMetricList(tokens, 'sink-drawer-modal-details', [
              ['Target node', 'Station 09'],
              ['Validation', 'Passed'],
              ['Rollback window', '30 s'],
            ]),
            footerZone: [
              renderButton(ctx, {
                id: 'sink-drawer-modal-cancel',
                label: 'Cancel',
                variant: 'outline',
                density: 'compact',
              }),
              renderButton(ctx, {
                id: 'sink-drawer-modal-confirm',
                label: 'Confirm handoff',
                variant: 'solid',
                tone: 'accent',
                density: 'compact',
              }),
            ],
          }),
        );
      },
    },
  ],
};

function frameWorkspace(
  t: KitTokens,
  id: string,
  height: number,
  content: NativeElement,
): NativeElement {
  return div()
    .id(id)
    .w_full()
    .h(height)
    .bg(t.colors.well)
    .border(t.stroke.hairline)
    .border_color(t.colors.border)
    .rounded(t.radius.sm)
    .overflow_hidden()
    .child(content);
}

function buildTelemetryCanvas(
  t: KitTokens,
  id: string,
  heading: string,
  rows: ReadonlyArray<readonly [string, string]>,
): NativeElement {
  return v_flex()
    .id(id)
    .w_full()
    .flex_1()
    .p(t.space.s12)
    .gap(t.space.s8)
    .children([
      div()
        .id(`${id}-heading`)
        .font_family(HEADING_FONT)
        .text_size(t.fontSize.title)
        .font_weight(t.fontWeight.semibold)
        .text_color(t.colors.foreground)
        .child(heading),
      buildMetricList(t, `${id}-rows`, rows),
    ]);
}

function buildMetricList(
  t: KitTokens,
  id: string,
  rows: ReadonlyArray<readonly [string, string]>,
): NativeElement {
  return v_flex()
    .id(id)
    .w_full()
    .gap(t.space.s6)
    .children(
      rows.map(([label, value], index) =>
        h_flex()
          .id(`${id}-row-${index}`)
          .w_full()
          .items_center()
          .justify_between()
          .gap(t.space.s8)
          .children([
            div()
              .id(`${id}-label-${index}`)
              .text_size(t.fontSize.xs)
              .text_color(t.colors.soft)
              .child(label),
            div()
              .id(`${id}-value-${index}`)
              .text_size(t.fontSize.xs)
              .font_weight(t.fontWeight.medium)
              .text_color(t.colors.foreground)
              .child(value),
          ]),
      ),
    );
}

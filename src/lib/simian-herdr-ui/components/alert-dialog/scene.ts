/**
 * Kitchen-sink catalogue scenes for `alert-dialog`, demonstrating an open
 * destructive confirmation over workspace context, an invoking trigger flow
 * with focus restoration on Cancel or Confirm, and a high-severity
 * non-Escape-dismissible warning decision paired with a pending async
 * confirmation state.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderPanel } from '../panel/panel.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { createAlertDialogController, renderAlertDialog } from './alert-dialog.ts';

export const ALERT_DIALOG_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'alert-dialog',
  title: 'Alert Dialog',
  category: 'layers-and-collections',
  summary:
    'Require an explicit decision before returning to the underlying task. Distinguish cancellation from the consequential action.',
  parts: [
    'root',
    'trigger',
    'veil',
    'panel',
    'symbol',
    'header',
    'title',
    'description',
    'body',
    'footer',
    'cancelAction',
    'confirmAction',
  ],
  scenes: [
    {
      id: 'alert-dialog-destructive-confirm',
      title: 'Destructive confirmation over workspace context',
      description:
        'Open danger alert dialog contrasting safe Cancel against consequential Purge telemetry with outside veil press locked.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const controller = createAlertDialogController();
        return div()
          .id('scene-alert-dialog-destructive')
          .relative()
          .w_full()
          .rounded(tokens.radius.sm)
          .overflow_hidden()
          .children([
            v_flex()
              .id('sink-alert-dialog-underlay')
              .w_full()
              .p(tokens.space.s16)
              .gap(tokens.space.s12)
              .bg(tokens.colors.well)
              .children([
                renderPanel(ctx, {
                  id: 'sink-alert-dialog-underlay-panel',
                  title: 'Telemetry retention workspace',
                  bodyZone: [
                    buildContextRow(
                      ctx,
                      'sink-alert-dialog-ctx-0',
                      'Archive partition',
                      'us-east-1',
                    ),
                    buildContextRow(
                      ctx,
                      'sink-alert-dialog-ctx-1',
                      'Stored spans',
                      '1.42M records',
                    ),
                    buildContextRow(ctx, 'sink-alert-dialog-ctx-2', 'Disk usage', '18.6 GB'),
                    buildContextRow(ctx, 'sink-alert-dialog-ctx-3', 'Last snapshot', '12 min ago'),
                  ],
                  footerZone: div()
                    .id('sink-alert-dialog-underlay-note')
                    .text_size(tokens.fontSize.xs)
                    .text_color(tokens.colors.soft)
                    .child('Outside veil clicks are locked until an explicit decision is made'),
                }),
              ]),
            v_flex()
              .id('sink-alert-dialog-overlay-layer')
              .absolute()
              .inset_0()
              .w_full()
              .h_full()
              .children([
                renderAlertDialog(ctx, {
                  id: 'sink-alert-dialog-purge',
                  defaultOpen: true,
                  containFocus: false,
                  controller,
                  tone: 'danger',
                  title: 'Purge telemetry archive?',
                  description:
                    'This permanently deletes 1.42M archived telemetry records and cannot be undone.',
                  bodyZone: div()
                    .id('sink-alert-dialog-purge-scope')
                    .text_size(tokens.fontSize.xs)
                    .text_color(tokens.colors.soft)
                    .child('Target scope: us-east-1 cold archive (18.6 GB)'),
                  cancelLabel: 'Cancel',
                  confirmLabel: 'Purge telemetry',
                }),
              ]),
          ]);
      },
    },
    {
      id: 'alert-dialog-trigger-flow',
      title: 'Invoking trigger and focus return',
      description:
        'Open from the trigger, choose Cancel or Terminate worker, and restore focus to the invoking trigger.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const controller = createAlertDialogController();
        return v_flex()
          .id('scene-alert-dialog-trigger-flow')
          .w_full()
          .p(tokens.space.s16)
          .gap(tokens.space.s10)
          .bg(tokens.colors.well)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            div()
              .id('sink-alert-dialog-trigger-note')
              .text_size(tokens.fontSize.xs)
              .text_color(tokens.colors.soft)
              .child(
                'Activate the trigger to review the decision. Both Cancel and Confirm return focus to the trigger.',
              ),
            renderAlertDialog(ctx, {
              id: 'sink-alert-dialog-trigger-example',
              defaultOpen: false,
              controller,
              tone: 'danger',
              triggerLabel: 'Terminate worker',
              title: 'Terminate worker node-07?',
              description:
                'In-flight jobs will be aborted immediately and reassigned to healthy workers.',
              cancelLabel: 'Cancel',
              confirmLabel: 'Terminate worker',
            }),
          ]);
      },
    },
    {
      id: 'alert-dialog-locked-pending',
      title: 'Non-Escape warning decision and pending confirmation',
      description:
        'High-severity warning requiring explicit action (Escape disabled) alongside an in-flight async confirmation.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-alert-dialog-locked-pending')
          .w_full()
          .gap(tokens.space.s12)
          .bg(tokens.colors.well)
          .rounded(tokens.radius.sm)
          .children([
            renderAlertDialog(ctx, {
              id: 'sink-alert-dialog-warning-locked',
              defaultOpen: true,
              containFocus: false,
              dismissOnEscape: false,
              tone: 'warning',
              title: 'Fail over primary cluster?',
              description:
                'Routing shifts active write traffic to the standby region. Escape and outside clicks are disabled.',
              cancelLabel: 'Keep primary',
              confirmLabel: 'Fail over now',
            }),
            renderAlertDialog(ctx, {
              id: 'sink-alert-dialog-pending',
              defaultOpen: true,
              containFocus: false,
              dismissOnEscape: false,
              pending: true,
              tone: 'danger',
              title: 'Revoking cluster signing keys',
              description:
                'Invalidating active session tokens across all nodes. Actions stay locked while pending.',
              cancelLabel: 'Cancel',
              confirmLabel: 'Revoking…',
            }),
          ]);
      },
    },
  ],
};

function buildContextRow(
  ctx: KitRenderContext,
  id: string,
  label: string,
  value: string,
): NativeElement {
  const { tokens } = resolveRenderEnvironment(ctx);
  return h_flex()
    .id(id)
    .w_full()
    .items_center()
    .justify_between()
    .gap(tokens.space.s8)
    .children([
      div()
        .id(`${id}-label`)
        .text_size(tokens.fontSize.sm)
        .text_color(tokens.colors.soft)
        .child(label),
      div()
        .id(`${id}-value`)
        .text_size(tokens.fontSize.sm)
        .font_weight(tokens.fontWeight.medium)
        .text_color(tokens.colors.foreground)
        .child(value),
    ]);
}

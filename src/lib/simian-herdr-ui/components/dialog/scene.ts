/**
 * Kitchen-sink catalogue scenes for `dialog`, demonstrating an open focused
 * mission configuration modal over underlying context, a closed invoking
 * trigger flow that restores focus on close, and a non-dismissible locked task
 * dialog.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderButton } from '../button/button.ts';
import { renderField } from '../field/field.ts';
import { renderInput } from '../input/input.ts';
import { renderPanel } from '../panel/panel.ts';
import { renderProgress } from '../progress/progress.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSwitch } from '../switch/switch.ts';
import { createDialogController, renderDialog } from './dialog.ts';

export const DIALOG_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'dialog',
  title: 'Dialog',
  category: 'layers-and-collections',
  summary: 'Open a focused task over the current view and return to the invoking context on close.',
  parts: [
    'root',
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
      id: 'dialog-mission-config',
      title: 'Mission configuration over context',
      description: 'Open modal task layered above an active workspace with fields and actions.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const controller = createDialogController();
        return div()
          .id('scene-dialog-mission-config')
          .relative()
          .w_full()
          .rounded(tokens.radius.sm)
          .overflow_hidden()
          .children([
            v_flex()
              .id('sink-dialog-underlay')
              .absolute()
              .inset_0()
              .h_full()
              .w_full()
              .p(tokens.space.s16)
              .gap(tokens.space.s12)
              .bg(tokens.colors.well)
              .children([
                renderPanel(ctx, {
                  id: 'sink-dialog-underlay-panel',
                  title: 'Active workspace',
                  bodyZone: [
                    buildContextRow(ctx, 'sink-dialog-ctx-0', 'Dispatch queue', '4 ready'),
                    buildContextRow(ctx, 'sink-dialog-ctx-1', 'Retry policy', 'Exponential (3x)'),
                    buildContextRow(ctx, 'sink-dialog-ctx-2', 'Target region', 'us-west-2'),
                    buildContextRow(ctx, 'sink-dialog-ctx-3', 'Telemetry stream', 'Connected'),
                  ],
                  footerZone: div()
                    .id('sink-dialog-underlay-note')
                    .text_size(tokens.fontSize.xs)
                    .text_color(tokens.colors.soft)
                    .child('Underlying view dimmed behind the modal veil'),
                }),
              ]),
            v_flex()
              .id('sink-dialog-overlay-layer')
              .w_full()
              .min_h(tokens.density.regular.rowH * 8)
              .children([
                renderDialog(ctx, {
                  id: 'sink-dialog-config',
                  defaultOpen: true,
                  containFocus: false,
                  controller,
                  title: 'Mission configuration',
                  description:
                    'Adjust dispatch limits and automatic retries before starting the next run.',
                  bodyZone: [
                    renderField(ctx, {
                      id: 'sink-dialog-field-name',
                      label: 'Profile name',
                      help: 'Shown in dispatch logs and status summaries.',
                      controlZone: renderInput(ctx, {
                        id: 'sink-dialog-input-name',
                        defaultValue: 'nightly-verification',
                        ariaLabel: 'Profile name',
                      }),
                    }),
                    renderSwitch(ctx, {
                      id: 'sink-dialog-switch-retry',
                      label: 'Retry transient relay errors',
                      defaultChecked: true,
                    }),
                  ],
                  footerZone: [
                    renderButton(ctx, {
                      id: 'sink-dialog-btn-cancel',
                      label: 'Cancel',
                      variant: 'outline',
                      onPress: () => {
                        controller.call((api) => api.close('close-press', 'pointer'));
                      },
                    }),
                    renderButton(ctx, {
                      id: 'sink-dialog-btn-save',
                      label: 'Save',
                      variant: 'solid',
                      tone: 'accent',
                      onPress: () => {
                        controller.call((api) => api.close('close-press', 'pointer'));
                      },
                    }),
                  ],
                }),
              ]),
          ]);
      },
    },
    {
      id: 'dialog-trigger-flow',
      title: 'Invoking trigger and focus return',
      description:
        'Open from the trigger, complete or cancel the task, and return focus to the trigger.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const controller = createDialogController();
        return v_flex()
          .id('scene-dialog-trigger-flow')
          .w_full()
          .p(tokens.space.s16)
          .gap(tokens.space.s10)
          .bg(tokens.colors.well)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            div()
              .id('sink-dialog-trigger-note')
              .text_size(tokens.fontSize.xs)
              .text_color(tokens.colors.soft)
              .child(
                'Activate the button to open the task dialog. Press Escape or Close to restore focus.',
              ),
            renderDialog(ctx, {
              id: 'sink-dialog-trigger-example',
              defaultOpen: false,
              controller,
              triggerLabel: 'Edit mission defaults',
              title: 'Edit mission defaults',
              description: 'Update default scheduling rules for newly created runs.',
              bodyZone: renderSwitch(ctx, {
                id: 'sink-dialog-trigger-switch',
                label: 'Pause queue on first failure',
                defaultChecked: false,
              }),
              footerZone: [
                renderButton(ctx, {
                  id: 'sink-dialog-trigger-cancel',
                  label: 'Cancel',
                  variant: 'outline',
                  onPress: () => {
                    controller.call((api) => api.close('close-press', 'pointer'));
                  },
                }),
                renderButton(ctx, {
                  id: 'sink-dialog-trigger-apply',
                  label: 'Apply',
                  variant: 'solid',
                  tone: 'accent',
                  onPress: () => {
                    controller.call((api) => api.close('close-press', 'pointer'));
                  },
                }),
              ],
            }),
          ]);
      },
    },
    {
      id: 'dialog-locked-busy',
      title: 'Non-dismissible busy task',
      description: 'Escape and backdrop clicks stay locked until the active operation completes.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-dialog-locked-busy')
          .w_full()
          .bg(tokens.colors.well)
          .rounded(tokens.radius.sm)
          .children([
            renderDialog(ctx, {
              id: 'sink-dialog-locked',
              defaultOpen: true,
              containFocus: false,
              dismissOnEscape: false,
              dismissOnOutsidePress: false,
              showCloseButton: false,
              tone: 'warning',
              title: 'Applying index migration',
              description:
                'Active shards are finalizing writes. Dismissal via Escape or veil click is disabled.',
              bodyZone: renderProgress(ctx, {
                id: 'sink-dialog-locked-progress',
                label: 'Shard checkpoints',
                value: 68,
                max: 100,
                showValue: true,
              }),
              footerZone: [
                div()
                  .id('sink-dialog-locked-status')
                  .text_size(tokens.fontSize.xs)
                  .text_color(tokens.colors.soft)
                  .child('Locked until migration completes'),
                renderButton(ctx, {
                  id: 'sink-dialog-locked-action',
                  label: 'Working…',
                  variant: 'outline',
                  disabled: true,
                  focusableWhenDisabled: true,
                }),
              ],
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

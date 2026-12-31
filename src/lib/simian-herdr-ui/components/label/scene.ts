/**
 * Kitchen-sink catalogue scenes for `label`, demonstrating two-line wrapping
 * above a narrow editor box keeping the required mark paired with the caption,
 * optional, required, disabled, and pending states, and compact vs regular density.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderLabel } from './label.ts';

export const LABEL_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'label',
  title: 'Label',
  category: 'basics',
  summary:
    'Control caption in soft ink with optional required indicator, wrapping alignment above narrow fields, inherited disabled ink, and pending state.',
  parts: ['root', 'caption', 'required', 'spinner'],
  scenes: [
    {
      id: 'label-narrow-wrap',
      title: 'Two-Line Wrapping Above Narrow Editor',
      description:
        'Wraps a two-line label above a narrow editor box while keeping the required mark paired with the caption.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const narrowEditorW =
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s20;
        return h_flex()
          .id('scene-label-narrow-wrap')
          .gap(tokens.space.s16)
          .items_start()
          .children([
            v_flex()
              .id('sink-label-narrow-required-field')
              .w(narrowEditorW)
              .children([
                renderLabel(ctx, {
                  id: 'sink-label-narrow-required',
                  text: 'Primary telemetry endpoint path for sync',
                  forId: 'sink-label-narrow-required-box',
                  required: true,
                }),
                renderEditorBox(
                  tokens,
                  'sink-label-narrow-required-box',
                  'wss://relay.local/stream',
                  false,
                ),
              ]),
            v_flex()
              .id('sink-label-narrow-optional-field')
              .w(narrowEditorW)
              .children([
                renderLabel(ctx, {
                  id: 'sink-label-narrow-optional',
                  text: 'Fallback archive target name',
                  forId: 'sink-label-narrow-optional-box',
                }),
                renderEditorBox(tokens, 'sink-label-narrow-optional-box', 'nightly-cache', false),
              ]),
          ]);
      },
    },
    {
      id: 'label-states',
      title: 'Optional, Required, Disabled, and Pending',
      description:
        'Compares optional, required, custom required mark, disabled ink inheritance, and pending indicator treatments.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-label-states')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            v_flex()
              .id('sink-label-state-optional-row')
              .w_full()
              .children([
                renderLabel(ctx, {
                  id: 'sink-label-optional',
                  text: 'Workspace alias',
                  forId: 'sink-label-optional-box',
                }),
                renderEditorBox(tokens, 'sink-label-optional-box', 'primary-dev', false),
              ]),
            v_flex()
              .id('sink-label-state-required-row')
              .w_full()
              .children([
                renderLabel(ctx, {
                  id: 'sink-label-required',
                  text: 'Deployment branch',
                  forId: 'sink-label-required-box',
                  required: true,
                }),
                renderEditorBox(tokens, 'sink-label-required-box', 'release/v2', false),
              ]),
            v_flex()
              .id('sink-label-state-disabled-row')
              .w_full()
              .children([
                renderLabel(ctx, {
                  id: 'sink-label-disabled',
                  text: 'Locked build target',
                  forId: 'sink-label-disabled-box',
                  required: true,
                  disabled: true,
                }),
                renderEditorBox(tokens, 'sink-label-disabled-box', 'linux-x86_64', true),
              ]),
            v_flex()
              .id('sink-label-state-pending-row')
              .w_full()
              .children([
                renderLabel(ctx, {
                  id: 'sink-label-pending',
                  text: 'Signing certificate',
                  forId: 'sink-label-pending-box',
                  required: true,
                  pending: true,
                  tooltip: 'Fetching signing metadata from keychain',
                }),
                renderEditorBox(tokens, 'sink-label-pending-box', 'Validating...', false),
              ]),
          ]);
      },
    },
    {
      id: 'label-density',
      title: 'Compact vs Regular Density',
      description:
        'Compares compact and regular density metrics while preserving the 4px gap to the required indicator.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-label-density')
          .w_full()
          .gap(tokens.space.s16)
          .items_start()
          .children([
            v_flex()
              .id('sink-label-density-compact-col')
              .flex_1()
              .children([
                renderLabel(ctx, {
                  id: 'sink-label-compact',
                  text: 'Compact field caption',
                  forId: 'sink-label-compact-box',
                  required: true,
                  density: 'compact',
                }),
                renderEditorBox(tokens, 'sink-label-compact-box', 'compact-value', false),
              ]),
            v_flex()
              .id('sink-label-density-regular-col')
              .flex_1()
              .children([
                renderLabel(ctx, {
                  id: 'sink-label-regular',
                  text: 'Regular field caption',
                  forId: 'sink-label-regular-box',
                  required: true,
                  density: 'regular',
                }),
                renderEditorBox(tokens, 'sink-label-regular-box', 'regular-value', false),
              ]),
          ]);
      },
    },
  ],
};

function renderEditorBox(
  tokens: KitTokens,
  id: string,
  value: string,
  disabled: boolean,
): NativeElement {
  return div()
    .id(id)
    .w_full()
    .min_h(tokens.density.compact.hitH)
    .px(tokens.space.s8)
    .py(tokens.space.s4)
    .bg(tokens.colors.well)
    .border(tokens.stroke.hairline)
    .border_color(disabled ? tokens.colors.rule : tokens.colors.edge)
    .rounded(tokens.radius.sm)
    .text_size(tokens.fontSize.sm)
    .text_color(disabled ? tokens.colors.disabled : tokens.colors.foreground)
    .child(value);
}

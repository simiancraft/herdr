/**
 * Kitchen-sink catalogue scenes for `field`, demonstrating valid fields with
 * composed labels and help captions, required invalid fields with validation
 * errors alongside optional fields with header metadata, and disabled states
 * across compact and regular densities using kit controls.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSlider } from '../slider/slider.ts';
import { renderSwitch } from '../switch/switch.ts';
import { renderField, resolveFieldAriaProps } from './field.ts';

export const FIELD_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'field',
  title: 'Field',
  category: 'text-entry',
  summary: 'Group a control with its label, help, and validation message.',
  parts: ['root', 'header', 'meta', 'control', 'help', 'error'],
  scenes: [
    {
      id: 'field-valid-help',
      title: 'Valid fields with help',
      description: 'Composed label, wired consumer control, and wrapping help caption.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const endpointAria = resolveFieldAriaProps('sink-field-endpoint', {
          label: 'Telemetry relay URL',
          help: 'Used for live workspace heartbeats and diagnostic streaming.',
        });
        const rateAria = resolveFieldAriaProps('sink-field-sample-rate', {
          label: 'Sample interval',
          help: 'Controls how often background telemetry frames are recorded.',
        });
        return v_flex()
          .id('scene-field-valid-help')
          .w_full()
          .gap(tokens.space.s16)
          .children([
            renderField(ctx, {
              id: 'sink-field-endpoint',
              label: 'Telemetry relay URL',
              help: 'Used for live workspace heartbeats and diagnostic streaming.',
              controlZone: renderControlBox(
                tokens,
                endpointAria.id,
                'wss://relay.local/v2/stream',
                false,
                endpointAria.invalid,
              ),
            }),
            renderField(ctx, {
              id: 'sink-field-sample-rate',
              label: 'Sample interval',
              help: 'Controls how often background telemetry frames are recorded.',
              controlZone: renderSlider(ctx, {
                id: rateAria.id,
                defaultValue: 60,
                min: 10,
                max: 120,
                step: 10,
                ariaLabel: 'Sample interval',
                formatValue: (v) => `${v} ms`,
              }),
            }),
          ]);
      },
    },
    {
      id: 'field-validation-meta',
      title: 'Validation and metadata',
      description: 'Compare a required field with an error message against an optional field.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const tokenAria = resolveFieldAriaProps('sink-field-token', {
          label: 'Signing key alias',
          required: true,
          help: 'Must match an active entry in the workspace keystore.',
          error: 'Key alias cannot be empty before publishing a release.',
        });
        const notesAria = resolveFieldAriaProps('sink-field-notes', {
          label: 'Release summary',
          help: 'Shown beside the artifact checksum in build logs.',
        });
        return h_flex()
          .id('scene-field-validation-meta')
          .w_full()
          .gap(tokens.space.s16)
          .items_start()
          .children([
            v_flex()
              .id('sink-field-validation-col')
              .flex_1()
              .children([
                renderField(ctx, {
                  id: 'sink-field-token',
                  label: 'Signing key alias',
                  required: true,
                  help: 'Must match an active entry in the workspace keystore.',
                  error: 'Key alias cannot be empty before publishing a release.',
                  controlZone: renderControlBox(tokens, tokenAria.id, '', false, tokenAria.invalid),
                }),
              ]),
            v_flex()
              .id('sink-field-optional-col')
              .flex_1()
              .children([
                renderField(ctx, {
                  id: 'sink-field-notes',
                  label: 'Release summary',
                  optionalText: 'Optional',
                  metaZone: div()
                    .id('sink-field-notes-count')
                    .text_size(tokens.fontSize.xs)
                    .text_color(tokens.colors.muted)
                    .child('18 / 64'),
                  help: 'Shown beside the artifact checksum in build logs.',
                  controlZone: renderControlBox(
                    tokens,
                    notesAria.id,
                    'Nightly sync patch',
                    false,
                    notesAria.invalid,
                  ),
                }),
              ]),
          ]);
      },
    },
    {
      id: 'field-disabled-density',
      title: 'Disabled and density',
      description: 'Compare disabled fields and compact vs regular density with kit controls.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const disabledAria = resolveFieldAriaProps('sink-field-locked', {
          label: 'Locked target platform',
          required: true,
          disabled: true,
          help: 'Inherited from the active workspace manifest.',
        });
        const compactAria = resolveFieldAriaProps('sink-field-compact', {
          label: 'Background indexing',
          help: 'Compact density tightens spacing between header, control, and help.',
        });
        const regularAria = resolveFieldAriaProps('sink-field-regular', {
          label: 'Background indexing',
          help: 'Regular density preserves standard 4px vertical rhythm.',
        });
        return v_flex()
          .id('scene-field-disabled-density')
          .w_full()
          .gap(tokens.space.s16)
          .children([
            renderField(ctx, {
              id: 'sink-field-locked',
              label: 'Locked target platform',
              required: true,
              disabled: true,
              help: 'Inherited from the active workspace manifest.',
              controlZone: renderControlBox(
                tokens,
                disabledAria.id,
                'linux-x86_64',
                disabledAria.disabled,
                disabledAria.invalid,
              ),
            }),
            h_flex()
              .id('sink-field-density-row')
              .w_full()
              .gap(tokens.space.s16)
              .items_start()
              .children([
                v_flex()
                  .id('sink-field-density-compact-col')
                  .flex_1()
                  .children([
                    renderField(ctx, {
                      id: 'sink-field-compact',
                      label: 'Background indexing',
                      density: 'compact',
                      help: 'Compact density tightens spacing between header, control, and help.',
                      controlZone: renderSwitch(ctx, {
                        id: compactAria.id,
                        defaultChecked: true,
                        label: 'Enabled',
                        density: 'compact',
                      }),
                    }),
                  ]),
                v_flex()
                  .id('sink-field-density-regular-col')
                  .flex_1()
                  .children([
                    renderField(ctx, {
                      id: 'sink-field-regular',
                      label: 'Background indexing',
                      density: 'regular',
                      help: 'Regular density preserves standard 4px vertical rhythm.',
                      controlZone: renderSwitch(ctx, {
                        id: regularAria.id,
                        defaultChecked: true,
                        label: 'Enabled',
                        density: 'regular',
                      }),
                    }),
                  ]),
              ]),
          ]);
      },
    },
  ],
};

function renderControlBox(
  tokens: KitTokens,
  id: string,
  value: string,
  disabled: boolean,
  invalid: boolean,
): NativeElement {
  return div()
    .id(id)
    .w_full()
    .min_h(tokens.density.compact.hitH)
    .px(tokens.space.s8)
    .py(tokens.space.s4)
    .bg(tokens.colors.well)
    .border(tokens.stroke.hairline)
    .border_color(
      invalid ? tokens.colors.danger : disabled ? tokens.colors.rule : tokens.colors.edge,
    )
    .rounded(tokens.radius.sm)
    .text_size(tokens.fontSize.sm)
    .text_color(disabled ? tokens.colors.disabled : tokens.colors.foreground)
    .child(value.length > 0 ? value : 'Enter value...');
}

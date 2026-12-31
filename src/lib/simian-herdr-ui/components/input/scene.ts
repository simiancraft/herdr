/**
 * Kitchen-sink catalogue scenes for `input`, covering editable values with
 * visible caret, selection range, and placeholder, validation feedback and
 * read-only or disabled states, and leading/trailing adornments, clearable
 * fields, and compact vs regular density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderInput } from './input.ts';

export const INPUT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'input',
  title: 'Input',
  category: 'text-entry',
  summary: 'Edit one line of text with a visible caret, selection, and validation feedback.',
  parts: ['root', 'field', 'leading', 'editor', 'clear', 'trailing', 'message'],
  scenes: [
    {
      id: 'input-caret-selection-placeholder',
      title: 'Caret, selection, and placeholder',
      description:
        'Single-line text fields showing a focused caret, an active selection range, and placeholder text.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-input-editing')
          .gap(tokens.space.s8)
          .children([
            renderInput(ctx, {
              id: 'sink-input-caret',
              ariaLabel: 'Relay name',
              defaultValue: 'Orbital relay',
              focused: true,
            }),
            renderInput(ctx, {
              id: 'sink-input-selection',
              ariaLabel: 'Filter keyword',
              defaultValue: 'Signal strength',
              defaultSelection: [0, 6],
            }),
            renderInput(ctx, {
              id: 'sink-input-placeholder',
              ariaLabel: 'Callsign',
              placeholder: 'Enter callsign...',
            }),
          ]);
      },
    },
    {
      id: 'input-validation-states',
      title: 'Validation and states',
      description: 'Compare invalid alert feedback, required, read-only, and disabled inputs.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-input-validation')
          .gap(tokens.space.s8)
          .children([
            renderInput(ctx, {
              id: 'sink-input-invalid',
              ariaLabel: 'Port address',
              defaultValue: '99999',
              invalid: true,
              required: true,
              validationMessage: 'Port must be between 1 and 65535.',
            }),
            renderInput(ctx, {
              id: 'sink-input-required',
              ariaLabel: 'Endpoint label',
              placeholder: 'Required label',
              required: true,
              validationMessage: 'Used in routing tables.',
            }),
            renderInput(ctx, {
              id: 'sink-input-readonly',
              ariaLabel: 'Cluster fingerprint',
              defaultValue: 'sha256:4f8c9a2e',
              readOnly: true,
            }),
            renderInput(ctx, {
              id: 'sink-input-disabled',
              ariaLabel: 'Archived token',
              defaultValue: 'Inactive channel',
              disabled: true,
            }),
          ]);
      },
    },
    {
      id: 'input-adornments-density',
      title: 'Adornments, clear button, and density',
      description:
        'Leading and trailing adornments, clearable text, pending spinner, and compact vs regular density.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-input-adornments')
          .gap(tokens.space.s8)
          .children([
            renderInput(ctx, {
              id: 'sink-input-clearable',
              ariaLabel: 'Search hosts',
              leadingText: '/',
              defaultValue: 'telemetry-04',
              clearable: true,
              trailingText: 'host',
            }),
            renderInput(ctx, {
              id: 'sink-input-pending',
              ariaLabel: 'Latency threshold',
              defaultValue: '120',
              trailingText: 'ms',
              pending: true,
            }),
            renderInput(ctx, {
              id: 'sink-input-compact',
              ariaLabel: 'Compact density',
              leadingText: '#',
              defaultValue: 'Compact field',
              clearable: true,
              density: 'compact',
            }),
            renderInput(ctx, {
              id: 'sink-input-regular',
              ariaLabel: 'Regular density',
              leadingText: '#',
              defaultValue: 'Regular field',
              clearable: true,
              density: 'regular',
            }),
          ]);
      },
    },
  ],
};

/**
 * Kitchen-sink catalogue scenes for `number-input`, covering bounded numeric
 * fields with units and increment controls, controls-hidden keyboard-only
 * fields with invalid draft feedback, and disabled, read-only, and density
 * comparisons.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderNumberInput } from './number-input.ts';

export const NUMBER_INPUT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'number-input',
  title: 'Number Input',
  category: 'text-entry',
  summary: 'Edit a numeric value with units, bounds, and optional increment controls.',
  parts: ['root', 'field', 'spinbutton', 'unit', 'controls', 'decrement', 'increment', 'message'],
  scenes: [
    {
      id: 'number-input-bounded',
      title: 'Bounded with units',
      description:
        'Numeric fields with units and step buttons, including disabled boundaries at minimum and maximum values.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-number-input-bounded')
          .gap(tokens.space.s8)
          .children([
            renderNumberInput(ctx, {
              id: 'sink-number-timeout',
              ariaLabel: 'Request timeout',
              defaultValue: 250,
              min: 0,
              max: 5000,
              step: 50,
              unit: 'ms',
              message: 'Bounds: 0 to 5000 ms',
            }),
            renderNumberInput(ctx, {
              id: 'sink-number-min-bound',
              ariaLabel: 'Minimum percentage',
              defaultValue: 0,
              min: 0,
              max: 100,
              step: 5,
              unit: '%',
            }),
            renderNumberInput(ctx, {
              id: 'sink-number-max-bound',
              ariaLabel: 'Worker cap',
              defaultValue: 16,
              min: 1,
              max: 16,
              step: 1,
              unit: 'workers',
            }),
          ]);
      },
    },
    {
      id: 'number-input-keyboard-invalid',
      title: 'Keyboard-only and validation',
      description:
        'Controls hidden for keyboard stepping alongside invalid draft and nullable empty feedback.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-number-input-keyboard-invalid')
          .gap(tokens.space.s8)
          .children([
            renderNumberInput(ctx, {
              id: 'sink-number-keyboard-only',
              ariaLabel: 'Memory quota',
              defaultValue: 64,
              min: 8,
              max: 512,
              step: 8,
              unit: 'GB',
              showControls: false,
              message: 'Step with ArrowUp, ArrowDown, PageUp, PageDown, Home, and End.',
            }),
            renderNumberInput(ctx, {
              id: 'sink-number-invalid',
              ariaLabel: 'Grid gutter',
              defaultValue: 12,
              min: 0,
              max: 64,
              unit: 'px',
              showControls: false,
              invalid: true,
              message: 'Enter a valid number between 0 and 64.',
            }),
            renderNumberInput(ctx, {
              id: 'sink-number-empty',
              ariaLabel: 'Optional delay',
              defaultValue: null,
              allowEmpty: true,
              placeholder: 'Auto',
              unit: 'ms',
              showControls: false,
            }),
          ]);
      },
    },
    {
      id: 'number-input-states-density',
      title: 'States and density',
      description: 'Compare focused, disabled, read-only, compact, and regular layouts.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-number-input-states-density')
          .gap(tokens.space.s8)
          .children([
            renderNumberInput(ctx, {
              id: 'sink-number-focused',
              ariaLabel: 'Focused threshold',
              defaultValue: 40,
              min: 0,
              max: 100,
              unit: '%',
              focused: true,
            }),
            renderNumberInput(ctx, {
              id: 'sink-number-disabled',
              ariaLabel: 'Disabled interval',
              value: 120,
              min: 0,
              max: 500,
              unit: 'ms',
              disabled: true,
            }),
            renderNumberInput(ctx, {
              id: 'sink-number-readonly',
              ariaLabel: 'Read-only workers',
              value: 8,
              min: 1,
              max: 32,
              unit: 'workers',
              readOnly: true,
            }),
            renderNumberInput(ctx, {
              id: 'sink-number-compact',
              ariaLabel: 'Compact spacing',
              defaultValue: 32,
              min: 0,
              max: 128,
              unit: 'px',
              density: 'compact',
            }),
            renderNumberInput(ctx, {
              id: 'sink-number-regular',
              ariaLabel: 'Regular spacing',
              defaultValue: 32,
              min: 0,
              max: 128,
              unit: 'px',
              density: 'regular',
            }),
          ]);
      },
    },
  ],
};

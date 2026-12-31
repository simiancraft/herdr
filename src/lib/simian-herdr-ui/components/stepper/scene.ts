/**
 * Kitchen-sink catalogue scenes for `stepper`, showcasing completed, current,
 * upcoming, and locked stages, interactive roving-focus navigation, pending
 * current stage indicator, compact vs regular density, and horizontal vs
 * vertical orientation.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderStepper } from './stepper.ts';

export const STEPPER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'stepper',
  title: 'Stepper',
  category: 'basics',
  summary: 'Show progress through a series of steps.',
  parts: ['root', 'step', 'trigger', 'mark', 'label', 'description', 'connector', 'spinner'],
  scenes: [
    {
      id: 'stepper-stages-and-interactive',
      title: 'Step selection',
      description: 'Select an unlocked step in the second row. A check marks each completed step.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-stepper-stages')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderStepper(ctx, {
              id: 'sink-stepper-passive',
              ariaLabel: 'Release pipeline stages',
              value: 'verify',
              steps: [
                { id: 'draft', label: 'Draft' },
                { id: 'verify', label: 'Verify', pending: true },
                { id: 'publish', label: 'Ship' },
                { id: 'archive', label: 'Archive', locked: true },
              ],
            }),
            renderStepper(ctx, {
              id: 'sink-stepper-interactive',
              ariaLabel: 'Interactive setup stages',
              interactive: true,
              defaultValue: 'configure',
              steps: [
                { id: 'connect', label: 'Link' },
                { id: 'configure', label: 'Setup', focused: true },
                { id: 'validate', label: 'Test' },
                { id: 'deploy', label: 'Deploy', locked: true, tooltip: 'Requires validation' },
              ],
            }),
          ]);
      },
    },
    {
      id: 'stepper-vertical-and-compact',
      title: 'Layout and density',
      description: 'Compare a compact row with a vertical list that includes step details.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-stepper-orientations')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderStepper(ctx, {
              id: 'sink-stepper-compact',
              ariaLabel: 'Compact stage strip',
              density: 'compact',
              value: 'build',
              steps: [
                { id: 'plan', label: 'Plan' },
                { id: 'build', label: 'Build' },
                { id: 'ship', label: 'Ship' },
                { id: 'lock', label: 'Freeze', locked: true },
              ],
            }),
            renderStepper(ctx, {
              id: 'sink-stepper-vertical',
              ariaLabel: 'Vertical checklist stages',
              orientation: 'vertical',
              interactive: true,
              defaultValue: 'audit',
              steps: [
                {
                  id: 'prepare',
                  label: 'Prepare workspace',
                  description: 'Branch and dependencies ready',
                },
                {
                  id: 'audit',
                  label: 'Run checks',
                  description: 'Lint, typecheck, and unit tests',
                  pending: true,
                },
                {
                  id: 'merge',
                  label: 'Merge to main',
                  description: 'Awaiting final sign-off',
                  locked: true,
                },
              ],
            }),
          ]);
      },
    },
  ],
};

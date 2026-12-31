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
  summary:
    'Discrete stage progress across complete, current, upcoming, and locked steps with 1px rule connectors and optional roving-focus interaction.',
  parts: ['root', 'step', 'trigger', 'mark', 'label', 'description', 'connector', 'spinner'],
  scenes: [
    {
      id: 'stepper-stages-and-interactive',
      title: 'Completed, Current, Upcoming, and Locked Stages',
      description:
        'Passive stage summary beside an interactive roving-focus stepper where unlocked stages can be selected while locked stages stay skipped.',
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
                { id: 'review', label: 'Review' },
                { id: 'verify', label: 'Verify', pending: true },
                { id: 'publish', label: 'Publish' },
                { id: 'archive', label: 'Archive', locked: true },
              ],
            }),
            renderStepper(ctx, {
              id: 'sink-stepper-interactive',
              ariaLabel: 'Interactive setup stages',
              interactive: true,
              defaultValue: 'configure',
              steps: [
                { id: 'connect', label: 'Connect' },
                { id: 'configure', label: 'Configure', focused: true },
                { id: 'validate', label: 'Validate' },
                { id: 'deploy', label: 'Deploy', locked: true, tooltip: 'Requires validation' },
              ],
            }),
          ]);
      },
    },
    {
      id: 'stepper-vertical-and-compact',
      title: 'Vertical Orientation & Compact Density',
      description:
        'Vertical stage progression with descriptions alongside a compact 16px-mark horizontal strip.',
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
                  description: 'Clean branch and linked dependencies',
                },
                {
                  id: 'audit',
                  label: 'Run verification gate',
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

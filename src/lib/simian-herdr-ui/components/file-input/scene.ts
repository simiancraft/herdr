/**
 * Kitchen-sink catalogue scenes for `file-input`, showing empty choose,
 * single-file replacement with start-ellipsis path truncation, multi-file
 * removal, extension validation and host-unavailable failure states, and
 * compact vs regular density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderFileInput } from './file-input.ts';

export const FILE_INPUT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'file-input',
  title: 'File Input',
  category: 'text-entry',
  summary:
    'Choose a file and show the selection, replacement, and failure states where the host permits.',
  parts: [
    'root',
    'dropzone',
    'trigger',
    'summary',
    'list',
    'item',
    'path',
    'remove',
    'spinner',
    'error',
  ],
  scenes: [
    {
      id: 'file-input-selection-and-replacement',
      title: 'Selection and replacement',
      description:
        'Compare empty choose, single-file replacement with start-ellipsis path, and multi-file removal.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-file-input-selection-and-replacement')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            renderFileInput(ctx, {
              id: 'sink-file-empty',
              ariaLabel: 'Configuration file',
              acceptExtensions: ['.json', '.toml'],
              pickFiles: () => Promise.resolve(['/workspace/configs/blueprint.toml']),
            }),
            renderFileInput(ctx, {
              id: 'sink-file-replace',
              ariaLabel: 'Active blueprint',
              defaultFiles: ['/workspace/services/telemetry/configs/blueprint.toml'],
              acceptExtensions: ['.json', '.toml'],
              pickFiles: () =>
                Promise.resolve(['/workspace/services/telemetry/configs/override.json']),
            }),
            renderFileInput(ctx, {
              id: 'sink-file-multiple',
              ariaLabel: 'Schema attachments',
              multiple: true,
              defaultFiles: [
                '/workspace/schemas/v2/manifest.json',
                '/workspace/configs/runtime/pipeline.toml',
                '/workspace/configs/runtime/alerts.json',
              ],
              pickFiles: () => Promise.resolve(['/workspace/configs/runtime/extra.toml']),
            }),
          ]);
      },
    },
    {
      id: 'file-input-failure-states',
      title: 'Failure and fallback states',
      description: 'Show a rejected file extension, a picker error, and a host-unavailable notice.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-file-input-failure-states')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            renderFileInput(ctx, {
              id: 'sink-file-invalid-ext',
              ariaLabel: 'Validated config picker',
              acceptExtensions: ['.json', '.toml'],
              defaultError: 'Unsupported file type "installer.exe"; expected .json, .toml.',
              pickFiles: () => Promise.resolve(['/workspace/bin/installer.exe']),
            }),
            renderFileInput(ctx, {
              id: 'sink-file-picker-error',
              ariaLabel: 'Failing picker',
              defaultFiles: ['/workspace/configs/blueprint.toml'],
              defaultError: 'System dialog permission denied.',
              pickFiles: () => Promise.reject(new Error('System dialog permission denied.')),
            }),
            renderFileInput(ctx, {
              id: 'sink-file-host-unavailable',
              ariaLabel: 'Fallback dropzone',
              hostAvailable: false,
            }),
          ]);
      },
    },
    {
      id: 'file-input-density-comparison',
      title: 'Compact vs regular density',
      description: 'Compare compact and regular spacing with selected files.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-file-input-density-comparison')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            renderFileInput(ctx, {
              id: 'sink-file-compact',
              ariaLabel: 'Compact file input',
              density: 'compact',
              defaultFiles: ['/workspace/configs/compact-profile.toml'],
              pickFiles: () => Promise.resolve(['/workspace/configs/next-profile.toml']),
            }),
            renderFileInput(ctx, {
              id: 'sink-file-regular',
              ariaLabel: 'Regular file input',
              density: 'regular',
              defaultFiles: ['/workspace/configs/regular-profile.toml'],
              pickFiles: () => Promise.resolve(['/workspace/configs/next-profile.toml']),
            }),
          ]);
      },
    },
  ],
};

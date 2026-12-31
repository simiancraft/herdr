/**
 * Kitchen-sink catalogue scenes for `textarea`, verifying multiline soft-wrapping
 * prose with selection and focused caret, bounded 4-row vertical overflow with
 * character counter, and validation error, readOnly, disabled, and density states.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTextarea } from './textarea.ts';

const WRAPPING_PROSE =
  'Dispatch brief: review the telemetry snapshot before cutting the release branch, then note any remaining latency spikes in the handoff log.';

const OVERFLOW_LINES = [
  '01  08:14 UTC  Snapshot initialized on desk.',
  '02  08:15 UTC  Verified layout metrics at compact and regular density.',
  '03  08:16 UTC  Checked multiline wrapping across narrow inspector widths.',
  '04  08:17 UTC  Confirmed Ctrl+Enter submission leaves plain Enter for newlines.',
  '05  08:18 UTC  Audited focus ring clearance outside danger border rule.',
  '06  08:19 UTC  Verified character counter updates on keyboard input.',
  '07  08:20 UTC  Checked read-only and disabled mutation guards.',
  '08  08:21 UTC  Bounded viewport retains vertical scroll on overflow.',
  '09  08:22 UTC  Ready for final review and sign-off.',
].join('\n');

export const TEXTAREA_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'textarea',
  title: 'Textarea',
  category: 'text-entry',
  summary: 'Edit multiline text with wrapping, selection, and vertical overflow.',
  parts: ['root', 'field', 'editor', 'footer', 'message'],
  scenes: [
    {
      id: 'textarea-wrapping-and-selection',
      title: 'Wrapping, selection, and caret',
      description:
        'Multiline soft-wrapping prose with an active selection range alongside a focused caret.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-textarea-wrapping')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderTextarea(ctx, {
              id: 'sink-textarea-selection',
              ariaLabel: 'Release brief with selection',
              rows: 3,
              softWrap: true,
              defaultValue: WRAPPING_PROSE,
              defaultSelection: [16, 46],
              focused: true,
              hint: 'Soft wrap enabled',
            }),
            renderTextarea(ctx, {
              id: 'sink-textarea-caret',
              ariaLabel: 'Focused multiline note',
              rows: 3,
              defaultValue: 'First line of notes\nSecond line ready for input',
              defaultSelection: [19, 19],
              focused: true,
              hint: 'Enter adds a line; Ctrl+Enter submits',
            }),
          ]);
      },
    },
    {
      id: 'textarea-vertical-overflow',
      title: 'Vertical overflow and counter',
      description:
        'Nine lines inside a 4-row bounded viewport with vertical scroll and live count.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-textarea-overflow')
          .gap(tokens.space.s8)
          .w_full()
          .children([
            renderTextarea(ctx, {
              id: 'sink-textarea-overflow',
              ariaLabel: 'Bounded multiline log',
              rows: 4,
              maxRows: 4,
              maxLength: 600,
              showCount: true,
              defaultValue: OVERFLOW_LINES,
              hint: 'Scrolls vertically past 4 rows',
            }),
          ]);
      },
    },
    {
      id: 'textarea-states-and-density',
      title: 'Validation, availability, and density',
      description:
        'Compare invalid feedback, read-only, disabled, and compact versus regular density.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-textarea-states')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderTextarea(ctx, {
              id: 'sink-textarea-invalid',
              ariaLabel: 'Summary with validation error',
              rows: 3,
              required: true,
              invalid: true,
              focused: true,
              maxLength: 200,
              showCount: true,
              defaultValue: 'Short draft',
              validationMessage: 'Enter at least 24 characters before submitting.',
            }),
            h_flex()
              .id('scene-textarea-readonly-disabled')
              .gap(tokens.space.s10)
              .w_full()
              .children([
                renderTextarea(ctx, {
                  id: 'sink-textarea-readonly',
                  ariaLabel: 'Read-only transcript',
                  rows: 3,
                  readOnly: true,
                  defaultValue: 'Archived note.\nEdits are locked while selection remains allowed.',
                  hint: 'Read-only',
                }),
                renderTextarea(ctx, {
                  id: 'sink-textarea-disabled',
                  ariaLabel: 'Disabled notes field',
                  rows: 3,
                  disabled: true,
                  defaultValue: 'Unavailable while offline.',
                  hint: 'Disabled',
                }),
              ]),
            h_flex()
              .id('scene-textarea-density')
              .gap(tokens.space.s10)
              .w_full()
              .children([
                renderTextarea(ctx, {
                  id: 'sink-textarea-compact',
                  ariaLabel: 'Compact textarea',
                  density: 'compact',
                  rows: 3,
                  defaultValue: 'Compact density\nTighter inset and 16px line height.',
                  hint: 'Compact',
                }),
                renderTextarea(ctx, {
                  id: 'sink-textarea-regular',
                  ariaLabel: 'Regular textarea',
                  density: 'regular',
                  rows: 3,
                  defaultValue: 'Regular density\nStandard inset and 19px line height.',
                  hint: 'Regular',
                }),
              ]),
          ]);
      },
    },
  ],
};

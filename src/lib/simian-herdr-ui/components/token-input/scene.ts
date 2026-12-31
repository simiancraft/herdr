/**
 * Kitchen-sink catalogue scenes for `token-input`, covering populated discrete
 * tokens with individual removal and live trailing draft caret, duplicate/limit
 * validation feedback, empty placeholder, clearable tokens, read-only,
 * disabled, and compact vs regular density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTokenInput } from './token-input.ts';

export const TOKEN_INPUT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'token-input',
  title: 'Token Input',
  category: 'text-entry',
  summary:
    'Discrete multi-value token input composing removable tag chips beside a trailing draft editor with delimiter commit, paste splitting, and per-token removal.',
  parts: ['root', 'field', 'list', 'item', 'editor', 'clear', 'count', 'message'],
  scenes: [
    {
      id: 'token-input-populated-and-live',
      title: 'Populated Discrete Tokens & Live Trailing Draft Caret',
      description:
        'Committed tag chips with individual × remove buttons beside a focused trailing draft editor showing the active caret.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-token-input-live')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderTokenInput(ctx, {
              id: 'sink-token-live',
              ariaLabel: 'Filter tags',
              defaultTokens: ['telemetry', 'network', 'verified'],
              defaultInputValue: 'audit',
              focused: true,
              clearable: true,
              maxTokens: 6,
            }),
          ]);
      },
    },
    {
      id: 'token-input-validation-and-empty',
      title: 'Validation Feedback, Max Limit & Empty Placeholder',
      description:
        'Shows duplicate/limit validation alert beside a count indicator and an empty token input displaying its placeholder.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-token-input-validation')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderTokenInput(ctx, {
              id: 'sink-token-invalid',
              ariaLabel: 'Limited tags',
              defaultTokens: ['alpha', 'beta', 'gamma'],
              defaultInputValue: 'alpha',
              maxTokens: 3,
              validationMessage: 'Duplicate token "alpha" or limit reached',
              clearable: true,
            }),
            renderTokenInput(ctx, {
              id: 'sink-token-empty',
              ariaLabel: 'Empty tags',
              defaultTokens: [],
              placeholder: 'Type a label and press Enter or comma...',
              showCount: true,
            }),
          ]);
      },
    },
    {
      id: 'token-input-states-and-density',
      title: 'Read-Only, Disabled & Compact Density',
      description:
        'Read-only hides chip removal buttons while keeping values intact; disabled preserves tokens in muted ink; compact tightens row spacing.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-token-input-states')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderTokenInput(ctx, {
              id: 'sink-token-readonly',
              ariaLabel: 'Read-only tags',
              tokens: ['locked-a', 'locked-b'],
              readOnly: true,
            }),
            renderTokenInput(ctx, {
              id: 'sink-token-disabled',
              ariaLabel: 'Disabled tags',
              tokens: ['offline', 'cached'],
              disabled: true,
            }),
            renderTokenInput(ctx, {
              id: 'sink-token-compact',
              ariaLabel: 'Compact tags',
              defaultTokens: ['fast', 'dense'],
              density: 'compact',
              clearable: true,
            }),
          ]);
      },
    },
  ],
};

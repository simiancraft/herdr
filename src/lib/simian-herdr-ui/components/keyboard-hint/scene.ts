/**
 * Kitchen-sink catalogue scenes for `keyboard-hint`, showcasing long key names,
 * modifier chords (`Ctrl + Shift + P`), single keys, compact vs regular density,
 * and disabled commands with zero button hover.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderKeyboardHint } from './keyboard-hint.ts';

export const KEYBOARD_HINT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'keyboard-hint',
  title: 'Keyboard Hint',
  category: 'basics',
  summary: 'Show the keys for a command.',
  parts: ['root', 'keys', 'keycap', 'joiner', 'action'],
  scenes: [
    {
      id: 'keyboard-hint-chords-and-long-names',
      title: 'Shortcuts',
      description: 'Compare key combinations, long key names, and an unavailable command.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-keyboard-hint-chords')
          .gap(tokens.space.s8)
          .children([
            renderKeyboardHint(ctx, {
              id: 'sink-kh-command-palette',
              keys: ['Ctrl', 'Shift', 'P'],
              joiner: '+',
              action: 'Open command palette',
            }),
            renderKeyboardHint(ctx, {
              id: 'sink-kh-long-keys',
              keys: ['Backspace'],
              action: 'Delete previous entry',
            }),
            renderKeyboardHint(ctx, {
              id: 'sink-kh-nav-chord',
              keys: ['Alt', 'PageDown'],
              action: 'Jump to next section',
            }),
            renderKeyboardHint(ctx, {
              id: 'sink-kh-disabled',
              keys: ['Ctrl', 'Shift', 'D'],
              joiner: '+',
              action: 'Deploy snapshot (unavailable)',
              disabled: true,
            }),
          ]);
      },
    },
    {
      id: 'keyboard-hint-densities',
      title: 'Density and captions',
      description: 'Use a short caption when the command needs context.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-keyboard-hint-densities')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderKeyboardHint(ctx, {
              id: 'sink-kh-compact',
              keys: ['Escape'],
              action: 'Close overlay',
              density: 'compact',
            }),
            renderKeyboardHint(ctx, {
              id: 'sink-kh-regular',
              keys: ['Enter'],
              action: 'Confirm selection',
              density: 'regular',
            }),
            renderKeyboardHint(ctx, {
              id: 'sink-kh-bare',
              keys: ['Shift', 'Tab'],
            }),
          ]);
      },
    },
  ],
};

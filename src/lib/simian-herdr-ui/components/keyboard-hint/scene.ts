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
  summary:
    'Passive keycap group and optional action caption for single keys, long key names, modifier chords, and disabled commands with zero button hover.',
  parts: ['root', 'keys', 'keycap', 'joiner', 'action'],
  scenes: [
    {
      id: 'keyboard-hint-chords-and-long-names',
      title: 'Modifiers, Long Key Names, and Disabled Command',
      description:
        'Modifier chords (Ctrl + Shift + P), long key labels (Backspace, Escape, PageDown), and a disabled command keeping all labels readable.',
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
      title: 'Compact vs Regular Density & Bare Keycaps',
      description:
        'Compares 20px compact and 24px regular minimum keycap heights alongside bare captionless hints.',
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

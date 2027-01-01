/** Small pieces that the kitchen-sink scenes of several components share. */

import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../adapter/render-part.ts';

export function capitalizeWord(word: string): string {
  return word.length === 0 ? word : `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
}

/** One line of a made-up form behind a dialog: its name on the left, its value on the right. */
export function buildContextRow(
  ctx: KitRenderContext,
  id: string,
  label: string,
  value: string,
): NativeElement {
  const { tokens } = resolveRenderEnvironment(ctx);
  return h_flex()
    .id(id)
    .w_full()
    .items_center()
    .justify_between()
    .gap(tokens.space.s8)
    .children([
      div()
        .id(`${id}-label`)
        .text_size(tokens.fontSize.sm)
        .text_color(tokens.colors.soft)
        .child(label),
      div()
        .id(`${id}-value`)
        .text_size(tokens.fontSize.sm)
        .font_weight(tokens.fontWeight.medium)
        .text_color(tokens.colors.foreground)
        .child(value),
    ]);
}

/** Above the stations of an opened factory: its score, and its week beside it. */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { renderLifeScore } from './score.ts';
import type { LifeBlockProps } from './types.ts';
import { renderLifeWeek } from './week.ts';

/** From this width the week stands beside the score instead of below it. */
const BESIDE_W = 860;
const PAD = SPACE.s12;
/** About as tall as the block, also while it waits, so that the stations below do not jump. */
export const LIFE_BLOCK_H = 330;

/** Stands where the block will, for the moment its records are being counted. */
export function renderLifeWaiting(t: UiTokens): NativeElement {
  return div()
    .id('factory-life-waiting')
    .w_full()
    .h(LIFE_BLOCK_H)
    .flex_none()
    .p(PAD)
    .border(RULE.hairline)
    .border_color(t.borderStrong)
    .bg(t.panelDenseBg)
    .text_size(TEXT_SIZE.caption)
    .text_color(t.textMuted)
    .child('Counting the records…');
}

export function renderLifeBlock(props: LifeBlockProps): NativeElement {
  const { t, width } = props;
  const beside = width >= BESIDE_W;
  const plate = () =>
    v_flex().p(PAD).border(RULE.hairline).border_color(t.borderStrong).bg(t.panelDenseBg);
  const inner = 2 * PAD + 2 * RULE.hairline;
  const scoreWidth = beside ? Math.floor(((width - SPACE.s12) * 2) / 3) : width;
  const score = plate()
    .w(scoreWidth)
    .flex_none()
    .child(renderLifeScore(props, scoreWidth - inner));
  const weekWidth = beside ? width - scoreWidth - SPACE.s12 : width;
  const week = plate()
    .min_w(SPACE.s0)
    .child(renderLifeWeek(props, weekWidth - inner));
  if (beside) {
    return h_flex()
      .w_full()
      .flex_none()
      .items_stretch()
      .gap(SPACE.s12)
      .child(score)
      .child(week.flex_1());
  }
  return v_flex()
    .w_full()
    .flex_none()
    .gap(SPACE.s12)
    .child(score)
    .child(div().w_full().child(week));
}

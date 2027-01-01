import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { FocusHintLine } from '../../../model/focus/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';

const FOCUS_HINT_ID = 'keyboard-focus-hint';
const FOCUS_HINT_PLACE_ID = 'keyboard-focus-hint-place';

/**
 * Bounded, wrapping focus hint strip shown above the footer whenever the keyboard-focused
 * control has a tooltip or explanation and Escape has not dismissed it for the current target.
 * A line that is not shown is laid out the same, and nothing of it is drawn.
 */
export function renderFocusHintBar(t: UiTokens, hint: FocusHintLine): NativeElement {
  return h_flex()
    .id(hint.shown ? FOCUS_HINT_ID : FOCUS_HINT_PLACE_ID)
    .when(!hint.shown, (el) => el.invisible())
    .w_full()
    .flex_none()
    .px(SPACE.s14)
    .py(SPACE.s5)
    .bg(t.panelDenseBg)
    .border_t(RULE.hairline)
    .border_color(t.hairline)
    .child(
      div()
        .min_w(SPACE.s0)
        .flex_1()
        .whitespace_normal()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textMuted)
        .child(hint.text),
    );
}

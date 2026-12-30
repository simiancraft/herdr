import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from '../../../ui/tokens.ts';

const FOCUS_HINT_ID = 'keyboard-focus-hint';

/**
 * Bounded, wrapping focus hint strip shown above the footer whenever the keyboard-focused
 * control has a tooltip/explanation and Escape has not dismissed it for the current target.
 */
export function renderFocusHintBar(t: UiTokens, hint: string): NativeElement {
  return h_flex()
    .id(FOCUS_HINT_ID)
    .w_full()
    .flex_none()
    .px(14)
    .py(5)
    .bg(t.panelDenseBg)
    .border_t(1)
    .border_color(t.hairline)
    .child(
      div()
        .min_w(0)
        .flex_1()
        .whitespace_normal()
        .text_size(11.5)
        .text_color(t.textMuted)
        .child(hint),
    );
}

/**
 * Single keyboard focus mark and bounded focus hint strip for Simian Space (Order K1).
 *
 * - Draws a 2 px warm-white (#FFF7D8) square inset frame with a 1 px dark separator
 *   inside the element's reserved bounds, with zero motion and zero row brightening.
 * - Announces the focused descendant to accessibility via `role(...)` + `aria_active_descendant()`
 *   while the root/modal handle holds real keyboard focus (`types/gpui-kit.d.ts:1035-1052`).
 * - When `focused` is false, returns the element untouched (+0 elements, +0 host calls).
 */

import { h_flex } from 'gpui-base';
import type { NativeElement, Role } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';

const FOCUS_MARK_ID = 'keyboard-focus-mark';
const FOCUS_HINT_ID = 'keyboard-focus-hint';

/**
 * Attaches the inset warm-white keyboard focus mark and active-descendant announcement
 * to `el` when `focused` is true. No-op when `focused` is false (zero unfocused overhead).
 */
export function applyKeyboardFocusMark<E extends NativeElement>(
  el: E,
  t: UiTokens,
  focused: boolean,
  ariaRole: Role = 'button',
): E {
  if (!focused) return el;
  return el
    .relative()
    .role(ariaRole)
    .aria_active_descendant()
    .child(
      div()
        .id(FOCUS_MARK_ID)
        .absolute()
        .inset_0()
        .border(1)
        .border_color(t.focusSep)
        .child(div().size_full().border(2).border_color(t.focusRing)),
    );
}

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

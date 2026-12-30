/**
 * Single keyboard focus mark for Simian Space.
 *
 * - Draws a 2 px warm-white square inset frame with a 1 px dark separator
 *   inside the element's reserved bounds, with zero motion and zero row brightening.
 * - Announces the focused descendant to accessibility via `role(...)` and
 *   `aria_active_descendant()` while the root or modal handle holds real keyboard focus.
 * - When `focused` is false, returns the element untouched (+0 elements, +0 host calls).
 */

import type { NativeElement, Role } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { RULE } from './tokens.ts';

const FOCUS_MARK_ID = 'keyboard-focus-mark';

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
        .border(RULE.focusSep)
        .border_color(t.focusSep)
        .child(div().size_full().border(RULE.focusFrame).border_color(t.focusRing)),
    );
}

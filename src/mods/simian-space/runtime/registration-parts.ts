import { h_flex, v_flex } from 'gpui-base';
import { type Context, div } from 'gpui-kit';
import { button } from '../ui/button.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';

/** The text, rows, panels, and buttons the registration screen is made of; no button works while `busy`. */
export function registrationParts(t: UiTokens, busy: boolean) {
  const label = (s: string, strong = false) =>
    div()
      .text_size(strong ? TEXT_SIZE.titleSm : TEXT_SIZE.body)
      .text_color(strong ? t.text : t.textMuted)
      .whitespace_normal()
      .child(s);
  const row = () => h_flex().w_full().flex_wrap().items_center().gap(SPACE.s8);
  const panel = () =>
    v_flex()
      .w_full()
      .flex_none()
      .border(RULE.hairline)
      .border_color(t.borderStrong)
      .bg(t.panelDenseBg)
      .p(SPACE.s12)
      .gap(SPACE.s8);
  const action = (id: string, title: string, onClick: (cx: Context) => void, disabled = false) =>
    button(t, {
      variant: 'compact',
      id: `registration-${id}`,
      label: title,
      size: 'md',
      tone: 'default',
      disabled: disabled || busy,
      onClick,
    });
  return { label, row, panel, action };
}

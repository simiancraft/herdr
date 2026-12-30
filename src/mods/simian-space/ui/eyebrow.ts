import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { SPACE, TEXT_SIZE } from './tokens.ts';

/** Uppercase section eyebrow used above square cards (external heading with optional trailing zone). */
export function sectionEyebrow(
  t: UiTokens,
  title: string,
  trailingZone?: string | NativeElement,
): NativeElement {
  return h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .pb(SPACE.s4)
    .child(
      div()
        .text_size(TEXT_SIZE.caption)
        .font_semibold()
        .text_color(t.textMuted)
        .child(title.toUpperCase()),
    )
    .when(trailingZone !== undefined && trailingZone !== '', (el) =>
      trailingZone === undefined || trailingZone === ''
        ? el
        : el.child(
            typeof trailingZone === 'string'
              ? div().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(trailingZone)
              : trailingZone,
          ),
    );
}

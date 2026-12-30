import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';

/** Uppercase section eyebrow used above square cards (Endless Space 2 external headings). */
export function sectionEyebrow(
  t: UiTokens,
  title: string,
  rightContent?: string | NativeElement,
): NativeElement {
  return h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .pb(4)
    .child(div().text_size(11).font_semibold().text_color(t.textMuted).child(title.toUpperCase()))
    .when(rightContent !== undefined && rightContent !== '', (el) =>
      rightContent === undefined || rightContent === ''
        ? el
        : el.child(
            typeof rightContent === 'string'
              ? div().text_size(11).text_color(t.textDim).child(rightContent)
              : rightContent,
          ),
    );
}

import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ISSUE_KIND_PRESENTATION } from '../model/presentation.ts';
import type { IssueKind } from '../model/types.ts';
import { ICON_SIZE, RULE, SPACE } from '../ui/tokens.ts';

/**
 * What an issue is about: a drawing for each kind, and an empty ring where the kind is unknown.
 * Its word, or a tooltip that has the word, always stands with it.
 */
export function kindMark(
  kind: IssueKind,
  color: Color,
  size: number = ICON_SIZE.sm,
): NativeElement {
  const { icon } = ISSUE_KIND_PRESENTATION[kind];
  if (icon !== null) return svg(icon).size(size).flex_none().text_color(color);
  return div()
    .size(size)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .child(div().size(SPACE.s8).rounded(SPACE.s4).border(RULE.hairline).border_color(color));
}

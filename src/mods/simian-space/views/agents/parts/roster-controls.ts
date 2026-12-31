import { h_flex, type VirtualListScrollHandle, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { compactSortWidth, rosterToolbar } from '../../../model/focus/roster-controls.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import type { AgentRosterView } from '../roster-view.ts';

export function rosterControls(
  t: UiTokens,
  view: AgentRosterView,
  width: number,
  handle: VirtualListScrollHandle | null,
  focused: string | null,
): NativeElement {
  const mode = h_flex().gap(SPACE.s2).items_center();
  const sort = h_flex().items_center().gap(SPACE.s3);
  if (width >= compactSortWidth)
    sort.child(div().text_size(TEXT_SIZE.caption).text_color(t.textDim).child('SORT'));
  const indicator = view.order === 'priority' ? '' : view.descending ? ' ↓' : ' ↑';
  for (const item of rosterToolbar(width, view.order)) {
    const active = item.control === view.order || item.control === view.layout;
    const label =
      item.control === 'reverse'
        ? indicator.trim() || '↕'
        : item.label + (active && !item.mode ? indicator : '');
    const group = item.mode ? mode : sort;
    group.child(
      toggleChip(t, {
        id: item.id,
        label,
        active,
        size: 'sm',
        focused: item.id === focused,
        disabled: item.disabled,
        tooltip: item.hint,
        onClick(cx) {
          view.activate(item.control, handle);
          cx.notify();
        },
      }),
    );
  }
  return (width < 710 ? v_flex() : h_flex().items_center().justify_between())
    .w_full()
    .flex_none()
    .gap(SPACE.s6)
    .child(mode)
    .child(sort);
}

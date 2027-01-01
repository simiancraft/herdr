import { h_flex, type VirtualListScrollHandle, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { renderTriggerMenu } from '../../../../../lib/simian-herdr-ui/components/trigger-menu/trigger-menu.ts';
import { SIMIAN_SPACE_SKIN } from '../../../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../../model/assets.ts';
import {
  compactSortWidth,
  controlsInOneRow,
  directionLabel,
  orderKeys,
  orders,
  rosterToolbar,
} from '../../../model/focus/roster-controls.ts';
import type { AgentStatus } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import {
  CONTROL,
  ICON_SIZE,
  RULE,
  SPACE,
  TEXT_SIZE,
  textWidth,
  type UiTokens,
} from '../../../ui/tokens.ts';
import { agentsMargin } from '../layout.ts';
import type { AgentRosterView } from '../roster-view.ts';

/** FLOW and its three intervals in one row. */
const RANGES_W = 206;
/** "Re-sort" with its icon, and the icon alone where the sort row has no room for the word. */
const RESORT_ICON_W = 2 * (SPACE.s8 + RULE.hairline) + ICON_SIZE.sm;
const RESORT_W = RESORT_ICON_W + SPACE.s5 + textWidth('Re-sort', TEXT_SIZE.compact);
const RESORT_LABEL_MIN_W = 380;
const PENDING_TURN = 'Priority until a turn finishes';
const PENDING_DATA = 'Priority until data arrives';

export function rosterControls(
  t: UiTokens,
  view: AgentRosterView,
  width: number,
  handle: VirtualListScrollHandle | null,
  focused: string | null,
  enabled: boolean,
  first?: AgentStatus,
  reducedMotion?: boolean,
): NativeElement {
  const mode = h_flex().gap(SPACE.s2).items_center();
  const sort = h_flex().items_center().gap(SPACE.s3);
  const oneRow = controlsInOneRow(width, enabled);
  const items = rosterToolbar(width, view.order, enabled, view.outdated);
  const again = items.find((item) => item.control === 'resort');
  const resort = resortPlace(t, width, again, again?.id === focused, (cx) => {
    view.activate('resort', handle);
    cx.notify();
  });
  if (oneRow) sort.child(resort);
  if (width >= (enabled ? 760 : compactSortWidth))
    sort.child(div().text_size(TEXT_SIZE.caption).text_color(t.textDim).child('SORT'));
  const ranges = h_flex()
    .items_center()
    .flex_wrap()
    .gap(SPACE.s4)
    .child(div().text_size(TEXT_SIZE.caption).text_color(t.textMuted).child('FLOW'));
  const pending = view.pendingOrder;
  const indicator =
    pending || view.order === 'priority'
      ? null
      : view.descending
        ? ICONS.chevronDown
        : ICONS.chevronUp;
  for (const item of items) {
    if (item.control === 'resort') continue;
    const interval = item.id.startsWith('flow-range-');
    if (item.control === 'next') {
      sort.child(
        renderTriggerMenu(
          { skin: SIMIAN_SPACE_SKIN, tokens: simianSpaceTokens(), reducedMotion },
          {
            id: item.id,
            triggerLabel: item.label,
            anchor: 'top_left',
            focused: item.id === focused,
            density: 'compact',
            menuAriaLabel: 'Sort agents by',
            open: view.sortCursor !== null,
            onOpenChange: (open) => {
              view.sortCursor = open ? view.order : null;
              view.onSortPressed?.();
            },
            items: orderKeys(enabled).map((key) => ({
              id: key,
              label: orders[key],
              glyph: view.order === key ? '●' : '○',
              focused: view.sortCursor === key,
              onAction: () => view.activate(key, handle),
            })),
          },
        ),
      );
      continue;
    }
    const active =
      item.control === view.range || item.control === view.order || item.control === view.layout;
    const label =
      item.control === 'reverse'
        ? pending
          ? 'Priority'
          : directionLabel(view.order, view.descending, first)
        : item.label;
    const sorts = item.control === 'reverse' || (active && !interval && !item.mode);
    const group = interval ? ranges : item.mode ? mode : sort;
    group.child(
      toggleChip(t, {
        id: item.id,
        label,
        icon: sorts ? indicator : null,
        active,
        size: 'sm',
        focused: item.id === focused,
        disabled: item.disabled || (pending && item.control === 'reverse'),
        ...(interval ? {} : { tooltip: item.hint }),
        onClick(cx) {
          view.activate(item.control, handle);
          cx.notify();
        },
      }),
    );
  }
  if (!oneRow) sort.child(resort);
  const controls = (oneRow ? h_flex().items_center().justify_between() : v_flex())
    .w_full()
    .flex_none()
    .gap(SPACE.s6)
    .child(mode)
    .child(sort);
  return v_flex()
    .flex_none()
    .gap(SPACE.s4)
    .child(controls)
    .child(flowRow(t, view, width - 2 * agentsMargin(width), ranges));
}

/** Has one size with and without its button, so nothing beside it ever moves. */
function resortPlace(
  t: UiTokens,
  width: number,
  item: { readonly id: string; readonly label: string; readonly hint: string } | undefined,
  focused: boolean,
  onClick: (cx: Context) => void,
): NativeElement {
  const short = width < RESORT_LABEL_MIN_W;
  const own = short ? RESORT_ICON_W : RESORT_W;
  const place = div().id('agents-resort-place').flex_none().w(own).h(CONTROL.buttonSmH);
  if (item === undefined) return place;
  return place.child(
    button(t, {
      id: item.id,
      icon: ICONS.refresh,
      ...(short ? {} : { label: item.label }),
      size: 'sm',
      layout: 'none',
      focused,
      tooltip: item.hint,
      onClick,
    }).w(own),
  );
}

/** The flow intervals and their notes. Notes come and go, so the width alone sets the rows. */
function flowRow(
  t: UiTokens,
  view: AgentRosterView,
  width: number,
  ranges: NativeElement,
): NativeElement {
  const recording = view.recordingNote;
  const pending = view.order === 'turns' || view.order === 'waiting' ? PENDING_TURN : PENDING_DATA;
  const noteWidth = (text: string) => SPACE.s4 + textWidth(text, TEXT_SIZE.caption);
  const beside = width >= RANGES_W + Math.max(noteWidth(PENDING_TURN), noteWidth(recording));
  const both = width >= RANGES_W + noteWidth(PENDING_TURN) + noteWidth(recording);
  const note = (text: string) =>
    div().min_w(SPACE.s0).truncate().text_size(TEXT_SIZE.caption).child(text);
  const row = (beside ? h_flex().items_center() : v_flex()).gap(SPACE.s4).child(ranges);
  if (view.pendingOrder) row.child(note(pending).text_color(t.textMuted));
  if (view.pendingOrder ? both : !beside || width >= 572 || !view.showHistory)
    row.child(note(recording).text_color(t.textDim));
  return row;
}

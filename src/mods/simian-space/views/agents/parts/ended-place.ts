import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import type { EndedAgent } from '../../../model/agent-places.ts';
import type { AgentRowLayout } from '../../../model/agent-row-space.ts';
import { TILE_SLOT } from '../../../model/agent-tiles.ts';
import { listItem } from '../../../ui/list-item.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { AGENT_COL_WIDTH } from './agent-row.ts';

const ENDED = 'Ended';
const TOOLTIP = 'This agent ended. Its place stays until the next sort.';

/** The held tile of an agent that ended: its last name, and nothing that looks like a reading. */
export function endedTile(
  t: UiTokens,
  id: string,
  ended: EndedAgent,
  height: number,
  active: boolean,
) {
  return v_flex()
    .id(`agent-ended-${id}`)
    .flex_1()
    .min_w(SPACE.s0)
    .h(height)
    .justify_between()
    .overflow_hidden()
    .border(RULE.hairline)
    .border_color(active ? t.cyan : t.hairline)
    .text_color(t.textDim)
    .tooltip(`${ended.name}\n${TOOLTIP}`)
    .child(
      div()
        .px(SPACE.s12)
        .pt(SPACE.s8)
        .line_height(`${TILE_SLOT.name}px`)
        .text_size(TEXT_SIZE.titleSm)
        .truncate()
        .child(ended.name),
    )
    .child(
      h_flex()
        .h(TILE_SLOT.footer)
        .px(SPACE.s10)
        .items_center()
        .text_size(TEXT_SIZE.caption)
        .child(ENDED),
    );
}

/** The same in the list. It keeps the height of its row, so no row below it moves. */
export function endedRow(
  t: UiTokens,
  id: string,
  ended: EndedAgent,
  layout: AgentRowLayout,
  height: number,
  focused: boolean,
): NativeElement {
  const name = h_flex()
    .id(`agent-ended-${id}`)
    .min_w(SPACE.s0)
    .gap(SPACE.s12)
    .items_center()
    .text_color(t.textDim)
    .child(div().min_w(SPACE.s0).truncate().text_size(TEXT_SIZE.leadLg).child(ended.name))
    .child(div().flex_none().text_size(TEXT_SIZE.caption).child(ENDED));
  return listItem(t, {
    kind: 'cells',
    surface: 'plain',
    accentBar: 'reserve',
    divider: true,
    height,
    focused,
    ariaRole: 'row',
    tooltip: TOOLTIP,
    ...(layout === 'card' ? { gap: SPACE.s8 } : {}),
    titleZone: div().flex_none().w(AGENT_COL_WIDTH.portrait),
    cellZones: [name],
  });
}

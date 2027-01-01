/** The legend of the map as a mark of the folded rail; its card opens beside the rail. */

import { type Context, div, type NativeElement } from 'gpui-kit';
import { renderAnchoredPopup } from '../../../../../lib/simian-herdr-ui/adapter/popup-host.ts';
import { ICONS } from '../../../model/assets.ts';
import { LEGEND_MARK_ID } from '../../../model/focus/path.ts';
import type { UniverseScale } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { SPACE, type UiTokens } from '../../../ui/tokens.ts';
import { renderUniverseLegendCard } from './universe-rail-cards.ts';

export interface LegendMark {
  readonly open: boolean;
  /** A press on the mark. */
  readonly onPress: (cx: Context) => void;
  readonly setOpen: (open: boolean, cx: Context) => void;
}

/** The longest line of the legend in one row. */
const LEGEND_W = 264;

export function renderLegendMark(
  t: UiTokens,
  legend: LegendMark,
  hasUnknownStatus: boolean,
  scale: UniverseScale,
  focused: boolean,
): NativeElement {
  // A press on the mark counts as outside the card first, and its click would open it again.
  let closedByThisPress = false;
  const mark = button(t, {
    id: LEGEND_MARK_ID,
    icon: ICONS.legend,
    tooltip: 'Legend',
    selected: legend.open,
    focused,
    size: 'toolbar',
    layout: 'auto',
    onClick: legend.onPress,
  })
    .accessibility_label('Legend')
    .on_mouse_down('left', (_e, cx) => {
      if (closedByThisPress) legend.setOpen(true, cx);
    });
  const card = () =>
    div()
      .id('universe-legend')
      .w(LEGEND_W)
      .ml(SPACE.s8)
      .bg(t.canvasBg)
      .on_mouse_down_out((_e, cx) => {
        closedByThisPress = true;
        legend.setOpen(false, cx);
      })
      .child(renderUniverseLegendCard(t, hasUnknownStatus, scale, 'dense'));
  return renderAnchoredPopup({
    id: `${LEGEND_MARK_ID}-popup`,
    trigger: mark,
    open: legend.open,
    surface: legend.open ? card() : null,
    anchor: 'left_center',
  });
}

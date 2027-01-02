/** The legend of the map as a mark of the folded rail; its card opens beside the rail. */

import { type Context, div, type NativeElement } from 'gpui-kit';
import { renderAnchoredPopup } from '../../../../../lib/simian-herdr-ui/adapter/popup-host.ts';
import { ICONS } from '../../../model/assets.ts';
import { LEGEND_MARK_ID } from '../../../model/focus/path.ts';
import type { Lens } from '../../../model/select/lens.ts';
import type { UniverseScale } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { SPACE, type UiTokens } from '../../../ui/tokens.ts';
import { renderUniverseLegendCard } from './universe-rail-cards.ts';

export interface LegendMark {
  readonly open: boolean;
  /** A press on the mark. */
  readonly onPress: (cx: Context) => void;
  /** A press outside the mark and its card; says whether the card was open. */
  readonly onOutsidePress: () => boolean;
}

/** The longest line of the legend in one row. */
const LEGEND_W = 264;

export function renderLegendMark(
  t: UiTokens,
  legend: LegendMark,
  hasUnknownStatus: boolean,
  scale: UniverseScale,
  focused: boolean,
  lens: Lens | null = null,
): NativeElement {
  const mark = button(t, {
    id: LEGEND_MARK_ID,
    icon: ICONS.legend,
    tooltip: 'Legend',
    selected: legend.open,
    focused,
    size: 'toolbar',
    layout: 'auto',
    onClick: legend.onPress,
  }).accessibility_label('Legend');
  const card = () =>
    div()
      .id('universe-legend')
      .w(LEGEND_W)
      .ml(SPACE.s8)
      .bg(t.canvasBg)
      .child(renderUniverseLegendCard(t, hasUnknownStatus, scale, lens, 'dense'));
  return renderAnchoredPopup({
    id: `${LEGEND_MARK_ID}-popup`,
    trigger: mark,
    open: legend.open,
    surface: legend.open ? card() : null,
    anchor: 'left_center',
    onOutsidePress: legend.onOutsidePress,
  });
}

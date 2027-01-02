/** Left navigation rail coordinator: top-level tabs, fleet totals, and contextual cards. */

import { Scrollbar, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { stopEvent } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { ICONS } from '../../model/assets.ts';
import { factoryHome } from '../../model/factory/activity.ts';
import { LEGEND_MARK_ID, showsLegendMark } from '../../model/focus/path.ts';
import { destinationHint, NAV_DESTINATIONS } from '../../model/nav/destinations.ts';
import {
  activeFactory,
  resolveColdStartSystem,
  showsFactoryOverview,
} from '../../model/select/selection.ts';
import type { TopTab } from '../../model/types.ts';
import { button } from '../../ui/button.ts';
import { scrollArea } from '../../ui/scroll-area.ts';
import { separator } from '../../ui/separator.ts';
import { RADIUS, SPACE, type UiTokens } from '../../ui/tokens.ts';
import { MAP_RAIL_W, RAIL_NARROW_W, RAIL_W } from './layout.ts';
import { renderFactoryRailCard } from './parts/factory-rail-card.ts';
import { type RailNavItem, renderFleetSummaryCard } from './parts/fleet-summary-card.ts';
import { renderLegendMark } from './parts/legend-mark.ts';
import {
  renderBoardSetupCard,
  renderColdStartCard,
  renderUniverseLegendCard,
} from './parts/universe-rail-cards.ts';
import type { MapRail, ShellProps } from './types.ts';

/** One of the two rails is drawn at a time, so they share the name. */
const RAIL_ID = 'left-rail';
/** The bar of a rail that scrolls, which has room beside the cards. */
const BAR_W = SPACE.s6;

const NAV_ITEMS: readonly (RailNavItem & { id: TopTab })[] = NAV_DESTINATIONS.map((dest, idx) => ({
  id: dest.id,
  icon: dest.icon,
  label: dest.label,
  tip: destinationHint(dest, idx),
}));

export function railWidthOf({ compactMap, narrowWindow }: ShellProps): number {
  return compactMap ? MAP_RAIL_W : narrowWindow ? RAIL_NARROW_W : RAIL_W;
}

/**
 * Left rail: ends with its content so the stellar visualization continues underneath.
 * On narrow windows when the inspector is open, keeps global nav accessible and folds lower cards.
 */
export function renderLeftRail(props: ShellProps): NativeElement {
  const { t, snapshot, index, tab, scale, factoryId, narrowWindow, nowMs, handlers } = props;
  const activeTab = props.systemFromTree ? 'tree' : tab;
  const currentFactory = activeFactory(snapshot, index, factoryId);
  const focusedId = props.focusedMemberId ?? null;
  const coldStartSystem =
    tab === 'universe' && scale === 'all' ? resolveColdStartSystem(snapshot) : null;
  const showLowerCards = !(narrowWindow && props.inspectorOpen);
  const railWidth = railWidthOf(props);
  const frame = (pad: number, gap: number, itemZones: NativeElement[]) =>
    props.mapRail
      ? railOnMap(t, props.mapRail, railWidth, pad, gap, itemZones)
      : scrollArea({
          id: RAIL_ID,
          width: railWidth,
          fullHeight: true,
          padding: pad,
          gap,
          itemZones,
        });
  if (props.compactMap) {
    const items = NAV_ITEMS.map((item) =>
      button(t, {
        id: `nav-${item.id}`,
        icon: item.icon,
        tooltip: item.tip,
        selected: activeTab === item.id,
        focused: focusedId === `nav-${item.id}`,
        size: 'toolbar',
        layout: 'auto',
        onClick: (cx) => handlers.onSelectTab(item.id, cx),
      }).accessibility_label(item.label),
    );
    const isMap = tab === 'universe' || tab === 'tree';
    if (isMap) items.push(separator(t));
    if (coldStartSystem)
      items.push(
        button(t, {
          id: 'current-system',
          icon: ICONS.solarSystem,
          tooltip: `${coldStartSystem.heading} · ${coldStartSystem.system.name}`,
          focused: focusedId === 'current-system',
          size: 'toolbar',
          layout: 'auto',
          onClick: (cx) => handlers.onCrumbSystem(coldStartSystem.system.id, cx),
        }),
      );
    if (isMap && showLowerCards && (snapshot.registered || snapshot.factories.length === 0)) {
      const home = factoryHome(snapshot, nowMs);
      items.push(
        button(t, {
          id: 'rail-board-setup',
          ...home.mark,
          tooltip: home.hint,
          focused: focusedId === 'rail-board-setup',
          size: 'toolbar',
          layout: 'auto',
          onClick: (cx) =>
            home.settings ? handlers.onAddFactory(cx) : handlers.onSelectTab('factories', cx),
        }),
      );
    }
    if (props.legend && showsLegendMark(props))
      items.push(
        renderLegendMark(
          t,
          props.legend,
          index.hasUnknownStatus,
          scale,
          focusedId === LEGEND_MARK_ID,
          props.lens,
        ),
      );
    return frame(SPACE.s4, SPACE.s4, items);
  }

  const items: NativeElement[] = [
    renderFleetSummaryCard({ ...props, tab: activeTab }, NAV_ITEMS, railWidth, focusedId),
  ];
  if (coldStartSystem !== null) {
    items.push(renderColdStartCard(t, coldStartSystem, narrowWindow, focusedId, handlers));
  }
  if (
    tab === 'universe' &&
    (snapshot.registered || snapshot.factories.length === 0) &&
    showLowerCards
  ) {
    items.push(
      renderBoardSetupCard(t, narrowWindow, focusedId, handlers, factoryHome(snapshot, nowMs)),
    );
  }
  if (showLowerCards && tab === 'universe') {
    items.push(renderUniverseLegendCard(t, index.hasUnknownStatus, scale, props.lens));
  }
  if (showLowerCards && tab === 'factories' && currentFactory !== null) {
    items.push(
      renderFactoryRailCard(
        t,
        snapshot.factories,
        currentFactory,
        nowMs,
        focusedId,
        handlers,
        showsFactoryOverview(snapshot, tab, null),
        props.factoryLooks?.get(currentFactory.id),
      ),
    );
  }

  return frame(narrowWindow ? SPACE.s10 : SPACE.s12, SPACE.s0, items);
}

/**
 * On the map only the cards take the pointer: the sky below them belongs to the map. They ask for no
 * bar of their own, because Herdr then gives them the full height; this one stands beside them.
 */
function railOnMap(
  t: UiTokens,
  map: MapRail,
  width: number,
  pad: number,
  gap: number,
  itemZones: NativeElement[],
): NativeElement {
  const cards = scrollArea({
    id: RAIL_ID,
    scrollbar: 'hidden',
    width: width - 2 * pad,
    gap,
    itemZones,
  })
    .max_h_full()
    // The cards let the sky through, and here planets and names would stand in their text.
    .bg(t.dialogPlate)
    .on_size_change(({ height }, cx) => map.onCards(pad + height, cx))
    .on_hover(map.onHover)
    .on_mouse_down('left', (event, cx) => {
      map.onPress(event, cx);
      cx.stop_propagation();
    })
    .on_scroll_wheel(stopEvent)
    .on_pinch(stopEvent);
  const rail = v_flex()
    .absolute()
    .left(pad)
    .top(pad)
    .bottom(pad)
    .w(width - pad)
    .on_size_change(({ height }, cx) => map.onRoom(pad + height, cx))
    .child(cards);
  if (!map.scrolls) return rail;
  const beside = () => div().absolute().top(SPACE.s0).bottom(SPACE.s0).right(SPACE.s0);
  return rail
    .child(
      // The host colors the thumb after its own theme; on this dark sky it needs a track.
      beside().w(BAR_W).rounded(RADIUS.dot).bg(t.barTrack),
    )
    .child(
      beside()
        .w(BAR_W)
        .child(
          Scrollbar.vertical(RAIL_ID).mode('always').viewport_from_layout().absolute().inset_0(),
        ),
    );
}

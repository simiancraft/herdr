/** Left navigation rail coordinator: top-level tabs, fleet totals, and contextual cards. */

import { Scrollbar, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { stopEvent } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { onPointed } from '../../../../lib/simian-herdr-ui/adapter/pointed.ts';
import { dismissOnPressOutside } from '../../../../lib/simian-herdr-ui/adapter/popup-host.ts';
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
import { type ScrollAreaOptions, scrollArea } from '../../ui/scroll-area.ts';
import { separator } from '../../ui/separator.ts';
import { RADIUS, SPACE, type UiTokens } from '../../ui/tokens.ts';
import { MAP_RAIL_W, RAIL_NARROW_W, RAIL_W, railPad } from './layout.ts';
import { renderFactoryRailCard } from './parts/factory-rail-card.ts';
import { type RailNavItem, renderFleetSummaryCard } from './parts/fleet-summary-card.ts';
import { renderLegendMark } from './parts/legend-mark.ts';
import {
  renderBoardSetupCard,
  renderColdStartCard,
  renderUniverseLegendCard,
} from './parts/universe-rail-cards.ts';
import type { MapRail, ShellProps, SmallMapZones } from './types.ts';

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
  const items: NativeElement[] = [];
  let focusedItem = -1;
  /** With the controls that it holds, so that the keyboard can bring it into view. */
  const add = (item: NativeElement, ...controls: readonly string[]) => {
    if (focusedId !== null && controls.includes(focusedId)) focusedItem = items.length;
    items.push(item);
  };
  const frame = (gap?: number) => {
    props.railScroll?.reveal(focusedId, focusedItem);
    const scroll = { id: RAIL_ID, handle: props.railScroll?.handle, gap, itemZones: items };
    const pad = railPad(railWidth);
    const end = props.smallMap ? parkedMap(props.smallMap, props.mapRail) : null;
    if (props.mapRail) return railOnMap(t, props.mapRail, railWidth, pad, scroll, end);
    const rail = v_flex()
      .w(railWidth)
      .h_full()
      .flex_none()
      .child(scrollArea({ ...scroll, fill: true, padding: pad }));
    return end ? rail.child(div().flex_none().px(pad).pb(pad).child(end)) : rail;
  };
  if (props.compactMap) {
    for (const item of NAV_ITEMS)
      add(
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
        `nav-${item.id}`,
      );
    const isMap = tab === 'universe' || tab === 'tree';
    if (isMap) add(separator(t));
    if (coldStartSystem)
      add(
        button(t, {
          id: 'current-system',
          icon: ICONS.solarSystem,
          tooltip: `${coldStartSystem.heading} · ${coldStartSystem.system.name}`,
          focused: focusedId === 'current-system',
          size: 'toolbar',
          layout: 'auto',
          onClick: (cx) => handlers.onCrumbSystem(coldStartSystem.system.id, cx),
        }),
        'current-system',
      );
    if (isMap && showLowerCards && (snapshot.registered || snapshot.factories.length === 0)) {
      const home = factoryHome(snapshot, nowMs);
      add(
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
        'rail-board-setup',
      );
    }
    if (props.legend && showsLegendMark(props))
      add(
        renderLegendMark(
          t,
          props.legend,
          index.hasUnknownStatus,
          scale,
          focusedId === LEGEND_MARK_ID,
          props.lens,
        ),
        LEGEND_MARK_ID,
      );
    return frame(SPACE.s4);
  }

  add(
    renderFleetSummaryCard({ ...props, tab: activeTab }, NAV_ITEMS, railWidth, focusedId),
    ...NAV_ITEMS.map(({ id }) => `nav-${id}`),
  );
  if (coldStartSystem !== null) {
    add(
      renderColdStartCard(t, coldStartSystem, narrowWindow, focusedId, handlers),
      'current-system',
    );
  }
  if (
    tab === 'universe' &&
    (snapshot.registered || snapshot.factories.length === 0) &&
    showLowerCards
  ) {
    add(
      renderBoardSetupCard(t, narrowWindow, focusedId, handlers, factoryHome(snapshot, nowMs)),
      'rail-board-setup',
    );
  }
  if (showLowerCards && tab === 'universe') {
    add(renderUniverseLegendCard(t, index.hasUnknownStatus, scale, props.lens));
  }
  if (showLowerCards && tab === 'factories' && currentFactory !== null) {
    add(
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
      `rail-fac-${currentFactory.id}`,
      'rail-factory-decisions',
    );
  }

  return frame();
}

/** What the small map opened stands beside the rail, over the screen, and keeps the pointer. */
export function renderBesideRail(props: ShellProps): NativeElement | null {
  const { smallMap, mapRail } = props;
  if (!smallMap?.beside) return null;
  const railWidth = railWidthOf(props);
  const beside = div()
    .id('beside-rail')
    .absolute()
    .left(railWidth)
    .bottom(railPad(railWidth))
    .on_mouse_down('left', (event, cx) => {
      smallMap.onPress(event, cx);
      cx.stop_propagation();
    })
    .on_scroll_wheel(stopEvent)
    .on_pinch(stopEvent)
    .child(smallMap.beside);
  if (mapRail)
    onPointed(beside, mapRail.isOver('beside'), (over, cx) => mapRail.onHover('beside', over, cx));
  return beside;
}

/** The end of the rail that does not scroll; nothing of the pointer goes on to what lies under it. */
function parkedMap(
  { parked, beside, onPress, onOutsidePress, onNextPress }: SmallMapZones,
  map: MapRail | undefined,
): NativeElement {
  const end = div()
    .id('small-map')
    .flex_none()
    .on_mouse_down('left', (event, cx) => {
      onPress(event, cx);
      cx.stop_propagation();
    })
    .on_scroll_wheel(stopEvent)
    .on_pinch(stopEvent)
    .child(parked);
  if (map) onPointed(end, map.isOver('smallMap'), (over, cx) => map.onHover('smallMap', over, cx));
  if (beside) dismissOnPressOutside(end, beside, onOutsidePress);
  else if (onNextPress) end.on_mouse_down_out(onNextPress);
  return end;
}

/**
 * On the map only the cards and the small map take the pointer: the sky between them belongs to the
 * map. The cards ask for no bar of their own, because Herdr then gives them the full height; this
 * one stands beside them.
 */
function railOnMap(
  t: UiTokens,
  map: MapRail,
  width: number,
  pad: number,
  scroll: ScrollAreaOptions,
  end: NativeElement | null,
): NativeElement {
  const cards = scrollArea({ ...scroll, scrollbar: 'hidden', width: width - 2 * pad })
    .max_h_full()
    // The cards let the sky through, and here planets and names would stand in their text.
    .bg(t.dialogPlate)
    .on_size_change(({ height }, cx) => map.onCards(pad + height, cx))
    .on_mouse_down('left', (event, cx) => {
      map.onPress(event, cx);
      cx.stop_propagation();
    })
    .on_scroll_wheel(stopEvent)
    .on_pinch(stopEvent);
  onPointed(cards, map.isOver('cards'), (over, cx) => map.onHover('cards', over, cx));
  const room = div()
    .relative()
    .flex_1()
    .min_h(SPACE.s0)
    .w(width - pad)
    .on_size_change(({ height }, cx) => map.onRoom(pad + height, cx))
    .child(cards);
  if (map.scrolls) room.child(barTrack(t)).child(bar());
  const rail = v_flex().absolute().left(pad).top(pad).bottom(pad).gap(pad).child(room);
  return end ? rail.child(end.w(width - 2 * pad)) : rail;
}

/** The host colors the thumb after its own theme; on this dark sky it needs a track. */
function barTrack(t: UiTokens): NativeElement {
  return besideCards().rounded(RADIUS.dot).bg(t.barTrack);
}

function bar(): NativeElement {
  return besideCards().child(
    Scrollbar.vertical(RAIL_ID).mode('always').viewport_from_layout().absolute().inset_0(),
  );
}

function besideCards(): NativeElement {
  return div().absolute().top(SPACE.s0).bottom(SPACE.s0).right(SPACE.s0).w(BAR_W);
}

/** Left navigation rail coordinator: top-level tabs, fleet totals, and contextual cards. */

import type { NativeElement } from 'gpui-kit';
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
import { SPACE } from '../../ui/tokens.ts';
import { MAP_RAIL_W, RAIL_NARROW_W, RAIL_W } from './layout.ts';
import { renderFactoryRailCard } from './parts/factory-rail-card.ts';
import { type RailNavItem, renderFleetSummaryCard } from './parts/fleet-summary-card.ts';
import { renderLegendMark } from './parts/legend-mark.ts';
import {
  renderBoardSetupCard,
  renderColdStartCard,
  renderUniverseRailCard,
} from './parts/universe-rail-cards.ts';
import type { ShellProps } from './types.ts';

const NAV_ITEMS: readonly (RailNavItem & { id: TopTab })[] = NAV_DESTINATIONS.map((dest, idx) => ({
  id: dest.id,
  icon: dest.icon,
  label: dest.label,
  tip: destinationHint(dest, idx),
}));

/**
 * Left rail: ends with its content so the stellar visualization continues underneath.
 * On narrow windows when the inspector is open, keeps global nav accessible and folds lower cards.
 */
export function renderLeftRail(props: ShellProps): NativeElement {
  const { t, snapshot, index, tab, scale, planetId, factoryId, narrowWindow, nowMs, handlers } =
    props;
  const activeTab = props.systemFromTree ? 'tree' : tab;
  const currentFactory = activeFactory(snapshot, index, factoryId);
  const focusedId = props.focusedMemberId ?? null;
  const coldStartSystem =
    tab === 'universe' && scale === 'all' ? resolveColdStartSystem(snapshot) : null;
  const showLowerCards = !(narrowWindow && props.inspectorOpen);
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
          ...(home.label ? { label: home.label } : { icon: ICONS.factory }),
          tooltip: home.hint,
          focused: focusedId === 'rail-board-setup',
          size: 'toolbar',
          layout: 'auto',
          onClick: (cx) =>
            home.settings ? handlers.onAddFactory(cx) : handlers.onSelectTab('factories', cx),
        }),
      );
    }
    if (showLowerCards && scale === 'planet' && planetId !== null && index.bodyById.has(planetId)) {
      for (const prev of [true, false]) {
        const id = prev ? 'rail-peer-prev' : 'rail-peer-next';
        items.push(
          button(t, {
            id,
            label: prev ? '‹' : '›',
            tooltip: prev ? 'Previous peer ([)' : 'Next peer (])',
            focused: focusedId === id,
            size: 'toolbar',
            layout: 'auto',
            onClick: (cx) => (prev ? handlers.onPeerPrev(cx) : handlers.onPeerNext(cx)),
          }),
        );
      }
    }
    if (props.legend && showsLegendMark(props))
      items.push(
        renderLegendMark(t, props.legend, index.hasUnknownStatus, focusedId === LEGEND_MARK_ID),
      );
    return scrollArea({
      width: MAP_RAIL_W,
      fullHeight: true,
      padding: SPACE.s4,
      gap: SPACE.s4,
      itemZones: items,
    });
  }
  const railWidth = narrowWindow ? RAIL_NARROW_W : RAIL_W;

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
    items.push(
      renderUniverseRailCard(
        t,
        index,
        scale,
        planetId,
        index.hasUnknownStatus,
        focusedId,
        handlers,
      ),
    );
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
        narrowWindow,
        props.factoryLooks?.get(currentFactory.id),
        props.factoryOpen === true,
      ),
    );
  }

  return scrollArea({
    width: railWidth,
    fullHeight: true,
    padding: narrowWindow ? SPACE.s10 : SPACE.s12,
    gap: SPACE.s0,
    itemZones: items,
  });
}

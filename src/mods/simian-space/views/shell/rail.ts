/** Left navigation rail coordinator: top-level tabs, fleet totals, and contextual cards. */

import type { NativeElement } from 'gpui-kit';
import { factoryActivity } from '../../model/factory/activity.ts';
import { destinationHint, NAV_DESTINATIONS } from '../../model/nav/destinations.ts';
import {
  activeFactory,
  resolveColdStartSystem,
  showsFactoryOverview,
} from '../../model/select/selection.ts';
import type { TopTab } from '../../model/types.ts';
import { scrollArea } from '../../ui/scroll-area.ts';
import { SPACE } from '../../ui/tokens.ts';
import { RAIL_NARROW_W, RAIL_W } from './layout.ts';
import { renderFactoryRailCard } from './parts/factory-rail-card.ts';
import { type RailNavItem, renderFleetSummaryCard } from './parts/fleet-summary-card.ts';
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
  const currentFactory = activeFactory(snapshot, index, factoryId);
  const focusedId = props.focusedMemberId ?? null;
  const coldStartSystem =
    tab === 'universe' && scale === 'all' ? resolveColdStartSystem(snapshot) : null;
  const showLowerCards = !(narrowWindow && props.inspectorOpen);
  const railWidth = narrowWindow ? RAIL_NARROW_W : RAIL_W;

  const items: NativeElement[] = [renderFleetSummaryCard(props, NAV_ITEMS, railWidth, focusedId)];
  if (coldStartSystem !== null) {
    items.push(renderColdStartCard(t, coldStartSystem, narrowWindow, focusedId, handlers));
  }
  if (
    tab === 'universe' &&
    (snapshot.registered || !props.factoryBoardConfigured) &&
    showLowerCards
  ) {
    items.push(
      renderBoardSetupCard(
        t,
        narrowWindow,
        focusedId,
        handlers,
        snapshot.registered
          ? {
              count: snapshot.factories.length,
              moving: snapshot.factories.filter((f) => factoryActivity(f, nowMs).moving).length,
            }
          : undefined,
      ),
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

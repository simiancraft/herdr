/** Left navigation rail coordinator: top-level tabs, fleet totals, and contextual cards. */

import type { NativeElement } from 'gpui-kit';
import { ICONS } from '../../model/assets.ts';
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

const NAV_ITEMS: readonly (RailNavItem & { id: TopTab })[] = [
  {
    id: 'universe',
    icon: ICONS.universe,
    label: 'Universe',
    tip: 'Machines, systems, planets, and moons (1)',
  },
  {
    id: 'factories',
    icon: ICONS.factory,
    label: 'Factories',
    tip: 'Burndown production lines and cards (2)',
  },
  {
    id: 'agents',
    icon: ICONS.agents,
    label: 'Agents',
    tip: 'Priority table across all machines (3)',
  },
  {
    id: 'events',
    icon: ICONS.replay,
    label: 'Events',
    tip: 'Latest reported agent states (4)',
  },
  {
    id: 'debug',
    icon: ICONS.activity,
    label: 'Debug',
    tip: 'Procedural body renderer lab (5)',
  },
  {
    id: 'components',
    icon: ICONS.components,
    label: 'Components',
    tip: 'UI component kit catalogue (6)',
  },
];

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
  if (tab === 'universe' && !props.factoryBoardConfigured && showLowerCards) {
    items.push(renderBoardSetupCard(t, narrowWindow, focusedId, handlers));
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

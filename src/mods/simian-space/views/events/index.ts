import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { KitRenderContext } from '../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderButton } from '../../../../lib/simian-herdr-ui/components/button/button.ts';
import { ICONS } from '../../model/assets.ts';
import { EVENTS_COMPACT_BREAKPOINT_W } from '../../model/format/event.ts';
import type { EventsModePresentation } from '../../model/mode.ts';
import { formatEventsCountLabel, matchesEventFilter } from '../../model/mode.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { EventFilter, SelectionTarget, TimelineEvent } from '../../model/types.ts';
import { emptyState } from '../../ui/empty.ts';
import { sectionEyebrow } from '../../ui/section.ts';
import { toggleChip } from '../../ui/toggle.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';
import { virtualList } from '../../ui/virtual-list.ts';
import type { EventsScreen, EventsScreenState } from './activity/screen-state.ts';
import { eventsScreenLayout, eventsTabLayout } from './layout.ts';
import { EVENT_ROW_H, type EventRowLayout, renderEventRow } from './parts/event-row.ts';

const EVENTS_MIN_LIST_H = 160;
const EVENTS_HEADER_CHROME_H = 178;

interface EventsTabHandlers {
  onSelectEvent: (eventId: string, cx: Context) => void;
  onFilterEventKind: (kind: EventFilter, cx: Context) => void;
}

interface EventsTabProps {
  t: UiTokens;
  index: SnapshotIndex;
  selection: SelectionTarget;
  filterKind: EventFilter;
  presentation: EventsModePresentation;
  nowMs: number;
  handlers: EventsTabHandlers;
  canvasWidth: number;
  canvasHeight: number;
}

const SWITCH_H = 40;

interface EventsScreenProps {
  readonly t: UiTokens;
  readonly kit: KitRenderContext;
  readonly state: EventsScreenState;
  /** Draws again after a choice. */
  readonly refresh: () => void;
  readonly canvasHeight: number;
  /** Draws the chosen view into the height that is left below the switch. */
  readonly latest: (height: number) => NativeElement;
  readonly activity: (height: number) => NativeElement;
}

/** The two views of Events: what each agent reports now, and what happened over time. */
export function renderEventsScreen(props: EventsScreenProps): NativeElement {
  const { t, kit, state } = props;
  kit.host?.beginTabOrderPass();
  const choice = (screen: EventsScreen, label: string, leadingIcon: string, tooltip: string) =>
    renderButton(kit, {
      id: `events-${screen}`,
      size: 'sm',
      label,
      leadingIcon,
      tooltip,
      selected: state.screen === screen,
      onPress: () => {
        state.screen = screen;
        props.refresh();
      },
    });
  const contentHeight = Math.max(0, props.canvasHeight - SWITCH_H);
  return eventsScreenLayout({
    t,
    switchHeight: SWITCH_H,
    switchZones: [
      choice('latest', 'Latest', ICONS.live, 'What each agent reports now'),
      choice('activity', 'Activity', ICONS.activity, 'What happened over time'),
    ],
    viewZone: props[state.screen](contentHeight),
  });
}

/** Virtualized latest reported states list (or synthetic timeline in demo mode). */
export function renderEventsTab(props: EventsTabProps): NativeElement {
  const {
    t,
    index,
    selection,
    filterKind,
    presentation,
    nowMs,
    handlers,
    canvasWidth,
    canvasHeight,
  } = props;

  const layout: EventRowLayout = canvasWidth < EVENTS_COMPACT_BREAKPOINT_W ? 'card' : 'row';
  const compact = layout === 'card';
  const allEvents = index.eventsDesc;
  const effectiveFilter = resolveEffectiveFilter(filterKind, presentation);
  const items = filterEvents(allEvents, index, effectiveFilter, presentation);
  const countLabel = formatEventsCountLabel(
    items.length,
    allEvents.length,
    effectiveFilter !== 'all',
    presentation,
  );
  const listHeight = Math.max(EVENTS_MIN_LIST_H, canvasHeight - EVENTS_HEADER_CHROME_H);

  const headerZone = sectionEyebrow(t, presentation.heading, countLabel);
  const noteZone = div()
    .w_full()
    .min_w(SPACE.s0)
    .whitespace_normal()
    .text_size(TEXT_SIZE.body)
    .text_color(t.textDim)
    .child(presentation.uncollectedNote);
  const filterZone = h_flex()
    .gap(SPACE.s6)
    .flex_wrap()
    .children(
      presentation.filters.map((filter) =>
        toggleChip(t, {
          id: `ev-filter-${filter.id}`,
          label: filter.label,
          active: effectiveFilter === filter.id,
          onClick: (cx) => handlers.onFilterEventKind(filter.id, cx),
        }),
      ),
    );

  const listZone =
    items.length === 0
      ? emptyState(t, {
          variant: 'panel',
          tone: 'dim',
          size: 'md',
          title: presentation.emptyListText,
        })
      : virtualList({
          id: 'events-list',
          items,
          itemExtent: EVENT_ROW_H,
          height: listHeight,
          getKey: (ev) => ev.id,
          onItemClick: (eventId, cx) => handlers.onSelectEvent(eventId, cx),
          renderItem: (ev) =>
            renderEventRow({
              t,
              event: ev,
              index,
              selection,
              nowMs,
              presentation,
              layout,
            }),
        });

  return eventsTabLayout({
    t,
    compact,
    headerZone,
    noteZone,
    filterZone,
    listZone,
  });
}

function resolveEffectiveFilter(
  filterKind: EventFilter,
  presentation: EventsModePresentation,
): EventFilter {
  return presentation.filters.some((f) => f.id === filterKind) ? filterKind : 'all';
}

function filterEvents(
  allEvents: readonly TimelineEvent[],
  index: SnapshotIndex,
  effectiveFilter: EventFilter,
  presentation: EventsModePresentation,
): TimelineEvent[] {
  return allEvents.filter((ev) => {
    const bodyStatus = ev.bodyId !== null ? (index.bodyById.get(ev.bodyId)?.status ?? null) : null;
    return matchesEventFilter(ev, bodyStatus, effectiveFilter, presentation);
  });
}

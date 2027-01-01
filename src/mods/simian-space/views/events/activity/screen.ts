/**
 * Activity: what has been happening over time. This screen is about activity; its children are
 * tiles, lanes, and entries. The page scrolls as one column of rows with known heights, and only
 * the rows near the screen are drawn. (A native virtual list would do this, but the host allows
 * no press or key handlers inside its rows.)
 */

import { type ScrollHandle, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { RetainedPictures } from '../../../../../lib/simian-herdr-ui/adapter/retained-pictures.ts';
import { renderButton } from '../../../../../lib/simian-herdr-ui/components/button/button.ts';
import {
  type LaneChartLegendItem,
  type LaneChartPress,
  type LaneChartRows,
  mountLaneChart,
  renderLaneChartLegend,
} from '../../../../../lib/simian-herdr-ui/components/lane-chart/lane-chart.ts';
import { renderSegmentedControl } from '../../../../../lib/simian-herdr-ui/components/segmented-control/segmented-control.ts';
import type { WorldPictures } from '../../../bodies/spatial.ts';
import { shownMarks } from '../../../model/activity/evidence.ts';
import type {
  ActivityEntry,
  ActivityRange,
  ActivityView,
  AgentLane,
} from '../../../model/activity/types.ts';
import { ICONS } from '../../../model/assets.ts';
import {
  type ActivityTileText,
  formatActivitySince,
  formatActivityTiles,
  formatAgentTail,
  formatFactoryTail,
  formatMoreLanes,
} from '../../../model/format/activity.ts';
import { AGENT_USAGE_SWITCH_LABEL } from '../../../model/format/usage.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import type { SelectionTarget } from '../../../model/types.ts';
import { emptyState } from '../../../ui/empty.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { formatLaneReading } from './lanes.ts';
import {
  activityPageLayout,
  activityRowLayout,
  headingLayout,
  sinceLayout,
  tileGridLayout,
} from './layout.ts';
import { type ActivityMetrics, activityMetrics } from './metrics.ts';
import { type EntryActions, renderEntryRow } from './parts/entry-row.ts';
import { renderLaneHead, renderLaneTail } from './parts/lane-zones.ts';
import { renderActivityTile } from './parts/tile.ts';
import {
  type ActivityNotice,
  type EntryListRow,
  entryListRow,
  entryListRowHeight,
  entryRowsInStrip,
  type PageRow,
  pageRowHeight,
} from './rows.ts';
import {
  type ActivityContent,
  type ChartFrame,
  CLEAR_BUTTON_ID,
  type EventsScreenState,
} from './screen-state.ts';

interface ActivityActions extends EntryActions {
  readonly openSettings: () => void;
  /** Draws again after a choice on this screen. */
  readonly refresh: () => void;
}

export interface ActivityProps {
  readonly t: UiTokens;
  readonly kit: KitRenderContext;
  readonly state: EventsScreenState;
  /** Null while the record is being read. */
  readonly view: ActivityView | null;
  readonly readFailure: string | undefined;
  readonly saveFailure: string | undefined;
  /** False when session records are switched off. */
  readonly areRecordsOn: boolean;
  readonly index: SnapshotIndex;
  readonly selection: SelectionTarget;
  readonly worlds: WorldPictures | undefined;
  /** Keeps the drawn tracks, so an unchanged lane costs little in the next drawing. */
  readonly pictures?: RetainedPictures | undefined;
  /** Keeps the legend and the texts of the tiles in the same way. */
  readonly stills?: RetainedPictures | undefined;
  readonly nowMs: number;
  readonly width: number;
  /** The width once a panel beside the page opens or closes; its lanes are prepared ahead. */
  readonly otherWidth?: number | undefined;
  /** At least the height of the page's window. The page fills what is there. */
  readonly height: number;
  readonly scroll: ScrollHandle | null;
  /** Where the page stood when it was last read, in pixels from its top. */
  readonly scrollTop: number;
  readonly onScrollActivity: (cx: Context) => void;
  readonly actions: ActivityActions;
}

/** Everything the rows of one drawing share. */
interface Drawing extends ActivityProps {
  readonly view: ActivityView;
  readonly content: ActivityContent;
  readonly m: ActivityMetrics;
  readonly chart: LaneChartRows;
  readonly tiles: readonly ActivityTileText[];
}

/** How many rows of the list, a day and three entries, come into view with chosen evidence. */
const REVEALED_ROWS = 4;
/** Rows this far above and below the screen are drawn too, so a fast wheel finds them there. */
const OVERSCAN_PX = 160;

/** Rows that stand on the sky, not on the dark panel. */
const BARE_ROWS: ReadonlySet<PageRow['kind']> = new Set([
  'since',
  'notice',
  'tiles',
  'entries-title',
]);

const RANGES: readonly { readonly value: ActivityRange; readonly label: string }[] = [
  { value: '1h', label: '1 h' },
  { value: '24h', label: '24 h' },
  { value: '14d', label: '14 d' },
];

const LEGEND: readonly LaneChartLegendItem[] = [
  { id: 'working', swatch: { kind: 'stretch', tone: 'solid' }, label: 'Working' },
  { id: 'idle', swatch: { kind: 'stretch', tone: 'thin' }, label: 'Idle' },
  { id: 'waiting', swatch: { kind: 'stretch', tone: 'alert' }, label: 'Needs you' },
  { id: 'unobserved', swatch: { kind: 'stretch', tone: 'hatched' }, label: 'Not observed' },
  { id: 'absent', swatch: { kind: 'stretch', tone: 'absent' }, label: 'Not there' },
  { id: 'turn', swatch: { kind: 'moment', shape: 'dot' }, label: 'Turn finished' },
  { id: 'afterwards', swatch: { kind: 'moment', shape: 'ring' }, label: 'Read afterwards' },
  { id: 'merged', swatch: { kind: 'moment', shape: 'diamond' }, label: 'Merged' },
  { id: 'closed', swatch: { kind: 'moment', shape: 'dot', tone: 'neutral' }, label: 'Closed' },
  { id: 'last-visit', swatch: { kind: 'last-visit' }, label: 'Last visit' },
];

export function renderActivity(props: ActivityProps): NativeElement {
  const { t, state, scroll } = props;
  const m = activityMetrics(props.width, LEGEND.length);
  state.chartFrame = chartFrame(props, m);
  if (props.view === null) {
    return emptyState(t, { variant: 'panel', title: 'Reading the record of the last 14 days' });
  }
  const view = state.viewToDraw(props.view);
  const content = state.content(view, activityNotices(props, view));
  const drawing: Drawing = {
    ...props,
    view,
    content,
    m,
    chart: mountChart(props, content, m),
    tiles: formatActivityTiles(
      view.tiles,
      (key) => content.agents.get(key)?.label ?? 'An agent',
      view.axis.toMs,
    ),
  };
  const { rows, entries } = content;
  if (state.takeReveal()) {
    scroll?.scroll_to_item(entries.rowCount > 0 ? rows.length : rows.length - 1);
  }
  return activityPageLayout({
    scroll,
    onScrollActivity: props.onScrollActivity,
    rowZones: visibleRows(drawing),
  });
}

/**
 * The page's own rows are children of the page, each drawn or as an empty stretch of its
 * height, because the scroll handle finds a row by its place among the children. The entries
 * are two more children: those that come into view with chosen evidence, and all others.
 */
function visibleRows(d: Drawing): readonly NativeElement[] {
  const { rows, entries } = d.content;
  const topPx = d.scrollTop - OVERSCAN_PX;
  const bottomPx = d.scrollTop + d.height + OVERSCAN_PX;
  let y = 0;
  const zones = rows.map((row) => {
    const height = pageRowHeight(row, d.m, d.chart.axisHeight);
    const isNear = y + height > topPx && y < bottomPx;
    y += height;
    return isNear ? renderPageRow(d, row, height) : gap(height);
  });
  const { rowCount } = entries;
  const revealed = Math.min(rowCount, REVEALED_ROWS);
  const block = (first: number, last: number): NativeElement => {
    const near = entryRowsInStrip(entries, first, last, topPx - y, bottomPx - y);
    const drawn: NativeElement[] = [];
    for (let index = near.from; index < near.to; index += 1) {
      const row = entryListRow(entries, index);
      if (row !== null) drawn.push(renderEntryListRow(d, row));
    }
    return v_flex()
      .w_full()
      .flex_none()
      .children([gap(near.beforePx), ...drawn, gap(near.afterPx)]);
  };
  if (rowCount > 0) zones.push(block(0, revealed));
  if (rowCount > revealed) zones.push(block(revealed, rowCount));
  return zones;
}

function gap(height: number): NativeElement {
  return div().w_full().h(height).flex_none();
}

function activityNotices(
  { areRecordsOn, readFailure, saveFailure }: ActivityProps,
  view: ActivityView,
): readonly ActivityNotice[] {
  const notices: ActivityNotice[] = [];
  const { data } = view.tiles.finishedTurns;
  const hasGap =
    view.coverage.coverage !== 'full' || !data.known || data.coverage.coverage !== 'full';
  if (!areRecordsOn && hasGap) notices.push({ kind: 'records-off' });
  for (const text of [readFailure, saveFailure]) {
    if (text !== undefined) notices.push({ kind: 'failure', text });
  }
  return notices;
}

function chartFrame({ kit, pictures, otherWidth }: ActivityProps, m: ActivityMetrics): ChartFrame {
  return {
    kit,
    pictures,
    size: chartSize(m),
    otherSize:
      otherWidth === undefined ? null : chartSize(activityMetrics(otherWidth, LEGEND.length)),
  };
}

function chartSize(m: ActivityMetrics): ChartFrame['size'] {
  return {
    id: 'activity-lanes',
    width: m.chartWidth,
    headWidth: m.headWidth,
    tailWidth: m.tailWidth,
    laneHeight: m.laneHeight,
    headHeight: m.headHeight,
  };
}

function mountChart(
  { kit, state, scroll, nowMs, actions, pictures }: ActivityProps,
  content: ActivityContent,
  m: ActivityMetrics,
): LaneChartRows {
  return mountLaneChart(kit, {
    ...chartSize(m),
    pictures,
    axis: content.axis,
    laneIds: content.laneIds,
    highlighted: content.highlighted,
    formatReading: (reading) => formatLaneReading(reading, nowMs),
    onPress: (press) => pressLane(state, content, actions, press),
    onLaneFocus: (laneId) => {
      const row = content.rows.findIndex((item) => 'lane' in item && item.lane.key === laneId);
      if (row >= 0) scroll?.scroll_to_item(row);
    },
  });
}

function pressLane(
  state: EventsScreenState,
  { agents }: ActivityContent,
  actions: ActivityActions,
  press: LaneChartPress,
): void {
  const { laneId } = press;
  if (press.kind === 'moments') {
    state.toggleEvidence({ kind: 'marks', laneKey: laneId, momentKeys: press.momentIds });
    actions.refresh();
    return;
  }
  const lane = agents.get(laneId);
  if (lane === undefined) {
    actions.openFactory(laneId.slice(laneId.indexOf(':') + 1));
  } else if (lane.now.present) {
    actions.openAgent(lane.now.bodyId);
  } else {
    // Nothing is left to open, so its lane shows what is known about it.
    state.toggleEvidence({ kind: 'lane', laneKey: laneId });
    actions.refresh();
  }
}

function renderPageRow(d: Drawing, row: PageRow, height: number): NativeElement {
  const { t, m } = d;
  return activityRowLayout(t, {
    height,
    padX: m.padX,
    surfacePadX: BARE_ROWS.has(row.kind) ? null : m.panelPadX,
    contentZone: rowContent(d, row),
  });
}

function renderEntryListRow(d: Drawing, row: EntryListRow): NativeElement {
  const { t, m } = d;
  return activityRowLayout(t, {
    height: entryListRowHeight(row),
    padX: m.padX,
    surfacePadX: m.panelPadX,
    contentZone: row.kind === 'day' ? sectionEyebrow(t, row.label) : renderEntry(d, row.entry),
  });
}

function renderEntry(d: Drawing, entry: ActivityEntry): NativeElement {
  const { t, kit, m, content, actions } = d;
  const { target } = entry;
  return renderEntryRow({
    t,
    kit,
    entry,
    count: shownMarks(entry, content.evidence, content.highlighted),
    nowMs: d.nowMs,
    timeWidth: m.timeWidth,
    isShort: m.areButtonsShort,
    selected: target.kind === 'agent' && isSelectedBody(d, target.bodyId),
    actions,
  });
}

function rowContent(d: Drawing, row: PageRow): NativeElement {
  const { t, kit, m, state, actions } = d;
  switch (row.kind) {
    case 'since':
      return renderSince(d);
    case 'notice':
      return renderNotice(d, row.notice);
    case 'tiles':
      return renderTiles(d);
    case 'axis':
      return d.chart.axis({ headZone: sectionEyebrow(t, 'Agents') });
    case 'no-lanes':
      return quietLine(t, 'No agent was seen in this time.');
    case 'agent-lane':
      return renderAgentLane(d, row.lane);
    case 'more':
      return renderButton(kit, {
        id: 'activity-more',
        size: 'sm',
        variant: 'subtle',
        ...formatMoreLanes(row.hidden, row.hiddenPresent),
        onPress: () => {
          state.isExpanded = row.hidden > 0;
          actions.refresh();
        },
      }).self_start();
    case 'factories-title':
      return sectionEyebrow(t, 'Factories');
    case 'factory-lane': {
      const { lane } = row;
      return d.chart.lane(state.chartLane(lane, d.view), {
        headZone: renderLaneHead({
          t,
          lane,
          body: null,
          worlds: undefined,
          planetSize: m.planetSize,
          hasSubtitle: m.tailWidth > 0,
        }),
        tailZone: renderLaneTail(t, formatFactoryTail(lane, d.view.axis), {
          isAlert: false,
          isBeside: m.tailWidth > 0,
        }),
      });
    }
    case 'legend':
      return renderLegend(d);
    case 'entries-title':
      return renderEntriesTitle(d);
    case 'no-entries':
      return quietLine(t, noEntriesText(d));
  }
}

function renderLegend({ kit, m, stills }: Drawing): NativeElement {
  const { host: _host, ...plainKit } = kit;
  const make = () =>
    renderLaneChartLegend(plainKit, {
      id: 'activity-legend',
      items: LEGEND,
      columnWidth: m.legendColumnWidth,
    });
  return div()
    .relative()
    .w_full()
    .h(m.legendHeight)
    .child(stills?.draw('legend', [kit.tokens, m.legendColumnWidth], make) ?? make());
}

function renderSince({ t, kit, m, view, state, actions }: Drawing): NativeElement {
  const { title, text } = formatActivitySince(view.tiles.finishedTurns.period, view.axis.toMs);
  return sinceLayout({
    t,
    isStacked: m.isSinceStacked,
    titleZone: div().child(title),
    textZone: div().child(text),
    rangeZone: renderSegmentedControl(kit, {
      id: 'activity-range',
      ariaLabel: 'Range',
      size: 'sm',
      value: state.range,
      items: RANGES,
      onValueChange: (value) => {
        state.range = RANGES.find((range) => range.value === value)?.value ?? state.range;
        actions.refresh();
      },
    }),
  });
}

function renderNotice({ t, kit, m, actions }: Drawing, notice: ActivityNotice): NativeElement {
  const words = div().text_size(TEXT_SIZE.body).text_color(t.text).whitespace_normal();
  if (notice.kind === 'failure') {
    return headingLayout({
      isStacked: false,
      titleZone: words.child(notice.text),
      actionZone: null,
    });
  }
  return headingLayout({
    isStacked: false,
    titleZone: words.child(
      `Not observed. Turn on “${AGENT_USAGE_SWITCH_LABEL}” in Settings to fill this gap.`,
    ),
    actionZone: renderButton(kit, {
      id: 'activity-records-settings',
      size: 'sm',
      leadingIcon: ICONS.settings,
      ...(m.areButtonsShort ? {} : { label: 'Settings' }),
      ariaLabel: `Open “${AGENT_USAGE_SWITCH_LABEL}” in Settings`,
      tooltip: `Open “${AGENT_USAGE_SWITCH_LABEL}” in Settings`,
      onPress: actions.openSettings,
    }).flex_none(),
  });
}

function renderTiles(d: Drawing): NativeElement {
  const { t, kit, m, state, view, tiles, content, actions, stills } = d;
  const { needsYou } = view.tiles;
  const waiting = needsYou.longestWait.known
    ? needsYou.longestWait.laneKey
    : needsYou.agents.keys[0];
  const press = (kind: ActivityTileText['kind']) => {
    state.toggleEvidence({ kind });
    const now = waiting === undefined ? undefined : content.agents.get(waiting)?.now;
    if (kind === 'needs-you' && state.evidence !== null && now?.present) {
      actions.openAgent(now.bodyId);
    }
    actions.refresh();
  };
  return tileGridLayout(
    tiles.map((text) =>
      renderActivityTile({
        t,
        kit,
        text,
        width: m.tileWidth,
        height: m.tileHeight,
        detailLines: m.tileDetailLines,
        stills,
        selected: state.evidence?.kind === text.kind,
        onPress: () => press(text.kind),
      }),
    ),
    m.tileColumns,
    m.tileGap,
  );
}

function renderAgentLane(d: Drawing, lane: AgentLane): NativeElement {
  const { t, m, state, view, index } = d;
  const chartLane = state.chartLane(lane, view);
  const bodyId = lane.now.present ? lane.now.bodyId : null;
  const isBeside = m.tailWidth > 0;
  return d.chart.lane(isSelectedBody(d, bodyId) ? { ...chartLane, selected: true } : chartLane, {
    headZone: renderLaneHead({
      t,
      lane,
      body: bodyId === null ? null : (index.bodyById.get(bodyId) ?? null),
      worlds: d.worlds,
      planetSize: m.planetSize,
      hasSubtitle: isBeside,
    }),
    tailZone: renderLaneTail(t, formatAgentTail(lane), {
      isAlert: chartLane.attention === true,
      isBeside,
    }),
  });
}

function renderEntriesTitle({ t, kit, m, state, tiles, content, actions }: Drawing): NativeElement {
  const { beforeRange, evidence } = content;
  if (evidence === null) {
    return headingLayout({
      isStacked: false,
      titleZone: sectionEyebrow(t, 'What happened, latest first'),
      actionZone: null,
    });
  }
  const older = beforeRange > 0 ? ` · ${beforeRange} older than the lanes show` : '';
  return headingLayout({
    isStacked: m.isSinceStacked,
    titleZone: sectionEyebrow(t, `${evidenceTitle(content, tiles)}${older}`),
    actionZone: renderButton(kit, {
      id: CLEAR_BUTTON_ID,
      size: 'sm',
      leadingIcon: ICONS.close,
      label: 'Clear',
      tooltip: 'Show everything again',
      onPress: () => {
        state.clearEvidence();
        actions.refresh();
      },
    }).flex_none(),
  });
}

function evidenceTitle(
  { evidence, agents, factories }: ActivityContent,
  tiles: readonly ActivityTileText[],
): string {
  if (evidence === null) return '';
  if (evidence.kind === 'marks' || evidence.kind === 'lane') {
    const name = agents.get(evidence.laneKey)?.label ?? factories.get(evidence.laneKey)?.name;
    return name ?? 'Chosen marks';
  }
  const tile = tiles.find((text) => text.kind === evidence.kind);
  return tile === undefined ? '' : `${tile.title}, ${tile.period.toLowerCase()}`;
}

function noEntriesText({ content, tiles }: Drawing): string {
  const { evidence } = content;
  if (evidence === null) return 'Nothing is known to have happened in this time.';
  const tile = tiles.find((text) => text.kind === evidence.kind);
  if (tile === undefined) return 'These marks are no longer part of this time.';
  if (tile.headline === '0') return `${tile.title}: none, ${tile.period.toLowerCase()}.`;
  return `${tile.headline}. ${tile.detail}.`;
}

function isSelectedBody({ selection }: Drawing, bodyId: string | null): boolean {
  return bodyId !== null && selection.kind === 'body' && selection.bodyId === bodyId;
}

function quietLine(t: UiTokens, text: string): NativeElement {
  return div().py(SPACE.s8).text_size(TEXT_SIZE.body).text_color(t.textMuted).child(text);
}

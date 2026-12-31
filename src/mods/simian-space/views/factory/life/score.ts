/** The score panel: tabs, the lines or the flow, what is missing, and the last merges. */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  calendarTicks,
  dayCountTicks,
  formatDay,
} from '../../../../../lib/simian-herdr-ui/behaviors/time-ticks.ts';
import { renderTickStrip } from '../../../../../lib/simian-herdr-ui/components/tick-strip/tick-strip.ts';
import { renderTrendChart } from '../../../../../lib/simian-herdr-ui/components/trend-chart/trend-chart.ts';
import { ICONS } from '../../../model/assets.ts';
import { keptOf, type LifeSubject } from '../../../model/factory/life.ts';
import { MERGE_DAYS } from '../../../model/factory/life-week.ts';
import { button } from '../../../ui/button.ts';
import { tabs } from '../../../ui/tabs.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { renderLifeFlow } from './flow.ts';
import { inkOf } from './marks.ts';
import type { LifeBlockProps, LifeTab } from './types.ts';
import { canRetry, recordWords, sinceWords } from './words.ts';

const TABS: readonly (readonly [LifeTab, string])[] = [
  ['merged', 'Merged'],
  ['closed', 'Closed'],
  ['opened', 'Opened'],
  ['points', 'Points'],
  ['flow', 'Flow'],
];
const UNITS = { merged: 'PRs', closed: 'issues', opened: 'PRs', points: 'points' } as const;
const LIFE_CHART_H = 210;

/** Renders the score panel, `width` pixels of content wide. */
export function renderLifeScore(props: LifeBlockProps, width: number): NativeElement {
  const { t, tab, score } = props;
  const rank =
    score.rank === null || tab === 'flow'
      ? ''
      : `${ordinal(score.rank.place)} of ${score.rank.of} ${
          props.axis === 'age' ? `at day ${score.rank.day}` : `on ${formatDay(score.rank.atMs)}`
        }`;
  const header = h_flex()
    .w_full()
    .flex_wrap()
    .items_center()
    .gap(SPACE.s8)
    .child(div().text_size(TEXT_SIZE.lead).text_color(t.text).child('Score'))
    .child(metricTabs(props))
    .child(div().text_size(TEXT_SIZE.caption).text_color(t.textMuted).child(rank))
    .child(div().flex_1())
    .when(tab !== 'flow', (el) => el.child(axisTabs(props)));
  const panel = v_flex()
    .id('factory-life-score')
    .w_full()
    .min_w(SPACE.s0)
    .gap(SPACE.s6)
    .child(header)
    .child(tab === 'flow' ? renderLifeFlow(props, width) : chart(props, width));
  const said = notes(props);
  if (said.length > 0) {
    panel.child(h_flex().w_full().flex_wrap().items_center().gap(SPACE.s4).children(said));
  }
  return panel.child(merges(props, width));
}

function metricTabs(props: LifeBlockProps): NativeElement {
  return tabs(props.t, {
    id: 'factory-life-tabs',
    fullWidth: false,
    wrap: true,
    items: TABS.map(([id, label]) => ({
      id: `factory-life-tab-${id}`,
      label,
      size: 'sm',
      selected: props.tab === id,
      onSelect: (cx) => props.handlers.onTab(id, cx),
    })),
  });
}

function axisTabs(props: LifeBlockProps): NativeElement {
  return tabs(props.t, {
    id: 'factory-life-axis',
    fullWidth: false,
    items: (['age', 'date'] as const).map((axis) => ({
      id: `factory-life-axis-${axis}`,
      label: axis === 'age' ? 'Age' : 'Calendar',
      size: 'sm',
      role: 'button',
      selected: props.axis === axis,
      onSelect: (cx) => props.handlers.onAxis(axis, cx),
    })),
  });
}

function chart(props: LifeBlockProps, width: number): NativeElement {
  const { score, subjects, openedId, axis, tab } = props;
  const metric = tab === 'flow' ? 'merged' : tab;
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));
  const name = (id: string) => byId.get(id)?.name ?? id;
  const shared = sharedWith(subjects, openedId).length > 0;
  return renderTrendChart(props.kit, {
    id: 'factory-life-chart',
    label: `${UNITS[metric]} over ${axis === 'age' ? 'age' : 'the calendar'}`,
    emptyLabel: 'No factory has a record to draw yet.',
    width,
    height: LIFE_CHART_H,
    domain: score.domain,
    ticks:
      axis === 'age'
        ? dayCountTicks(score.domain.max)
        : calendarTicks(score.domain.min, score.domain.max),
    lines: score.lines.map((line) => {
      const ink = inkOf(props.looks.get(line.id));
      const own = line.id === openedId;
      return {
        id: line.id,
        label: name(line.id),
        points: line.points,
        valueAt: line.totalAt,
        color: ink.color,
        mark: ink.mark,
        dash: own ? 'solid' : ink.dash,
        emphasis: own ? 'strong' : 'normal',
      };
    }),
    events: score.flags.map((flag) => ({
      x: flag.x,
      y: flag.selfTotal,
      lineId: openedId,
      label: `Passed ${name(flag.otherId)}`,
      detail: `${axis === 'age' ? `day ${flag.day}` : formatDay(flag.atMs)}, ${flag.selfTotal} to ${flag.otherTotal}`,
    })),
    formatX: (x) =>
      axis === 'age' ? `Day ${Math.floor(x)}` : `${formatDay(x)} ${new Date(x).getFullYear()}`,
    formatValue: (value) => String(Math.round(value)),
    readingNote: () => UNITS[metric],
    footnote: shared ? 'A shared repository counts in both.' : undefined,
    onLinePress: (id) => {
      if (id !== openedId) props.handlers.openFactory(id);
    },
  });
}

/** What the chart cannot say: who is missing, from when, and what counts twice. */
function notes(props: LifeBlockProps): NativeElement[] {
  const { t, subjects, openedId, score, tab } = props;
  const words: NativeElement[] = [];
  const line = (text: string, retryId?: string) => {
    const row = h_flex()
      .min_w(SPACE.s0)
      .items_center()
      .gap(SPACE.s6)
      .pr(SPACE.s12)
      .text_size(TEXT_SIZE.caption)
      .text_color(t.textMuted)
      .child(div().min_w(SPACE.s0).whitespace_normal().child(text));
    if (retryId !== undefined) {
      row.child(
        button(t, {
          id: `factory-life-retry-${retryId}`,
          variant: 'compact',
          size: 'sm',
          icon: ICONS.refresh,
          label: 'Retry',
          tooltip: 'Read this factory again now',
          onClick: (cx) => props.handlers.onRetry(retryId, cx),
        }),
      );
    }
    words.push(row);
  };
  for (const subject of subjects) {
    const drawn = score.lines.some((shown) => shown.id === subject.id);
    const since = sinceWords(subject.state);
    const empty = !drawn && keptOf(subject.state) !== null ? 'no issue or pull request yet' : null;
    const parts = [recordWords(subject.state), since, empty].filter((part) => part !== null);
    if (parts.length === 0) continue;
    if (subjects.length > 1 && (!drawn || since !== null)) parts.push('not ranked');
    line(`${subject.name}: ${parts.join(' · ')}`, canRetry(subject.state) ? subject.id : undefined);
  }
  if (tab === 'points' && score.unsizedShare !== null) {
    line(`${Math.round(score.unsizedShare * 100)}% of closed issues here have no size.`);
  }
  const shared = sharedWith(subjects, openedId);
  if (shared.length > 0) line(`Shares a repository with ${shared.join(', ')}; it counts in both.`);
  return words;
}

function merges(props: LifeBlockProps, width: number): NativeElement {
  const { week, openedId } = props;
  const byId = new Map(week?.merges.map((merge) => [merge.id, merge]));
  const ink = inkOf(props.looks.get(openedId));
  return renderTickStrip(props.kit, {
    id: 'factory-life-merges',
    label: 'Merges',
    note: `Last ${MERGE_DAYS}d`,
    width,
    domain: week?.mergeDomain ?? { min: 0, max: 1 },
    moments: (week?.merges ?? []).map((merge) => ({
      id: merge.id,
      at: merge.atMs,
      label: `#${merge.number}, ${formatDay(merge.atMs)}`,
    })),
    gaps: (week?.unread ?? []).map((gap) => ({ ...gap, label: 'Not recorded' })),
    color: ink.color,
    emptyLabel: week === null ? 'No record yet.' : `Nothing merged in the last ${MERGE_DAYS} days.`,
    formatCount: (count) => `${count} merges, opens the latest`,
    onPress: (ids) => {
      // Ticks that stand together open the latest of them.
      const merge = byId.get(ids.at(-1) ?? '');
      if (merge?.repository != null) props.handlers.openPull(merge.repository, merge.number);
    },
  });
}

/** The names of the factories that hold a repository of the opened one. */
function sharedWith(subjects: readonly LifeSubject[], openedId: string): readonly string[] {
  const opened = subjects.find((subject) => subject.id === openedId);
  const own = new Set(opened?.repositories.map((name) => name.toLowerCase()));
  return subjects
    .filter((s) => s.id !== openedId && s.repositories.some((r) => own.has(r.toLowerCase())))
    .map((subject) => subject.name);
}

function ordinal(place: number): string {
  const tail = place % 100;
  if (tail > 10 && tail < 14) return `${place}th`;
  return `${place}${['th', 'st', 'nd', 'rd'][place % 10] ?? 'th'}`;
}

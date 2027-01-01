/** Flow: issues opened against closed by week, and pull requests merged within seven days. */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { formatDay } from '../../../../../lib/simian-herdr-ui/behaviors/time-ticks.ts';
import { renderBarChart } from '../../../../../lib/simian-herdr-ui/components/bar-chart/bar-chart.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { renderLifeMeter } from './life-meter.ts';
import type { LifeBlockProps } from './types.ts';

const BESIDE_W = 560;
const CHART_H = 130;
const COHORTS = 6;
/** What the frame of the bar chart takes of its width: padding and rule on both sides. */
const CHART_FRAME_W = 2 * (SPACE.s12 + RULE.hairline);

export function renderLifeFlow(props: LifeBlockProps, width: number): NativeElement {
  const { t, flow } = props;
  const heading = (text: string) =>
    div().text_size(TEXT_SIZE.caption).text_color(t.textMuted).whitespace_normal().child(text);
  if (flow === null) return heading('No record yet.');
  const beside = width >= BESIDE_W;
  const half = beside ? Math.floor((width - SPACE.s16) / 2) : width;
  const weeks = flow.issues.filter((week) => week.opened !== null);
  const issues = v_flex()
    .w(half)
    .gap(SPACE.s4)
    .child(heading('Issues by week: opened, then closed'))
    .child(
      renderBarChart(props.kit, {
        id: 'factory-life-flow',
        width: half - CHART_FRAME_W,
        height: CHART_H,
        integer: true,
        showValues: false,
        categories: weeks.map((week) => formatDay(week.startMs)),
        series: [
          { id: 'opened', label: 'Opened', values: weeks.map((week) => week.opened ?? 0) },
          { id: 'closed', label: 'Closed', values: weeks.map((week) => week.closed ?? 0) },
        ],
        categoryTooltip: (i) => {
          const week = weeks[i];
          return week === undefined
            ? ''
            : `Week of ${formatDay(week.startMs)}${week.partial ? ' (partial)' : ''}: ${week.opened} opened, ${week.closed} closed`;
        },
      }),
    );
  const cohorts = flow.merged.filter((week) => (week.of ?? 0) > 0).slice(-COHORTS);
  const merged = v_flex()
    .w(half)
    .gap(SPACE.s4)
    .child(heading('Pull requests merged within 7 days, by week opened'));
  for (const week of cohorts) {
    const done = week.done ?? 0;
    const of = week.of ?? 0;
    merged.child(
      renderLifeMeter(props.kit, half, {
        id: `factory-life-cohort-${week.startMs}`,
        label: formatDay(week.startMs),
        value: done,
        max: of,
        valueLabel: `${done} of ${of} ${week.ripe ? `(${Math.round((100 * done) / of)}%)` : 'so far'}`,
      }),
    );
  }
  if (cohorts.length === 0) merged.child(heading('Nothing is seven days old yet.'));
  const box = beside ? h_flex().items_start().gap(SPACE.s16) : v_flex().gap(SPACE.s10);
  return box.w_full().child(issues).child(merged);
}

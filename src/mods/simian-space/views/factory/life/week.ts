/** This week beside a usual one, in total and by shift. */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { formatDay } from '../../../../../lib/simian-herdr-ui/behaviors/time-ticks.ts';
import {
  renderStat,
  type StatComparison,
} from '../../../../../lib/simian-herdr-ui/components/stat/stat.ts';
import type { LifeWeek } from '../../../model/factory/life-week.ts';
import type { Shift } from '../../../model/factory/week.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { renderLifeMeter } from './life-meter.ts';
import type { LifeBlockProps } from './types.ts';
import { recordWords } from './words.ts';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHIFTS: readonly (readonly [Shift, string])[] = [
  ['night', 'Night'],
  ['day', 'Day'],
  ['evening', 'Evening'],
];

/** Renders the week, `width` pixels of content wide. */
export function renderLifeWeek(props: LifeBlockProps, width: number): NativeElement {
  const { t, week } = props;
  const quiet = (text: string) =>
    div().text_size(TEXT_SIZE.caption).text_color(t.textMuted).whitespace_normal().child(text);
  const title = (text: string) => div().text_size(TEXT_SIZE.lead).text_color(t.text).child(text);
  const panel = v_flex().id('factory-life-week').w_full().min_w(SPACE.s0).gap(SPACE.s6);
  if (week === null) {
    const subject = props.subjects.find((s) => s.id === props.openedId);
    const said = subject === undefined ? null : recordWords(subject.state);
    return panel.child(title('This week')).child(quiet(`Not known: ${said ?? 'no record'}.`));
  }
  const day = DAYS[new Date(week.atMs).getDay()] ?? '';
  const { total, shifts } = week.report;
  const heading = week.current ? 'This week' : `Week of ${formatDay(week.report.weekStartMs)}`;
  const scale = Math.max(
    1,
    ...SHIFTS.map(([shift]) => Math.max(shifts[shift].count, shifts[shift].median ?? 0)),
  );
  panel
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .gap(SPACE.s8)
        .justify_between()
        .items_center()
        .child(title(heading))
        .child(quiet(`Through ${day}`)),
    )
    .child(
      renderStat(props.kit, {
        id: 'factory-life-stat',
        label: `Merges: ${heading}`,
        value: total.count,
        unit: total.count === 1 ? 'merge' : 'merges',
        missingLabel: 'Not known.',
        comparison: compared(week),
        note: baseline(week, day),
      }),
    )
    .child(title('Shifts'))
    .child(quiet('Time of the merge'));
  for (const [shift, label] of SHIFTS) {
    const { count, median } = shifts[shift];
    panel.child(
      renderLifeMeter(props.kit, width, {
        id: `factory-life-shift-${shift}`,
        label,
        value: count,
        max: scale * 1.1,
        valueLabel: String(count),
        ...(median === null ? {} : { reference: { value: median, label: 'Usually' } }),
      }),
    );
  }
  return panel;
}

function compared({ report }: LifeWeek): StatComparison {
  const { count, median } = report.total;
  if (median === null) return { text: 'Building baseline', tone: 'neutral' };
  const by = count - median;
  if (by === 0) return { text: 'as usual', tone: 'neutral' };
  return by > 0
    ? { text: `${by} more than usual`, tone: 'better' }
    : { text: `${-by} fewer than usual`, tone: 'worse' };
}

function baseline({ report }: LifeWeek, day: string): string {
  const { median, weeks } = report.total;
  return median === null
    ? `${weeks} of 4 full weeks so far`
    : `Median ${median}, prior ${weeks} weeks through ${day}`;
}

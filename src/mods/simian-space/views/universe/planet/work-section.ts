import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  type MomentRow,
  momentRowsHeight,
  renderMomentRows,
} from '../../../../../lib/simian-herdr-ui/components/moment-rows/moment-rows.ts';
import { formatCountNoun } from '../../../model/format/grammar.ts';
import { charsPerLine, cutToLines } from '../../../model/format/lines.ts';
import { hourPlaceAt } from '../../../model/record/hours.ts';
import type { RecordStretch, RecordWindow } from '../../../model/record/record-window.ts';
import { endLabelOf, recordTicks } from '../../../model/record/ticks.ts';
import {
  describeElsewhere,
  describeMerged,
  describeScope,
  describeUnmarked,
  describeWindow,
  describeWorkHour,
  formatCount,
  formatMoment,
  ofHelpers,
  withEnd,
} from '../../../model/record/words.ts';
import type { WorkOutcome, WorkRecord } from '../../../model/record/work-record.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { seriesMark } from '../parts/series-mark.ts';
import {
  chartSides,
  HEADING_H,
  hourRead,
  hourStops,
  LINE_H,
  NARROW_W,
  plotWidth,
  sectionHeading,
  sectionLine,
  sectionPlate,
  sectionTitle,
  TITLE_W,
  whyNone,
} from './record-parts.ts';
import type { WorkSectionProps } from './types.ts';

/** Below this width the numbers of the whole session have lines of their own. */
const STACKED_W = 960;
const OUTCOMES: readonly WorkOutcome[] = ['merged', 'not-merged', 'not-known'];
const OUTCOME_ROW: Readonly<Record<WorkOutcome, string>> = {
  merged: 'Merged',
  'not-merged': 'Not merged',
  'not-known': 'Not known if merged',
};
const ROW_H = 30;
/** One for each outcome, and one for the issues. */
const ROWS_H = momentRowsHeight(OUTCOMES.length + 1, ROW_H);

export function workSectionHeight(width: number): number {
  const { numbers, key, words } = linesOf(width);
  return (
    HEADING_H +
    (numbers === 0 ? 0 : LINE_H * numbers + SPACE.s6) +
    LINE_H * (key + words) +
    ROWS_H +
    SPACE.s6 * 3
  );
}

/**
 * The pull requests of the session, the issues they closed, and two plain numbers. The heading has
 * the whole session, everything under it the hours shown. The rows stand last: hours without an
 * outcome leave its row out, and then only the end of the page is empty.
 */
export function renderWorkSection(props: WorkSectionProps): NativeElement {
  const { t, reading, width, software, stretch, window, pointedMs } = props;
  const lines = linesOf(width);
  const work = reading.kind === 'record' ? reading.value : null;
  const unmarked = work === null ? '' : describeUnmarked(work);
  const numbers = sectionLine(
    t,
    'planet-work-numbers',
    describeNumbers(props, work),
    lines.numbers === 0 ? width - TITLE_W : width,
    {
      strong: true,
      lines: lines.numbers === 0 ? 1 : lines.numbers,
      tooltip: unmarked === '' ? null : unmarked,
    },
  );
  const heading = sectionHeading().child(sectionTitle(t, 'What came of it'));
  if (lines.numbers === 0) heading.child(div().flex_1().min_w(SPACE.s0).child(numbers));
  const shown =
    work !== null && stretch !== null && window !== null ? { work, stretch, window } : null;
  const none =
    shown === null
      ? whyNone(reading.kind === 'none' ? reading.why : 'coming', software, 'Pull requests are')
      : shown.work.pulls.length === 0
        ? shown.work.elsewhere > 0
          ? 'No pull request in a repository known here.'
          : 'No pull request in this record.'
        : null;
  return v_flex()
    .id('planet-work-section')
    .w(width)
    .h(workSectionHeight(width))
    .flex_none()
    .gap(SPACE.s6)
    .child(heading)
    .children(lines.numbers === 0 ? [] : [numbers])
    .child(renderKey(t, lines.key, none === null ? shown : null))
    .child(
      sectionLine(t, 'planet-work-reading', describePlace(shown, pointedMs, width), width, {
        lines: lines.words,
      }),
    )
    .child(
      none !== null || shown === null
        ? sectionPlate(t, 'planet-work-none', none ?? '', ROWS_H)
        : div()
            .id('planet-work-plot')
            .w_full()
            .h(ROWS_H)
            .flex_none()
            .child(renderRows(props, shown)),
    );
}

// 0 lines of numbers: they stand beside the heading.
function linesOf(width: number): {
  readonly numbers: 0 | 2 | 4;
  readonly key: 1 | 2;
  readonly words: 1 | 2 | 4;
} {
  if (width < NARROW_W) return { numbers: 4, key: 2, words: 4 };
  return width < STACKED_W ? { numbers: 2, key: 1, words: 2 } : { numbers: 0, key: 1, words: 1 };
}

interface Shown {
  readonly work: WorkRecord;
  readonly stretch: RecordStretch;
  readonly window: RecordWindow;
}

const rowsOf = new WeakMap<
  WorkRecord,
  { readonly t: UiTokens; readonly window: RecordWindow; readonly rows: readonly MomentRow[] }
>();

function renderRows(props: WorkSectionProps, { work, stretch, window }: Shown): NativeElement {
  const { t, label, width, pointedMs, onPoint } = props;
  return renderMomentRows(props.context, {
    id: 'planet-work-rows',
    label: `Pull requests of ${label}`,
    domain: { min: window.fromMs, max: window.toMs },
    ticks: recordTicks(window.fromMs, window.toMs, plotWidth(width), endLabelOf(stretch, window)),
    rows: markedRows(t, work, window),
    stops: hourStops(window),
    sides: chartSides(width),
    width,
    rowHeight: ROW_H,
    activeX: hourRead(pointedMs, window),
    onReadingChange: onPoint,
    formatReading: (x) => describeWorkHour(stretch, work, x),
  });
}

// The same arrays while the record, the hours, and the colors stay: the rows keep their places.
// A mark stands where its hour is read, so that the words for the hour always name it. A row
// without a mark in these hours is left out, except the one that the section is about.
function markedRows(t: UiTokens, work: WorkRecord, window: RecordWindow): readonly MomentRow[] {
  const held = rowsOf.get(work);
  if (held?.t === t && held.window === window) return held.rows;
  const momentsOf = (items: readonly { readonly id: string; readonly atMs: number }[]) =>
    items.flatMap(({ id, atMs }) => {
      const x = hourPlaceAt(atMs, window.fromMs, window.toMs);
      return x === null ? [] : [{ id, x }];
    });
  const all: readonly MomentRow[] = [
    ...OUTCOMES.map((outcome) => ({
      id: outcome,
      label: OUTCOME_ROW[outcome],
      ...lookOf(t, outcome),
      moments: momentsOf(work.pulls.filter((pull) => pull.outcome.kind === outcome)),
    })),
    {
      id: 'issues',
      label: 'Issues closed',
      mark: 'square',
      color: t.done,
      moments: momentsOf(work.issues),
    },
  ];
  const rows = all.filter(({ id, moments }) => id === 'merged' || moments.length > 0);
  rowsOf.set(work, { t, window, rows });
  return rows;
}

function lookOf(t: UiTokens, outcome: WorkOutcome) {
  switch (outcome) {
    case 'merged':
      return { mark: 'circle', color: t.done } as const;
    case 'not-merged':
      return { mark: 'circle-hollow', color: t.text } as const;
    case 'not-known':
      return { mark: 'diamond-hollow', color: t.textMuted } as const;
  }
}

// What each mark means, with its number in the hours shown.
function renderKey(t: UiTokens, lines: 1 | 2, shown: Shown | null): NativeElement {
  const key = h_flex()
    .id('planet-work-key')
    .w_full()
    .h(LINE_H * lines)
    .flex_none()
    .flex_wrap()
    .overflow_hidden()
    .whitespace_nowrap()
    .text_size(TEXT_SIZE.body)
    .text_color(t.textMuted);
  if (shown === null) return key;
  const entries = markedRows(t, shown.work, shown.window).flatMap(
    ({ id, moments, mark, color }) => {
      const words = keyWords(id, moments.length);
      return moments.length === 0
        ? []
        : [
            h_flex()
              .h(LINE_H)
              .flex_none()
              .items_center()
              .gap(SPACE.s4)
              .pr(SPACE.s14)
              .child(seriesMark(t, `planet-work-key-${id}`, mark, color as `#${string}`))
              .child(words),
          ];
    },
  );
  return key.children(entries.length === 0 ? ['None in these hours'] : entries);
}

function keyWords(id: string, count: number): string {
  return id === 'issues'
    ? `${formatCountNoun(count, 'issue', 'issues')} closed`
    : `${count} ${id.replace('-', ' ')}`;
}

function describeNumbers(
  { written, stretch, window }: WorkSectionProps,
  work: WorkRecord | null,
): string {
  const numbers = [
    ...(written === null ? [] : [`${formatCount(written)} tokens written${ofHelpers(written)}`]),
    ...(work === null || work.pulls.length === 0 ? [] : [describeMerged(work)]),
    ...(work === null || work.elsewhere === 0 ? [] : [describeElsewhere(work)]),
  ].join(' · ');
  return stretch === null || numbers === '' ? numbers : numbers + describeScope(stretch, window);
}

function describePlace(shown: Shown | null, pointedMs: number | null, width: number): string {
  if (shown === null || shown.work.pulls.length === 0) return '';
  const { work, stretch, window } = shown;
  if (pointedMs !== null) {
    const perLine = charsPerLine(width, TEXT_SIZE.body);
    const { words } = linesOf(width);
    return describeWorkHour(
      stretch,
      work,
      pointedMs,
      (text) => cutToLines(text, perLine, words) === text,
    );
  }
  return withEnd(
    stretch,
    window.kind === 'whole'
      ? `Since ${formatMoment(stretch.fromMs, stretch.fromMs, stretch.toMs)}`
      : describeWindow(stretch, window),
  );
}

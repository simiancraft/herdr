import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { renderButton } from '../../../../../lib/simian-herdr-ui/components/button/button.ts';
import { renderRangeStrip } from '../../../../../lib/simian-herdr-ui/components/range-strip/range-strip.ts';
import { renderTrendChart } from '../../../../../lib/simian-herdr-ui/components/trend-chart/trend-chart.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatTokens } from '../../../model/format/agent.ts';
import {
  type ContextRecord,
  contextGaps,
  contextNear,
  pointsInHours,
} from '../../../model/record/context-record.ts';
import type { RecordWindow } from '../../../model/record/record-window.ts';
import { endLabelOf, recordTicks } from '../../../model/record/ticks.ts';
import {
  describeNoValue,
  describeResetFinding,
  describeScope,
  describeWindow,
  formatContext,
  formatMoment,
  formatRange,
  withEnd,
} from '../../../model/record/words.ts';
import { HOUR_MS } from '../../../model/system/day.ts';
import { SPACE } from '../../../ui/tokens.ts';
import {
  chartSides,
  FOOT_H,
  HEADING_H,
  inkOf,
  LINE_H,
  MIDDLE_W,
  NARROW_W,
  PLOT_H,
  plotWidth,
  sectionHeading,
  sectionLine,
  sectionPlate,
  sectionTitle,
  settingsButton,
  TITLE_W,
  whyNone,
} from './record-parts.ts';
import type { ContextSectionProps, StripShown } from './types.ts';

const STRIP_H = 32;
/** The button that leads back to the last hours, with the gap before it. */
const BUTTON_W = 84;
const NO_POINTS: ContextRecord['points'] = [];
const PERCENT = { min: 0, max: 100 };

export function contextSectionHeight(width: number): number {
  const words = width < NARROW_W ? LINE_H * 4 + SPACE.s6 * 2 : LINE_H + SPACE.s6;
  return HEADING_H + words + PLOT_H + footHeight(width) + SPACE.s6 * 2;
}

/**
 * How full the context was, how often it was reset, and how often that of the others was. Above
 * the chart stands the whole session of a long record, whose window all charts share. The section
 * has one height for its width, with a record or without one, and with the strip or without it.
 */
export function renderContextSection(props: ContextSectionProps): NativeElement {
  const { t, reading, window, width, others } = props;
  const narrow = width < NARROW_W;
  const lines = narrow ? 2 : 1;
  const { finding, rest, tip } =
    reading.kind === 'record'
      ? describeResetFinding(
          reading.value.resets,
          others,
          describeScope(reading.value, window),
          reading.value.until !== null,
        )
      : { finding: '', rest: '', tip: null };
  const rate = sectionLine(t, 'planet-context-rate', finding, narrow ? width : width - TITLE_W, {
    strong: true,
    lines,
    tooltip: tip,
  });
  const beside = sectionLine(t, 'planet-context-others', rest, width, { lines });
  const heading = sectionHeading().child(sectionTitle(t, 'Context over time'));
  if (!narrow) heading.child(div().flex_1().min_w(SPACE.s0).child(rate));
  return v_flex()
    .id('planet-context-section')
    .w(width)
    .h(contextSectionHeight(width))
    .flex_none()
    .gap(SPACE.s6)
    .child(heading)
    .children(narrow ? [rate, beside] : [beside])
    .child(
      v_flex()
        .id('planet-context-plot')
        .w_full()
        .h(PLOT_H)
        .flex_none()
        .gap(SPACE.s6)
        .children(renderPlot(props)),
    )
    .child(renderFoot(props));
}

function renderPlot(props: ContextSectionProps): NativeElement[] {
  const { t, reading, stretch, window, software, withChart, formerStrip } = props;
  const record = reading.kind === 'record' ? reading.value : null;
  const strip =
    stretch === null || window === null || window.kind === 'whole'
      ? []
      : [renderStrip(props, formerStrip ?? { stretch, window, record })];
  const height = strip.length > 0 ? PLOT_H - STRIP_H - SPACE.s6 : PLOT_H;
  if (record !== null && window !== null && withChart) {
    return [...strip, renderChart(props, record, window, height)];
  }
  const why = reading.kind === 'none' ? reading.why : withChart ? 'coming' : 'drawing';
  return [
    ...strip,
    sectionPlate(
      t,
      'planet-context-none',
      whyNone(why, software, 'Context over time is'),
      height,
      why === 'off' ? [settingsButton(props)] : [],
    ),
  ];
}

function renderStrip(
  props: ContextSectionProps,
  { stretch, window, record }: StripShown,
): NativeElement {
  return renderRangeStrip(props.context, {
    id: 'planet-context-strip',
    label: 'Hours shown in all charts',
    tooltip: 'The whole session. Press or drag to move the hours shown in all charts.',
    domain: { min: stretch.fromMs, max: stretch.toMs },
    points: record?.coarse ?? NO_POINTS,
    yDomain: record === null ? PERCENT : { min: 0, max: record.top },
    gaps: record === null ? [] : contextGaps(record, stretch),
    span: window.toMs - window.fromMs,
    value: window.fromMs,
    step: HOUR_MS,
    color: inkOf(props.t, props.style),
    width: props.width,
    height: STRIP_H,
    formatRange: (from, to) => formatRange(stretch, from, to),
    onValueChange: props.onWindow,
  });
}

function renderChart(
  props: ContextSectionProps,
  record: ContextRecord,
  window: RecordWindow,
  height: number,
): NativeElement {
  const { t, style, width, label, pointedMs, onPoint } = props;
  return renderTrendChart(props.context, {
    id: 'planet-context-chart',
    label: `Context of ${label} over time`,
    emptyLabel: describeNoValue(record, window),
    domain: { min: window.fromMs, max: window.toMs },
    ticks: recordTicks(window.fromMs, window.toMs, plotWidth(width), endLabelOf(record, window)),
    lines: [
      {
        id: 'context',
        label,
        color: inkOf(t, style),
        mark: style.mark,
        dash: 'solid',
        emphasis: 'strong',
        area: true,
        // Only the end of the record is a value of now.
        endValue: window.kind !== 'earlier',
        points: pointsInHours(record, window),
      },
    ],
    gaps: contextGaps(record, window),
    ...(record.limit === null ? {} : { yDomain: PERCENT }),
    width,
    height,
    sides: chartSides(width),
    names: 'column',
    legend: false,
    grid: 'both',
    reading: 'none',
    activeX: pointedMs,
    formatX: (x) => formatMoment(x, record.fromMs, record.toMs),
    formatValue: (value) => formatContext(record, value),
    onReadingChange: onPoint,
  });
}

// Three lines of words where one has no room beside the button.
function footLines(width: number): 1 | 2 | 3 {
  if (width < NARROW_W) return 3;
  return width < MIDDLE_W ? 2 : 1;
}

function footHeight(width: number): number {
  return Math.max(FOOT_H, LINE_H * footLines(width));
}

// The value at the place pointed at, else what is shown, and the way back to the last hours.
function renderFoot(props: ContextSectionProps): NativeElement {
  const { t, reading, stretch, window, pointedMs, onWindow } = props;
  const words =
    reading.kind === 'record' && window !== null
      ? describePlace(reading.value, window, pointedMs)
      : '';
  const { width } = props;
  const withButton = stretch !== null && window !== null && window.kind !== 'whole';
  const row = h_flex()
    .w_full()
    .h(footHeight(width))
    .flex_none()
    .items_center()
    .gap(SPACE.s10)
    .child(
      sectionLine(t, 'planet-context-reading', words, withButton ? width - BUTTON_W : width, {
        lines: footLines(width),
      }).flex_1(),
    );
  if (!withButton) return row;
  const isCurrent = stretch.until === null;
  return row.child(
    renderButton(props.context, {
      id: 'planet-context-now',
      leadingIcon: ICONS.live,
      label: isCurrent ? 'Now' : 'Latest',
      tooltip: isCurrent ? 'Show the last 12 hours' : 'Show the last 12 hours of the record',
      size: 'sm',
      disabled: window.kind === 'latest',
      // A press disables it, and the keys must not go with it.
      focusableWhenDisabled: true,
      onPress: () => onWindow(null),
    }),
  );
}

function describePlace(
  record: ContextRecord,
  window: RecordWindow,
  pointedMs: number | null,
): string {
  const { fromMs, toMs, limit } = record;
  if (pointedMs !== null) {
    // The time of the value itself, where the dot stands: it may lie beside the one pointed at.
    const near = contextNear(record, window, pointedMs);
    const when = formatMoment(near?.atMs ?? pointedMs, fromMs, toMs);
    return near === null
      ? `${when}: no value`
      : `${when}: ${formatContext(record, near.value)}${limit === null ? ' tokens' : ''}`;
  }
  const size = limit === null ? 'Context size not known' : `100% is ${formatTokens(limit)} tokens`;
  if (window.kind !== 'whole')
    return withEnd(record, `${describeWindow(record, window)} · ${size}`);
  const since = `${record.beganEarlier ? 'Record since' : 'Session since'} ${formatMoment(fromMs, fromMs, toMs)}`;
  return withEnd(record, `${since} · ${size}`);
}

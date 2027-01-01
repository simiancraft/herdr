import { h_flex, v_flex } from 'gpui-base';
import { type Color, div, type NativeElement } from 'gpui-kit';
import { renderButton } from '../../../../../lib/simian-herdr-ui/components/button/button.ts';
import { renderTrendChart } from '../../../../../lib/simian-herdr-ui/components/trend-chart/trend-chart.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatTokens } from '../../../model/format/agent.ts';
import { formatCountNoun } from '../../../model/format/grammar.ts';
import type { RecordStretch, RecordWindow } from '../../../model/record/record-window.ts';
import { endLabelOf, recordTicks } from '../../../model/record/ticks.ts';
import type { TokenKind, TokenSeries } from '../../../model/record/token-record.ts';
import {
  describeOtherTokens,
  describeRunning,
  describeTokenHour,
  describeWindow,
  formatMoment,
  withEnd,
} from '../../../model/record/words.ts';
import { quietInk, SPACE } from '../../../ui/tokens.ts';
import {
  chartSides,
  HEADING_H,
  hourRead,
  hourStops,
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
  whyNone,
} from './record-parts.ts';
import type { TokensSectionProps } from './types.ts';

const QUIET_CONTRAST = 3.2;

const TABS: readonly {
  readonly kind: TokenKind;
  readonly label: string;
  readonly icon: string;
  readonly tip: string;
}[] = [
  {
    kind: 'written',
    label: 'Written',
    icon: ICONS.activity,
    tip: 'Tokens the agent wrote in each hour',
  },
  {
    kind: 'new',
    label: 'Read new',
    icon: ICONS.tokens,
    tip: 'Tokens it read for the first time in each hour; Read elsewhere counts these and the cached ones',
  },
  {
    kind: 'cache',
    label: 'Cached',
    icon: ICONS.layoutFlat,
    tip: 'Tokens it read again from the cache in each hour',
  },
];

export function tokensSectionHeight(width: number): number {
  return HEADING_H + PLOT_H + LINE_H * linesOf(width) * 2 + SPACE.s6 * 3;
}

/** The tokens of each hour: this agent strong, the others beside it thin, by name. */
export function renderTokensSection(props: TokensSectionProps): NativeElement {
  const { t, reading, width, kind, software, stretch, window, pointedMs, others } = props;
  const narrow = width < NARROW_W;
  const tabs = h_flex()
    .flex_none()
    .gap(SPACE.s4)
    .children(
      TABS.map((tab) =>
        renderButton(props.context, {
          id: `planet-tokens-${tab.kind}`,
          leadingIcon: tab.icon,
          ...(narrow ? {} : { label: tab.label }),
          ariaLabel: tab.tip,
          tooltip: tab.tip,
          selected: kind === tab.kind,
          size: 'sm',
          onPress: () => props.onKind(tab.kind),
        }),
      ),
    );
  const shown =
    reading.kind === 'record' && stretch !== null && window !== null
      ? { series: reading.value, stretch, window }
      : null;
  const words =
    shown === null
      ? ''
      : pointedMs === null
        ? describeRest(shown)
        : describeTokenHour(shown.stretch, kind, shown.series, pointedMs);
  const beside =
    shown === null
      ? ''
      : ((pointedMs === null ? null : describeOtherTokens(others, pointedMs)) ??
        describeLines(props));
  return v_flex()
    .id('planet-tokens-section')
    .w(width)
    .h(tokensSectionHeight(width))
    .flex_none()
    .gap(SPACE.s6)
    .child(
      sectionHeading().child(sectionTitle(t, 'Tokens per hour')).child(div().flex_1()).child(tabs),
    )
    .child(
      shown === null
        ? sectionPlate(
            t,
            'planet-tokens-none',
            whyNone(reading.kind === 'none' ? reading.why : 'coming', software, subject(kind)),
            PLOT_H,
          )
        : renderChart(props, shown),
    )
    .child(sectionLine(t, 'planet-tokens-reading', words, width, { lines: linesOf(width) }))
    .child(sectionLine(t, 'planet-tokens-others', beside, width, { lines: linesOf(width) }));
}

function linesOf(width: number): 1 | 2 | 3 {
  if (width < NARROW_W) return 3;
  return width < MIDDLE_W ? 2 : 1;
}

interface Shown {
  readonly series: TokenSeries;
  readonly stretch: RecordStretch;
  readonly window: RecordWindow;
}

function renderChart(props: TokensSectionProps, { series, stretch, window }: Shown): NativeElement {
  const { t, style, label, width, kind, drawn, pointedMs, onPoint } = props;
  const byId = new Map([['own', series], ...drawn.map(({ id, value }) => [id, value] as const)]);
  return renderTrendChart(props.context, {
    id: 'planet-tokens-chart',
    label: TABS.find((tab) => tab.kind === kind)?.tip ?? '',
    emptyLabel: 'No full hour in this part of the record.',
    domain: { min: window.fromMs, max: window.toMs },
    ticks: recordTicks(window.fromMs, window.toMs, plotWidth(width), endLabelOf(stretch, window)),
    lines: [
      ...drawn.map((other) => {
        const ink = inkOf(t, other.style);
        return {
          id: other.id,
          label: other.label,
          color: ink,
          faintColor: quietInk(ink, t.canvasBg, QUIET_CONTRAST) as Color,
          mark: other.style.mark,
          dash: other.style.dash,
          emphasis: 'faint' as const,
          endValue: false,
          points: other.value.points,
        };
      }),
      {
        id: 'own',
        label,
        color: inkOf(t, style),
        mark: style.mark,
        dash: 'solid',
        emphasis: 'strong',
        area: true,
        // Only the end of the record is a value of now.
        endValue: window.kind !== 'earlier',
        points: series.points,
      },
    ],
    width,
    height: PLOT_H,
    sides: chartSides(width),
    stops: hourStops(window),
    names: 'column',
    legend: false,
    grid: 'both',
    reading: 'none',
    activeX: hourRead(pointedMs, window),
    formatX: (x) => formatMoment(x, stretch.fromMs, stretch.toMs),
    formatValue: (value) => (value === 0 ? '0' : formatTokens(value)),
    formatReading: (value, x, id) =>
      `${byId.get(id)?.atLeast.has(x) === true ? '≥' : ''}${formatTokens(value)}`,
    onReadingChange: onPoint,
  });
}

// The hour that is not over has no point; at the end of the record it is told here.
function describeRest({ series, stretch, window }: Shown): string {
  const hours =
    window.kind === 'whole'
      ? `Since ${formatMoment(stretch.fromMs, stretch.fromMs, stretch.toMs)}`
      : describeWindow(stretch, window);
  const running = window.kind === 'earlier' ? '' : describeRunning(stretch, series);
  return withEnd(stretch, running === '' ? hours : `${running} · ${hours}`);
}

// Who the thin lines are, and how many of the others have none in these hours.
function describeLines({ others, drawn, inHours }: TokensSectionProps): string {
  const { count, values, reading } = others;
  if (count === 0) return 'No others to compare with';
  if (values.length === 0) {
    return reading > 0 ? 'Reading the records of the others' : 'No record of the others';
  }
  const absent = values.length - inHours;
  const without = count - values.length - reading;
  const highest = drawn.length < inHours ? 'the highest ' : '';
  const of = drawn.length < count ? `${drawn.length} of ` : '';
  return [
    ...(drawn.length > 0 ? [`Thin lines: ${highest}${of}${nounOthers(count)}`] : []),
    ...(absent > 0
      ? [`${drawn.length > 0 ? absent : nounOthers(absent)} without a record of these hours`]
      : []),
    ...(reading > 0 ? [`${reading} still being read`] : []),
    ...(without > 0 ? [`${without} without a value`] : []),
  ].join(' · ');
}

function nounOthers(count: number): string {
  return formatCountNoun(count, 'other', 'others');
}

function subject(kind: TokenKind): string {
  return kind === 'written' ? 'Tokens written are' : 'This number is';
}

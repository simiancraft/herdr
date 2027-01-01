/**
 * What a `trend-chart` says about one place on its horizontal axis: every line
 * with a value there, highest first, as a spoken sentence and as the panel
 * beside the guide. The panel is the shared `chart-tooltip`.
 */

import type { NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../adapter/render-part.ts';
import {
  chooseReadingRows,
  placeReadingPanel,
  type ReadingPanelPlacement,
} from '../../behaviors/label-placement.ts';
import { formatChartNumber } from '../chart-parts.ts';
import { CHART_TOOLTIP_MARK_SIZE, renderChartTooltip } from '../chart-tooltip/chart-tooltip.ts';
import {
  readLineAt,
  SMALL_CHAR,
  type TrendChartOptions,
  type TrendLineInput,
  type TrendPlot,
  xToColumn,
} from './trend-plot.ts';
import type { TrendShapes } from './trend-shapes.ts';

export interface TrendReadingPanel {
  readonly node: NativeElement;
  readonly placement: ReadingPanelPlacement;
}

interface RankedLine {
  readonly line: TrendLineInput;
  readonly value: number;
}

const OFFSET = 12;
const MIN_WIDTH = 120;
const MAX_WIDTH = 280;
/** Sizes of the compact tooltip in pixels, needed to know its place before it is drawn. */
const BORDERS = 2;
const PADDING = 16;
const COLUMN_SPACE = 4;
const RANK = 14;
const TITLE_BAR = 25;
const LIST_PADDING = 4;
const ROW = 21;
const DENSE_ROW = 14;
const FOOTER_PADDING = 7;
const FOOTER_LINE = 14;

/** Says what is read at `x`: the place, then each line with its value, then its events. */
export function describeTrendReading(
  options: TrendChartOptions,
  plot: TrendPlot,
  x: number,
): string {
  const format = readingFormat(options, x);
  const values = rankLines(options, plot, x).map(
    ({ line, value }) => `${line.label} ${format(value, line.id)}`,
  );
  const note = options.footnote === undefined ? [] : [options.footnote];
  return [
    `${readingTitle(options, x)}: ${values.join(', ')}`,
    ...eventTexts(plot, x),
    ...note,
  ].join('. ');
}

/** Renders the panel for `x` and tells where it stands inside the chart. Rows beside the guide are pressable with `onRowPress`. */
export function renderTrendReading(
  context: KitRenderContext | undefined,
  options: TrendChartOptions,
  plot: TrendPlot,
  shapes: TrendShapes,
  x: number,
  onRowPress: ((id: string, context?: unknown) => void) | undefined,
): TrendReadingPanel {
  const format = readingFormat(options, x);
  const ranked = rankLines(options, plot, x);
  const texts = ranked.map(({ line, value }) => format(value, line.id));
  const title = readingTitle(options, x);
  const note = options.readingNote?.(x);
  const guideX = xToColumn(plot, x);

  const events = eventTexts(plot, x);
  if (options.footnote !== undefined) events.push(options.footnote);
  const widest = (words: readonly string[]): number =>
    words.reduce((most, word) => Math.max(most, word.length), 0) * SMALL_CHAR;
  const rowWidth =
    RANK +
    CHART_TOOLTIP_MARK_SIZE +
    3 * COLUMN_SPACE +
    widest(ranked.map(({ line }) => line.label)) +
    widest(texts);
  const titleWidth = widest([note === undefined ? title : `${title}  ${note}`]);
  const width = Math.floor(
    Math.min(
      plot.width,
      MAX_WIDTH,
      Math.max(MIN_WIDTH, BORDERS + PADDING + Math.ceil(Math.max(rowWidth, titleWidth))),
    ),
  );

  // Where neither side has the room, the panel covers the guide, as a name cut off says less.
  // Its rows then take no press, which belongs to the chart below the pointer.
  const coversGuide = width > Math.max(guideX, plot.width - guideX) - OFFSET;

  const footerHeight = (text: string): number => {
    if (text === '') return 0;
    const perLine = Math.max(1, Math.floor((width - PADDING - BORDERS) / SMALL_CHAR));
    return FOOTER_PADDING + FOOTER_LINE * Math.ceil(text.length / perLine);
  };
  const frame = BORDERS + TITLE_BAR + LIST_PADDING;
  const room = plot.height - frame;
  const eventText = events.join(' · ');
  const roomy = ranked.length * ROW <= room - footerHeight(eventText);
  const fits = roomy || ranked.length * DENSE_ROW <= room - footerHeight(eventText);
  const footerFor = (hidden: number): string =>
    [hidden > 0 ? `${hidden} more` : '', eventText].filter((text) => text !== '').join(' · ');
  const strong = ranked.findIndex(({ line }) => line.emphasis === 'strong');
  const ranks = fits
    ? ranked.map((_line, rank) => rank)
    : chooseReadingRows(
        ranked.length,
        (room - footerHeight(footerFor(ranked.length))) / DENSE_ROW,
        strong === -1 ? null : strong,
      );
  const footer = footerFor(ranked.length - ranks.length);
  const withRanks = options.readingRanks === true || !fits;

  const placement = placeReadingPanel({
    guideX,
    width,
    height: frame + ranks.length * (roomy ? ROW : DENSE_ROW) + footerHeight(footer),
    boundsWidth: plot.width,
    boundsHeight: plot.height,
    offset: OFFSET,
    top: 0,
  });
  const node = renderChartTooltip(context, {
    id: `${options.id}-panel`,
    density: 'compact',
    dense: !roomy,
    width,
    title,
    note,
    footer,
    onRowPress: coversGuide ? undefined : onRowPress,
    rows: ranks.flatMap((rank) => {
      const entry = ranked[rank];
      if (entry === undefined) return [];
      const { line } = entry;
      return [
        {
          id: line.id,
          label: line.label,
          value: texts[rank] ?? '',
          color: line.color,
          mark: shapes.rowMarks.get(line.id),
          rank: withRanks ? rank + 1 : undefined,
          highlighted: line.emphasis === 'strong',
        },
      ];
    }),
  });
  return { node, placement };
}

/** How a value read at `x` is written: by `formatReading` when the caller gives one. */
function readingFormat(
  options: TrendChartOptions,
  x: number,
): (value: number, lineId: string) => string {
  const { formatReading } = options;
  const format = options.formatValue ?? formatChartNumber;
  return formatReading === undefined
    ? (value) => format(value)
    : (value, lineId) => formatReading(value, x, lineId, 'reading');
}

function rankLines(options: TrendChartOptions, plot: TrendPlot, x: number): RankedLine[] {
  const ranked = options.lines.flatMap((line, index): RankedLine[] => {
    const vertex = readLineAt(line, plot, index, x);
    return vertex === null ? [] : [{ line, value: vertex.value }];
  });
  // `sort` is stable: lines with equal values keep the caller's order.
  return ranked.sort((a, b) => b.value - a.value);
}

function readingTitle(options: TrendChartOptions, x: number): string {
  return (options.formatX ?? formatChartNumber)(x);
}

function eventTexts(plot: TrendPlot, x: number): string[] {
  return plot.flags
    .filter((flag) => flag.stop === x)
    .map(({ event }) => `${event.label}: ${event.detail}`);
}

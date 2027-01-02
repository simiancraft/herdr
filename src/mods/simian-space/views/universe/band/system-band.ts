/**
 * The band above one solar system: tabs for what is measured, the totals of the same 24 hours,
 * and one line per planet. The planets are ranked under the chart, never over its lines.
 */

import { h_flex, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { onPointed } from '../../../../../lib/simian-herdr-ui/adapter/pointed.ts';
import { renderTrendChart } from '../../../../../lib/simian-herdr-ui/components/trend-chart/trend-chart.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatNeedsYouCount } from '../../../model/format/fleet.ts';
import { charsPerLine } from '../../../model/format/lines.ts';
import { formatClock } from '../../../model/format/time.ts';
import { HOUR_MS, isWhole } from '../../../model/system/day.ts';
import {
  dayFigures,
  formatDuration,
  formatMeasure,
  type Measure,
} from '../../../model/system/words.ts';
import { button } from '../../../ui/button.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { CONTROL, ICON_SIZE, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { seriesMark } from '../parts/series-mark.ts';
import type { BandLine, BandModel } from './types.ts';

const TABS: readonly {
  readonly id: Measure;
  readonly label: string;
  readonly icon: string;
  readonly tip: string;
}[] = [
  { id: 'working', label: 'Working', icon: ICONS.activity, tip: 'Minutes working per hour' },
  { id: 'turns', label: 'Turns', icon: ICONS.refresh, tip: 'Turns finished per hour' },
  { id: 'waiting', label: 'Waiting', icon: ICONS.waiting, tip: 'Minutes waiting per hour' },
  { id: 'context', label: 'Context', icon: ICONS.layoutRadial, tip: 'How full each context is' },
  {
    id: 'tokens',
    label: 'Tokens',
    icon: ICONS.layoutFlat,
    tip: 'Tokens read and written per hour',
  },
];

const PAD = 14;
const HEADER_H = 40;
const NOTE_H = 20;
/** The one line that stands for a chart without a record, with its button. */
const ONE_LINE_H = 32;
const RANK_ROW_H = 20;
/** The least width of a ranked planet with a second value beside the first, and without. */
const RANK_CELL_W = 212;
const RANK_SHORT_CELL_W = 130;
/** A cell as wide as this holds a name and both parts of its tokens. */
const RANK_PARTS_CELL_W = 250;
const FILLED_LINES = 4;
const ICON_TABS_W = 640;
const ONE_ROW_W = 980;
/** The five tabs with their words, and as icons. */
const TABS_W = 416;
const ICON_TABS_ROW_W = 176;

export interface BandProps {
  readonly t: UiTokens;
  readonly band: BandModel;
  readonly width: number;
  readonly canvasHeight: number;
  readonly onSelect: (bodyId: string, cx: Context) => void;
  readonly onOpenData: (cx: Context) => void;
}

/** The height the band takes, so that the scene below can be laid out in the rest. */
export function systemBandHeight(props: BandProps): number {
  const { band } = props;
  const { inner, oneRow } = innerOf(props);
  const header = oneRow || band.folded ? HEADER_H : HEADER_H + NOTE_H + SPACE.s4;
  const body = bodyHeight(props, inner);
  return header + body + SPACE.s8 + SPACE.s6;
}

export function renderSystemBand(props: BandProps): NativeElement {
  const { t, band } = props;
  const { inner, oneRow } = innerOf(props);
  const box = v_flex()
    .id('system-band')
    .w(inner)
    .flex_none()
    .px(SPACE.s8)
    .gap(SPACE.s4)
    .bg(t.scrimSoft)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .child(renderHeader(props, inner, oneRow));
  if (!band.folded) box.child(renderBody(props, bodyWidth(inner)));
  return h_flex().w_full().flex_none().justify_center().pt(SPACE.s8).child(box);
}

function bodyHeight(props: BandProps, inner: number): number {
  if (props.band.folded) return 0;
  return props.band.line !== null ? ONE_LINE_H : layoutBody(props, bodyWidth(inner)).height;
}

function innerOf({ width }: BandProps): { readonly inner: number; readonly oneRow: boolean } {
  const inner = Math.max(280, Math.floor(width) - PAD * 2);
  return { inner, oneRow: inner >= ONE_ROW_W };
}

function bodyWidth(inner: number): number {
  return inner - SPACE.s8 * 2 - RULE.hairline * 2;
}

function renderHeader(props: BandProps, inner: number, oneRow: boolean): NativeElement {
  const { t, band } = props;
  const icons = inner < ICON_TABS_W;
  const tabs = h_flex()
    .flex_none()
    .gap(SPACE.s4)
    .children(
      TABS.map((tab) =>
        button(t, {
          id: `system-tab-${tab.id}`,
          icon: tab.icon,
          ...(icons ? {} : { label: tab.label }),
          tooltip: tab.tip,
          selected: band.measure === tab.id,
          size: 'sm',
          onClick: (cx) => band.onMeasure(tab.id, cx),
        }).accessibility_label(tab.tip),
      ),
    );
  const fold = button(t, {
    id: 'system-band-fold',
    icon: band.folded ? ICONS.chevronDown : ICONS.chevronUp,
    size: 'icon',
    tone: 'quiet',
    tooltip: band.folded ? 'Show the charts' : 'Fold the charts',
    onClick: (cx) => band.onFold(!band.folded, cx),
  }).accessibility_label(band.folded ? 'Show the charts' : 'Fold the charts');
  const beside = (icons ? ICON_TABS_ROW_W : TABS_W) + CONTROL.iconButtonSize + SPACE.s10 * 2;
  const room = bodyWidth(inner) - (oneRow || band.folded ? beside : 0);
  const figures = h_flex()
    .id('system-band-totals')
    .flex_1()
    .min_w(SPACE.s0)
    .overflow_hidden()
    .gap(SPACE.s10)
    .justify_end()
    .whitespace_nowrap()
    .text_size(TEXT_SIZE.compact)
    .children(headerFigures(props, room));
  const first = h_flex()
    .w_full()
    .h(HEADER_H - SPACE.s4)
    .items_center()
    .gap(SPACE.s10)
    .child(tabs);
  if (oneRow || band.folded) return first.child(figures).child(fold);
  return v_flex()
    .w_full()
    .child(first.child(div().flex_1()).child(fold))
    .child(h_flex().w_full().h(NOTE_H).child(figures.justify_start()));
}

// The state of this moment first, then the day, which names the time it covers.
function headerFigures({ t, band }: BandProps, room: number): NativeElement[] {
  const { working, waiting, idle, day } = band.totals;
  const counts = [`${working} working`, formatNeedsYouCount(waiting), `${idle} idle`] as const;
  const shown = [
    figure(t.working, counts[0], ICONS.working),
    figure(waiting > 0 ? t.blocked : t.textDim, counts[1], ICONS.attention),
    figure(t.textMuted, counts[2], ICONS.idle),
  ];
  if (day === null) return shown;
  const icons = counts.length * (ICON_SIZE.sm + SPACE.s4 + SPACE.s10);
  const chars = charsPerLine(room - icons, TEXT_SIZE.compact) - counts.join('').length;
  const words = dayFigures(day, chars);
  if (words === null) return shown;
  const [period, figures] = words;
  return [
    ...shown,
    h_flex()
      .id('system-band-day')
      .flex_none()
      .gap(SPACE.s4)
      .tooltip('Turns finished and hours worked while Simian Space recorded')
      .child(figure(t.textDim, period))
      .child(figure(t.text, figures)),
  ];
}

function figure(color: UiTokens['text'], word: string, icon: string | null = null): NativeElement {
  return iconWord({ icon, word, color }).flex_none();
}

// Counted from the window and the planets alone, so that the cards below never move by themselves.
function layoutBody({ band, canvasHeight }: BandProps, width: number) {
  const chartHeight = Math.min(220, Math.max(160, Math.round(canvasHeight * 0.21)));
  const grid = rankingGrid(band.planetCount, width);
  const noteLines = width < ICON_TABS_W ? 2 : 1;
  const height = chartHeight + grid.rows * RANK_ROW_H + noteLines * NOTE_H + SPACE.s4 * 3;
  return { chartHeight, grid, noteLines, height };
}

function renderBody(props: BandProps, width: number): NativeElement {
  const { t, band } = props;
  if (band.line !== null) return renderOneLine(props, band.line);
  const { chartHeight, grid, noteLines, height } = layoutBody(props, width);
  const body = v_flex().w_full().h(height).flex_none().gap(SPACE.s4).overflow_hidden();
  if (band.usageOff) {
    const notice = h_flex()
      .id('system-band-usage-off')
      .w_full()
      .h_full()
      .items_center()
      .justify_center()
      .gap(SPACE.s10)
      .flex_wrap()
      .child(
        div()
          .text_size(TEXT_SIZE.body)
          .text_color(t.textMuted)
          .child('Context and tokens need “Read session records”.'),
      )
      .child(
        button(t, {
          id: 'system-band-data',
          icon: ICONS.settings,
          label: 'Settings',
          tooltip: 'Open Settings, Data',
          size: 'sm',
          onClick: (cx) => props.onOpenData(cx),
        }),
      );
    return body.child(notice);
  }
  return body
    .child(renderChart(props, width, chartHeight, grid.wide))
    .child(renderRanking(props, grid))
    .child(renderNotes(props, noteLines));
}

function renderOneLine(
  { t, band }: BandProps,
  line: Exclude<BandModel['line'], null>,
): NativeElement {
  const { readFailure, notes } = band;
  const parts =
    line === 'begun'
      ? ['The record has begun.', readFailure]
      : [readFailure ?? emptyLabel(band), ...notes];
  const text = parts.filter((part) => part !== undefined).join(' · ');
  return h_flex()
    .id('system-band-line')
    .w_full()
    .h(ONE_LINE_H)
    .flex_none()
    .items_center()
    .gap(SPACE.s10)
    .child(
      div()
        .min_w(SPACE.s0)
        .truncate()
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .tooltip(text)
        .child(text),
    )
    .when(line === 'begun', (el) =>
      el.child(
        button(t, {
          id: 'system-band-show',
          icon: ICONS.activity,
          label: 'Show the chart',
          tooltip: 'The cards below move down to make room',
          size: 'sm',
          onClick: (cx) => band.onShowChart(cx),
        }),
      ),
    );
}

// The place is kept when there is nothing to say; notes on one line shrink together.
function renderNotes({ t, band }: BandProps, lines: number): NativeElement {
  const notes = band.readFailure === undefined ? band.notes : [band.readFailure, ...band.notes];
  const perLine = Math.ceil(notes.length / lines);
  return v_flex()
    .id('system-band-notes')
    .w_full()
    .h(lines * NOTE_H)
    .flex_none()
    .children(
      Array.from({ length: lines }, (_unused, line) =>
        h_flex()
          .w_full()
          .h(NOTE_H)
          .gap(SPACE.s14)
          .children(
            notes.slice(line * perLine, (line + 1) * perLine).map((note, at) =>
              div()
                .id(`system-band-note-${line * perLine + at}`)
                .min_w(SPACE.s0)
                .truncate()
                .text_size(TEXT_SIZE.caption)
                .text_color(t.textMuted)
                .tooltip(note)
                .child(note),
            ),
          ),
      ),
    );
}

function renderChart(
  props: BandProps,
  width: number,
  height: number,
  wide: boolean,
): NativeElement {
  const { band } = props;
  const { measure, day } = band;
  const hourly = measure !== 'context';
  const domain = { min: hourly ? day.fromMs + HOUR_MS : day.fromMs, max: day.toMs };
  const byId = new Map(band.lines.map((line) => [line.id, line]));
  return renderTrendChart(band.context, {
    id: 'system-band-chart',
    label: TABS.find((tab) => tab.id === measure)?.tip ?? '',
    emptyLabel: emptyLabel(band),
    domain,
    ticks: ticks(domain.min, domain.max, width),
    // Many filled areas hide each other and cost more than the lines themselves.
    lines: band.lines.map((line) => ({
      ...line,
      area: band.lines.length <= FILLED_LINES || line.emphasis === 'strong',
    })),
    // Session records also cover the hours in which nothing was observed.
    ...(hourly && measure !== 'tokens' ? { gaps: day.gaps } : {}),
    ...(measure === 'working' || measure === 'waiting' ? { yDomain: { min: 0, max: 60 } } : {}),
    ...(measure === 'context' && !band.contextInTokens ? { yDomain: { min: 0, max: 100 } } : {}),
    width,
    height,
    names: 'column',
    // The ranking under the chart names every line.
    legend: false,
    grid: 'both',
    reading: 'none',
    formatX: formatClock,
    formatValue: (value) => formatMeasure(unitOf(band), value),
    formatReading: (value, x, lineId) =>
      formatBound(unitOf(band), byId.get(lineId), value, x, wide),
    onReadingChange: (x) => band.onReading(x),
    raisedLine: band.pointedId,
    onLinePoint: band.onPoint,
    onLinePress: (id, context) => {
      if (isContext(context)) props.onSelect(id, context);
    },
  });
}

interface RankingGrid {
  readonly cellWidth: number;
  readonly rows: number;
  /** Room for a second value: percent beside the tokens of a context. */
  readonly wide: boolean;
  /** Room for both parts of the tokens in place of their sum. */
  readonly parts: boolean;
}

// One cell for the time and one for each planet of the system, in every tab the same.
function rankingGrid(planets: number, width: number): RankingGrid {
  const wide = width >= RANK_CELL_W * 3;
  const most = Math.max(1, Math.floor(width / (wide ? RANK_CELL_W : RANK_SHORT_CELL_W)));
  const rows = Math.ceil((planets + 1) / most);
  // No column stays empty: the same rows with fewer cells in each leave more for the names.
  const cellWidth = Math.floor(width / Math.ceil((planets + 1) / rows));
  return { cellWidth, rows, wide, parts: cellWidth >= RANK_PARTS_CELL_W };
}

// Every planet at the place being read, or at the newest one, highest first.
function renderRanking(props: BandProps, grid: RankingGrid): NativeElement {
  const { t, band } = props;
  const box = div()
    .id('system-band-ranking')
    .w_full()
    .h(grid.rows * RANK_ROW_H)
    .flex_none()
    .overflow_hidden();
  if (band.lines.length === 0) return box;
  // Of its own height, so that fewer rows stand close together at the top.
  const cells = h_flex().w_full().flex_wrap().whitespace_nowrap().text_size(TEXT_SIZE.compact);
  const newest = Math.max(...band.lines.map((line) => line.points.at(-1)?.x ?? 0));
  const x = placeOf(band) ?? newest;
  const rows = band.lines
    .flatMap((line) => {
      const value = valueAt(line, x, band.measure);
      return value === null ? [] : [{ line, value }];
    })
    .sort((a, b) => b.value - a.value);
  const cell = (color: UiTokens['text'], text: string): NativeElement =>
    div().w(grid.cellWidth).h(RANK_ROW_H).flex_none().truncate().text_color(color).child(text);
  cells.child(cell(t.textDim, placeText(band, x, grid.wide)));
  for (const [rank, { line, value }] of rows.entries()) {
    const id = `system-rank-${line.id}`;
    const ink = rankInk(t, line, line.id === band.pointedId);
    const row = h_flex()
      .id(id)
      .w(grid.cellWidth)
      .h(RANK_ROW_H)
      .flex_none()
      .pr(SPACE.s14)
      .items_center()
      .gap(SPACE.s4)
      .overflow_hidden()
      .cursor_pointer()
      .tooltip(describeRanked(band, line, value, x))
      .child(
        div()
          .flex_none()
          .text_color(t.textDim)
          .child(String(rank + 1)),
      )
      .child(seriesMark(t, `${id}-mark`, line.mark, ink.mark).flex_none())
      .child(div().min_w(SPACE.s0).truncate().text_color(ink.name).child(line.label))
      .child(
        div()
          .flex_none()
          .text_color(ink.value)
          .child(formatRanked(band, line, value, x, grid)),
      );
    const isPointed = band.isNamePointed === true && line.id === band.pointedId;
    onPointed(row, isPointed, (over, cx) => {
      if (over) band.onPoint(line.id, true);
      else band.onPointEnd(line.id);
      cx.notify();
    });
    cells.child(onPressClick(row, id, (_event, cx) => props.onSelect(line.id, cx)));
  }
  // Tokens and context come from session records; the notes name the planets without a line.
  const recorded = band.measure === 'context' || band.measure === 'tokens';
  const onlyWritten = band.lines.filter((line) => line.onlyWritten?.has(x) === true).length;
  if (onlyWritten > 0) {
    cells.child(
      cell(t.textMuted, `${onlyWritten} only written`)
        .id('system-rank-only-written')
        .tooltip('Only the written tokens were recorded in this hour, so their sum is not known'),
    );
  }
  const unread = (recorded ? band.lines.length : band.planetCount) - rows.length - onlyWritten;
  if (unread > 0) {
    const word = recorded ? 'no value at this time' : 'not observed';
    const text =
      rows.length + onlyWritten === 0
        ? `${word[0]?.toUpperCase()}${word.slice(1)}`
        : `${unread} ${word}`;
    cells.child(cell(t.textMuted, text));
  }
  return box.child(cells);
}

// Where the place has room for it, it says how much of the hour was recorded.
function placeText(band: BandModel, x: number, wide: boolean): string {
  const at = formatClock(x);
  if (band.measure === 'context') return `At ${at}`;
  const hour = saysRecorded(band.measure, wide) ? band.day.hours.find((one) => one.x === x) : null;
  const part =
    hour && !isWhole(hour.observedMs, HOUR_MS)
      ? ` · ${formatDuration(hour.observedMs)} recorded`
      : '';
  return `Hour to ${at}${part}`;
}

// Tokens come from session records, which do not stop where the own record does.
function saysRecorded(measure: Measure, wide: boolean): boolean {
  return wide && (measure === 'working' || measure === 'turns' || measure === 'waiting');
}

// A ranked planet is written as strongly as its line is drawn.
function rankInk(t: UiTokens, line: BandLine, pointed: boolean) {
  const { color } = line;
  if (pointed || line.emphasis === 'strong') return { mark: color, name: color, value: color };
  if (line.emphasis === 'normal') return { mark: color, name: t.text, value: color };
  return { mark: line.faintColor ?? color, name: t.textDim, value: t.textDim };
}

// The hours move on with each minute. A held reading stays with the hour it was put on.
function placeOf(band: BandModel): number | null {
  const { readingX: x, day, measure } = band;
  if (x === null || measure === 'context') return x;
  return day.hours.reduce((best, hour) =>
    Math.abs(hour.x - x) < Math.abs(best.x - x) ? hour : best,
  ).x;
}

// Context is read as the last value up to the place; hourly measures at the place itself.
function valueAt(line: BandLine, x: number, measure: Measure): number | null {
  if (measure !== 'context') return line.points.find((point) => point.x === x)?.y ?? null;
  let last: number | null = null;
  for (const point of line.points) if (point.x <= x && point.y !== null) last = point.y;
  return last;
}

// How the values of the lines are written.
function unitOf(band: BandModel): Measure {
  return band.contextInTokens ? 'tokens' : band.measure;
}

function formatRanked(
  band: BandModel,
  line: BandLine,
  value: number,
  x: number,
  { wide, parts }: RankingGrid,
): string {
  const measure = unitOf(band);
  if (band.contextInTokens) {
    const full = line.limit ? ` · ${Math.min(100, Math.round((value / line.limit) * 100))}%` : '';
    return `${formatMeasure(measure, value)}${wide ? full : ''}`;
  }
  const say = (part: number): string => formatBound(measure, line, part, x, wide);
  const read = line.read?.get(x);
  return parts && read !== undefined && value > 0
    ? `${say(read)} read, ${say(value - read)} written`
    : say(value);
}

// The whole name and the parts for which a cell has no room.
function describeRanked(band: BandModel, line: BandLine, value: number, x: number): string {
  if (band.contextInTokens && line.limit) {
    const of = formatMeasure('tokens', line.limit);
    return `Select ${line.label}: ${formatMeasure('tokens', value)} of ${of} tokens in its context`;
  }
  const read = line.read?.get(x);
  if (read === undefined) return `Select ${line.label}`;
  const say = (part: number): string => formatBound('tokens', line, part, x, true);
  const helpers = line.helpers?.get(x);
  const theirs = helpers === undefined ? '' : `, ${say(helpers)} of them by helpers`;
  return `Select ${line.label}: ${say(value)} tokens, ${say(read)} read and ${say(value - read)} written${theirs}`;
}

// An hour that was only partly observed is a lower bound, unless the place says how much of it was
// recorded: then only what was missed of the record is one.
function formatBound(
  measure: Measure,
  line: BandLine | undefined,
  value: number,
  x: number,
  wide: boolean,
): string {
  const bounds = saysRecorded(measure, wide) ? (line?.missed ?? line?.partial) : line?.partial;
  return `${bounds?.has(x) === true ? '≥' : ''}${formatMeasure(measure, value)}`;
}

function emptyLabel(band: BandModel): string {
  if (band.measure === 'context' || band.measure === 'tokens') {
    if (band.reading) return 'Reading session records.';
    return 'No line to draw.';
  }
  if (!band.loaded) return 'Reading the local record.';
  if (band.lines.length > 0) return 'Too little recorded to draw a line yet.';
  return band.recording
    ? 'No record yet. It fills while Simian Space is open.'
    : 'Nothing recorded.';
}

// Every third clock hour, and Now at the end.
function ticks(from: number, to: number, width: number): { value: number; label: string }[] {
  const step = width < 520 ? 6 : 3;
  const first = new Date(from);
  first.setMinutes(0, 0, 0);
  const out: { value: number; label: string }[] = [];
  for (let at = first.getTime() + HOUR_MS; at < to - 1.5 * HOUR_MS; at += HOUR_MS) {
    if (new Date(at).getHours() % step === 0) out.push({ value: at, label: formatClock(at) });
  }
  out.push({ value: to, label: 'Now' });
  return out;
}

function isContext(value: unknown): value is Context {
  return typeof value === 'object' && value !== null && 'notify' in value;
}

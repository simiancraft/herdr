/** What the sections of one agent's record have in common, so that their charts line up. */

import { h_flex } from 'gpui-base';
import { type Color, div, type NativeElement } from 'gpui-kit';
import { renderButton } from '../../../../../lib/simian-herdr-ui/components/button/button.ts';
import { ICONS } from '../../../model/assets.ts';
import { charsPerLine, cutToLines } from '../../../model/format/lines.ts';
import { hourPlaceAt, hourPlaces } from '../../../model/record/hours.ts';
import type { RecordWindow } from '../../../model/record/record-window.ts';
import type { LineStyle } from '../../../model/system/styles.ts';
import { readableInk, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import type { NoRecord, RecordSectionProps } from './types.ts';

export const LINE_H = 20;
export const HEADING_H = 26;
export const FOOT_H = 28;
export const PLOT_H = 220;
/** Below this width what stands beside a heading has a place under it. */
export const NARROW_W = 480;
/** Below this width the words for an hour can need a second line. */
const MIDDLE_W = 640;
/** Room for the heading of a section, with the gap after it. */
export const TITLE_W = 168;
/** Below this width a trend chart has no room for names beside its lines. */
const NAMES_W = 520;
/** Six characters of a number. */
const AXIS_W = 52;
const NAMES_SHARE = 0.18;
const NAMES_MIN = 110;
const NAMES_MAX = 220;
const INK_CONTRAST = 4.5;

/** How many lines of words a section needs at this width, where one has no room. */
export function wordLinesOf(width: number): 1 | 2 | 3 {
  if (width < NARROW_W) return 3;
  return width < MIDDLE_W ? 2 : 1;
}

/** The room beside every plot of the screen: one hour stands at one place in all of them. */
export function chartSides(width: number): { readonly left: number; readonly right: number } {
  const names = Math.min(NAMES_MAX, Math.max(NAMES_MIN, Math.round(width * NAMES_SHARE)));
  return { left: AXIS_W, right: width < NAMES_W ? SPACE.s16 : names };
}

/** The width of the plot between its sides, which every chart of the screen has. */
export function plotWidth(width: number): number {
  const { left, right } = chartSides(width);
  return width - left - right;
}

const stopsOf = new WeakMap<RecordWindow, readonly number[]>();

/** Where the hours of the window are read; the same array for the same window. */
export function hourStops(window: RecordWindow): readonly number[] {
  let stops = stopsOf.get(window);
  if (stops === undefined) {
    stops = hourPlaces(window.fromMs, window.toMs);
    stopsOf.set(window, stops);
  }
  return stops;
}

/**
 * Where a chart of hours shows the place that is read: in its hour. A full hour is as near to the
 * hour before it, and the words tell the one that begins there.
 */
export function hourRead(pointedMs: number | null, window: RecordWindow): number | null {
  if (pointedMs === null) return null;
  return hourPlaceAt(pointedMs, window.fromMs, window.toMs) ?? pointedMs;
}

export function sectionTitle(t: UiTokens, title: string): NativeElement {
  return div()
    .flex_none()
    .text_size(TEXT_SIZE.titleXs)
    .font_semibold()
    .text_color(t.text)
    .child(title);
}

export function sectionHeading(): NativeElement {
  return h_flex()
    .w_full()
    .h(HEADING_H)
    .flex_none()
    .items_center()
    .gap(SPACE.s14)
    .overflow_hidden()
    .whitespace_nowrap();
}

/**
 * Words in a place that is kept when there is nothing to say. What `lines` of `width` do not hold
 * ends with "…", and the tooltip has it whole.
 */
export function sectionLine(
  t: UiTokens,
  id: string,
  text: string,
  width: number,
  look: {
    readonly strong?: boolean;
    readonly lines?: number;
    readonly tooltip?: string | null;
  } = {},
): NativeElement {
  const { strong = false, lines = 1, tooltip = null } = look;
  const shown = cutToLines(text, charsPerLine(width, TEXT_SIZE.body), lines);
  const tips = [...(shown === text ? [] : [text]), ...(tooltip === null ? [] : [tooltip])];
  let line = div()
    .id(id)
    .w_full()
    .min_w(SPACE.s0)
    .h(LINE_H * lines)
    .flex_none()
    .overflow_hidden()
    .text_size(TEXT_SIZE.body)
    .text_color(strong ? t.text : t.textMuted)
    .child(shown);
  if (tips.length > 0) line = line.tooltip(tips.join('\n'));
  return lines === 1 ? line.truncate() : line.whitespace_normal();
}

/** The words that stand in place of a chart. */
export function sectionPlate(
  t: UiTokens,
  id: string,
  text: string,
  height: number,
  more: readonly NativeElement[] = [],
): NativeElement {
  return h_flex()
    .id(id)
    .w_full()
    .h(height)
    .flex_none()
    .items_center()
    .justify_center()
    .gap(SPACE.s10)
    .bg(t.scrimSoft)
    .child(
      div()
        .min_w(SPACE.s0)
        .whitespace_normal()
        .text_center()
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .child(text),
    )
    .children([...more]);
}

/** The way to the switch, the same wherever a record is missing because it is off. */
export function settingsButton({
  context,
  onOpenData,
}: Pick<RecordSectionProps, 'context' | 'onOpenData'>): NativeElement {
  return renderButton(context, {
    id: 'planet-open-data',
    leadingIcon: ICONS.settings,
    label: 'Settings',
    tooltip: 'Open Settings, Data',
    size: 'sm',
    onPress: onOpenData,
  });
}

/** Why a chart has no line; `subject` begins the sentence, as in "Tokens are". */
export function whyNone(why: NoRecord, software: string, subject: string): string {
  switch (why) {
    case 'off':
      return 'The past of an agent needs “Read session records”.';
    case 'reading':
      return 'Reading the session record.';
    case 'drawing':
      return '';
    case 'failed':
      return 'The session record could not be read.';
    case 'coming':
      return 'No value yet. The first one comes with the next answer.';
    case 'empty':
      return 'No value up to the last reading.';
    case 'not-reported':
      return `${subject} not reported by ${software}.`;
  }
}

export function inkOf(t: UiTokens, style: LineStyle): Color & `#${string}` {
  return readableInk(style.color, t.canvasBg, INK_CONTRAST) as Color & `#${string}`;
}

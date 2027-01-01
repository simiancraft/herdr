/** Zones of the Activity page. Every row spans the page and has the height the page knows. */

import { h_flex, type ScrollHandle, v_flex } from 'gpui-base';
import { type Color, type Context, div, type NativeElement } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

/** Left and right of a tile's words. */
export const TILE_PAD_X = SPACE.s10;

export interface SinceZones {
  readonly t: UiTokens;
  readonly isStacked: boolean;
  readonly titleZone: NativeElement;
  readonly textZone: NativeElement;
  readonly rangeZone: NativeElement;
}

export interface TileZones {
  readonly t: UiTokens;
  readonly width: number;
  readonly height: number;
  readonly ruleColor: Color;
  readonly captionZone: NativeElement;
  readonly valueZone: NativeElement;
  readonly detailZone: NativeElement;
  readonly periodZone: NativeElement;
}

export interface EntryZones {
  readonly t: UiTokens;
  readonly timeWidth: number;
  readonly timeZone: NativeElement;
  readonly itemZone: NativeElement;
}

export interface HeadingZones {
  readonly isStacked: boolean;
  readonly titleZone: NativeElement;
  readonly actionZone: NativeElement | null;
}

/** The scrolling page; every way of scrolling is reported, so the rows near the screen follow. */
export function activityPageLayout(options: {
  readonly scroll: ScrollHandle | null;
  readonly rowZones: readonly NativeElement[];
  readonly onScrollActivity: (cx: Context) => void;
}): NativeElement {
  const { scroll, rowZones, onScrollActivity } = options;
  return v_flex()
    .id('activity-page')
    .w_full()
    .flex_1()
    .min_h(SPACE.s0)
    .child(scrollArea({ id: 'activity-scroll', handle: scroll, fill: true, itemZones: rowZones }))
    .on_scroll_wheel((_event, cx) => onScrollActivity(cx))
    .on_window_mouse_move((event, cx) => {
      if (event.pressed_button === 'left') onScrollActivity(cx);
    })
    .on_window_mouse_up('left', (_event, cx) => onScrollActivity(cx));
}

/** One row of the page between its side margins; `surface` puts it on the dark panel. */
export function activityRowLayout(
  t: UiTokens,
  options: {
    readonly height: number;
    readonly padX: number;
    readonly surfacePadX: number | null;
    readonly contentZone: NativeElement;
  },
): NativeElement {
  const { height, padX, surfacePadX, contentZone } = options;
  const row = v_flex().w_full().h(height).flex_none().px(padX);
  if (surfacePadX === null) return row.child(contentZone);
  return row.child(
    v_flex().size_full().bg(t.panelDenseBg).px(surfacePadX).justify_center().child(contentZone),
  );
}

export function sinceLayout(zones: SinceZones): NativeElement {
  const { t, isStacked, titleZone, textZone, rangeZone } = zones;
  const words = v_flex()
    .min_w(SPACE.s0)
    .gap(SPACE.s2)
    .child(titleZone.font_family(HEADING_FONT).text_size(TEXT_SIZE.title).text_color(t.text))
    .child(textZone.text_size(TEXT_SIZE.body).text_color(t.textMuted).whitespace_normal());
  if (isStacked) {
    return v_flex().size_full().justify_center().gap(SPACE.s6).child(words).child(rangeZone);
  }
  return h_flex()
    .size_full()
    .items_center()
    .justify_between()
    .gap(SPACE.s16)
    .child(words.flex_1())
    .child(rangeZone.flex_none());
}

export function tileLayout(zones: TileZones): NativeElement {
  const { t, width, height, ruleColor } = zones;
  return v_flex()
    .w(width)
    .h(height)
    .overflow_hidden()
    .child(div().w_full().h(RULE.strong).flex_none().bg(ruleColor))
    .child(
      v_flex()
        .w_full()
        .flex_1()
        .justify_center()
        .gap(SPACE.s3)
        .px(TILE_PAD_X)
        .child(zones.captionZone.text_size(TEXT_SIZE.compact).text_color(t.textMuted))
        .child(zones.valueZone)
        .child(
          zones.detailZone
            .w_full()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.text)
            .whitespace_normal(),
        )
        .child(
          zones.periodZone.w_full().text_size(TEXT_SIZE.caption).text_color(t.textDim).truncate(),
        ),
    );
}

/** Tiles in one line of four or two lines of two. */
export function tileGridLayout(
  tileZones: readonly NativeElement[],
  columns: number,
  gap: number,
): NativeElement {
  const grid = v_flex().w_full().gap(gap);
  for (let first = 0; first < tileZones.length; first += columns) {
    grid.child(
      h_flex()
        .w_full()
        .justify_between()
        .children(tileZones.slice(first, first + columns)),
    );
  }
  return grid;
}

export function headingLayout(zones: HeadingZones): NativeElement {
  const { isStacked, titleZone, actionZone } = zones;
  const row = isStacked
    ? v_flex().justify_center().gap(SPACE.s6)
    : h_flex().items_center().justify_between().gap(SPACE.s12);
  row.size_full().child(titleZone.min_w(SPACE.s0));
  return actionZone === null ? row : row.child(actionZone);
}

export function entryLayout(zones: EntryZones): NativeElement {
  const { t, timeWidth, timeZone, itemZone } = zones;
  return h_flex()
    .w_full()
    .items_center()
    .child(timeZone.w(timeWidth).flex_none().text_size(TEXT_SIZE.compact).text_color(t.textMuted))
    .child(div().flex_1().min_w(SPACE.s0).child(itemZone));
}

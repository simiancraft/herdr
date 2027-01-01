import { h_flex, Scrollbar, type ScrollHandle, v_flex } from 'gpui-base';
import { type Context, div, type Entity, type NativeElement } from 'gpui-kit';
import { placesOf } from '../../../model/agent-places.ts';
import { TILE_GAP, tileGrid, tileHeight } from '../../../model/agent-tiles.ts';
import { usageSummary } from '../../../model/format/usage.ts';
import { stretchInSight } from '../../../model/in-sight.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { FLOW_SLOT, RADIUS, SPACE } from '../../../ui/tokens.ts';
import { renderTile, type StripProps } from './agent-strip.ts';
import { endedTile } from './ended-place.ts';

interface TilesProps extends StripProps {
  /** Counts explicit sorts; a new number starts at the top. */
  revision: number;
  /** Counts visits; another order on a new one shows the selected agent, else the top. */
  visit: number;
  parts: {
    begin(): void;
    part(id: string, key: readonly unknown[], draw: () => NativeElement): NativeElement | Entity;
  };
  scroll: {
    readonly handle: ScrollHandle;
    /** The offset the host moves to after this drawing; null while it stands. */
    readonly coming: number | null;
    press(id: string): void;
    stack(id: string): ScrollHandle | undefined;
    watch(cx: Context): void;
    frame(input: {
      ids: readonly string[];
      columns: number;
      stride: number;
      gap: number;
      height: number;
      revision: number;
      visit: number;
      focused: string | null;
      selected: string | null;
      remembered: string | null;
    }): { start: number; end: number };
  };
}

const AREA_ID = 'agents-tile-rows';

/**
 * Every agent in one scrolling area. A native lazy list takes no handlers in its
 * rows, so each row stays a child of its fixed height and only those near the view
 * are filled: pictures and turning planets elsewhere cost nothing.
 */
export function renderAgentTiles(p: TilesProps): NativeElement | null {
  const places = placesOf(p.index);
  if (!places.length) return null;
  const peak = p.index.usage === 'off' ? undefined : usageSummary(p.index.orderedBodies);
  const { columns } = tileGrid(p.canvasWidth, p.canvasHeight);
  const height = tileHeight({
    width: p.canvasWidth,
    usageOff: p.index.usage === 'off',
    flow: p.flow ? FLOW_SLOT.card : 0,
  });
  const inset = p.canvasWidth < 306 ? SPACE.s8 : SPACE.s24;
  const width = Math.floor((p.canvasWidth - 2 * inset + TILE_GAP) / columns) - TILE_GAP;
  const selected = p.selection.kind === 'body' ? p.selection.bodyId : null;
  const current = p.focusedBodyId ?? selected ?? p.rememberedBodyId;
  const { start, end } = p.scroll.frame({
    ids: places.map((place) => place.id),
    columns,
    stride: height + TILE_GAP,
    gap: TILE_GAP,
    height: p.canvasHeight,
    revision: p.revision,
    visit: p.visit,
    focused: p.focusedBodyId,
    selected,
    remembered: p.rememberedBodyId,
  });
  const { coming } = p.scroll;
  p.parts.begin();
  const rows: NativeElement[] = [];
  const ahead: NativeElement[] = [];
  for (let row = 0; row * columns < places.length; row += 1) {
    const line = h_flex().flex_none().w_full().h(height).gap(TILE_GAP);
    if (row >= start && row < end) {
      const top = row * (height + TILE_GAP);
      const worlds =
        p.worlds?.within?.(stretchInSight(p.scroll.handle, top, top + height)) ?? p.worlds;
      line.children(
        places.slice(row * columns, (row + 1) * columns).map((place) => {
          const { id: placeId, body } = place;
          const tile = body
            ? renderTile(
                {
                  ...p,
                  worlds,
                  still: (id, key, draw) => p.parts.part(id, key, draw),
                  stackHandle: (id) => p.scroll.stack(id),
                  navigate: (id, inspect, cx) => {
                    p.scroll.press(placeId);
                    p.navigate(id, inspect, cx);
                  },
                },
                peak,
                body,
                placeId === current,
              )
            : endedTile(p.t, placeId, place.ended, height, placeId === current);
          return tile.flex_none().w(width);
        }),
      );
    }
    if (coming === null) {
      rows.push(line);
      continue;
    }
    rows.push(div().flex_none().w_full().h(height));
    if (row >= start && row < end)
      ahead.push(
        line
          .absolute()
          .left(SPACE.s0)
          .top(row * (height + TILE_GAP) - coming),
      );
  }
  const area = v_flex()
    .id('agents-tiles')
    .relative()
    .flex_1()
    .min_h(SPACE.s0)
    .on_size_change((_size, cx) => p.scroll.watch(cx))
    .on_scroll_wheel((_event, cx) => p.scroll.watch(cx))
    .on_window_mouse_move((event, cx) => {
      if (event.pressed_button === 'left') p.scroll.watch(cx);
    })
    .child(
      scrollArea({
        id: AREA_ID,
        fill: true,
        gap: TILE_GAP,
        scrollbar: 'hidden',
        handle: p.scroll.handle,
        itemZones: rows,
      }),
    );
  if (coming !== null) {
    area.child(
      div().id('agents-tiles-ahead').absolute().inset_0().overflow_hidden().children(ahead),
    );
  }
  return area
    .child(
      // The host colors the thumb after its own theme; on this dark sky it needs a track.
      div()
        .absolute()
        .top(SPACE.s0)
        .bottom(SPACE.s0)
        .right(SPACE.s4)
        .w(SPACE.s6)
        .rounded(RADIUS.dot)
        .bg(p.t.barTrack),
    )
    .child(Scrollbar.vertical(AREA_ID).mode('always').absolute().inset_0());
}

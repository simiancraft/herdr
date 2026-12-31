import { h_flex, Scrollbar, type ScrollHandle, v_flex } from 'gpui-base';
import { type Context, div, type Entity, type NativeElement } from 'gpui-kit';
import { TILE_GAP, tileGrid, tileHeight } from '../../../model/agent-tiles.ts';
import { usageSummary } from '../../../model/format/usage.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { FLOW_SLOT, RADIUS, SPACE } from '../../../ui/tokens.ts';
import { renderTile, type StripProps } from './agent-strip.ts';

interface TilesProps extends StripProps {
  /** Counts explicit sorts; a new number starts at the top. */
  revision: number;
  parts: {
    begin(): void;
    part(id: string, key: readonly unknown[], draw: () => NativeElement): NativeElement | Entity;
  };
  scroll: {
    readonly handle: ScrollHandle;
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
  const bodies = p.index.orderedBodies;
  if (!bodies.length) return null;
  const peak = p.index.usage === 'off' ? undefined : usageSummary(bodies);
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
    ids: bodies.map((body) => body.id),
    columns,
    stride: height + TILE_GAP,
    gap: TILE_GAP,
    height: p.canvasHeight,
    revision: p.revision,
    focused: p.focusedBodyId,
    selected,
    remembered: p.rememberedBodyId,
  });
  p.parts.begin();
  const rows: NativeElement[] = [];
  for (let row = 0; row * columns < bodies.length; row += 1) {
    const line = h_flex().flex_none().w_full().h(height).gap(TILE_GAP);
    if (row >= start && row < end)
      line.children(
        bodies.slice(row * columns, (row + 1) * columns).map((body) =>
          renderTile(
            {
              ...p,
              still: (id, key, draw) => p.parts.part(id, key, draw),
              stackHandle: (id) => p.scroll.stack(id),
              navigate: (id, inspect, cx) => {
                p.scroll.press(body.id);
                p.navigate(id, inspect, cx);
              },
            },
            peak,
            body,
            body.id === current,
          )
            .flex_none()
            .w(width),
        ),
      );
    rows.push(line);
  }
  return v_flex()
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
    )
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

import { h_flex, v_flex } from 'gpui-base';
import type { Context, MouseButtonEvent, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { stopEvent } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { READOUT_FONT } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { CONTROL, RULE, SPACE } from '../../ui/tokens.ts';

export const MAP_RAIL_W = 52;
export const RAIL_W = 232;
export const RAIL_NARROW_W = 196;
export const TOP_BAR_H = CONTROL.topBarH;
export const BOTTOM_BAR_H = CONTROL.bottomBarH;
const NARROW_BREAKPOINT_W = 960;
/** The least room of a page beside the full rail; with less, the rail folds to its marks. */
const PAGE_MIN_W = 320;
const CANVAS_MIN_W = 240;
/** The maps fold the rail earlier: they use all the room they get. */
const MAP_FULL_RAIL_MIN_W = 900;
/**
 * How much the header shows. `wide`: the names of all scans. `middle`: names only for up to two
 * scans side by side, otherwise marks. `short`: marks for any scans side by side. `tight`: every
 * scan is a mark, nothing keeps a place for what is not there, and what does not fit is left out.
 */
export type HeaderRoom = 'wide' | 'middle' | 'short' | 'tight';
/** The least window width of each, widest first. */
const HEADER_ROOMS: readonly (readonly [HeaderRoom, number])[] = [
  ['wide', 1200],
  ['middle', 700],
  ['short', 560],
];

interface CanvasBudget {
  narrowWindow: boolean;
  headerRoom: HeaderRoom;
  windowWidth: number;
  railWidth: number;
  inspectorWidth: number;
  canvasWidth: number;
  canvasHeight: number;
}

export function computeCanvasBudget(
  viewportWidth: number,
  viewportHeight: number,
  inspectorOpen: boolean,
  panelInspectorWidth: number,
  universe = false,
): CanvasBudget {
  const narrowWindow = viewportWidth < NARROW_BREAKPOINT_W;
  const headerRoom = HEADER_ROOMS.find(([, least]) => viewportWidth >= least)?.[0] ?? 'tight';
  const fullRailMinW = universe ? MAP_FULL_RAIL_MIN_W : RAIL_NARROW_W + PAGE_MIN_W;
  const railWidth =
    viewportWidth < fullRailMinW ? MAP_RAIL_W : narrowWindow ? RAIL_NARROW_W : RAIL_W;
  const inspectorWidth = inspectorOpen && !narrowWindow ? panelInspectorWidth : 0;
  const canvasWidth = Math.max(CANVAS_MIN_W, viewportWidth - railWidth - inspectorWidth);
  const canvasHeight = Math.max(240, viewportHeight - TOP_BAR_H - BOTTOM_BAR_H);
  return {
    windowWidth: viewportWidth,
    narrowWindow,
    headerRoom,
    railWidth,
    inspectorWidth,
    canvasWidth,
    canvasHeight,
  };
}

interface WorkspaceZones {
  t: UiTokens;
  narrowWindow: boolean;
  inspectorWidth: number;
  skyZone: NativeElement;
  topBarZone: NativeElement;
  railZone: NativeElement;
  /** Where the rail lies on the map: how far the map goes on under it. */
  widthUnderRail?: number;
  canvasZone: NativeElement;
  inspectorZone: NativeElement | null;
  actionNoticeZone: NativeElement | null;
  focusHintZone?: NativeElement | null;
  bottomBarZone: NativeElement;
  hudOverlayZone?: NativeElement | null;
  modalZone?: NativeElement | null;
  onInspectorMouseDown?: (event: MouseButtonEvent, cx: Context) => void;
}

/** Named-zone shell layout: sky backdrop, top bar, rail + canvas + inspector row, bottom bar. */
export function workspaceLayout(zones: WorkspaceZones): NativeElement {
  const { t, narrowWindow, inspectorWidth, inspectorZone } = zones;
  const workspace = h_flex().w_full().flex_1().min_h(SPACE.s0).items_stretch().relative();
  const canvas = v_flex().flex_1().min_w(SPACE.s0).h_full().child(zones.canvasZone);
  // What lies on the map is drawn after it.
  if (zones.widthUnderRail) workspace.child(canvas.ml(zones.widthUnderRail)).child(zones.railZone);
  else workspace.child(zones.railZone).child(canvas);
  const outerStack = v_flex()
    .relative()
    .size_full()
    .child(zones.topBarZone)
    .child(
      workspace.when(inspectorZone !== null, (el) =>
        inspectorZone
          ? el.child(
              narrowWindow
                ? div()
                    .id('narrow-inspector-overlay')
                    .absolute()
                    .top(SPACE.s0)
                    .bottom(SPACE.s0)
                    .right(SPACE.s0)
                    .w(inspectorWidth)
                    .max_w_full()
                    .bg(t.panelDenseBg)
                    .on_mouse_down('left', (e, cx) => {
                      zones.onInspectorMouseDown?.(e, cx);
                      cx.stop_propagation();
                    })
                    .on_mouse_down('right', stopEvent)
                    .on_mouse_down('middle', stopEvent)
                    .on_mouse_up('left', stopEvent)
                    .on_mouse_up('right', stopEvent)
                    .on_mouse_up('middle', stopEvent)
                    .on_click(stopEvent)
                    .on_scroll_wheel(stopEvent)
                    .child(inspectorZone)
                : inspectorZone,
            )
          : el,
      ),
    )
    .when(zones.actionNoticeZone !== null, (el) =>
      zones.actionNoticeZone ? el.child(zones.actionNoticeZone) : el,
    );
  if (zones.focusHintZone) {
    outerStack.child(zones.focusHintZone);
  }
  outerStack.child(zones.bottomBarZone);
  const root = div()
    .relative()
    .size_full()
    .overflow_hidden()
    .bg(t.canvasBg)
    .text_color(t.text)
    .font_family(READOUT_FONT)
    .border(RULE.hairline)
    .border_color(t.borderStrong)
    .child(zones.skyZone)
    .child(div().absolute().inset_0().bg(t.skyVignette))
    .child(outerStack);
  if (zones.hudOverlayZone) {
    root.child(zones.hudOverlayZone);
  }
  if (zones.modalZone) {
    root.child(zones.modalZone);
  }
  return root;
}

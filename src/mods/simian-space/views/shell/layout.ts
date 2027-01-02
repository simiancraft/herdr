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
const CANVAS_MIN_W = 240;
/** Below it the rail folds to its marks, on every screen alike: the maps use all the room they get. */
const FULL_RAIL_MIN_W = 900;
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

const PICTURE_MAX_H = 104;
/** With less, two galaxies are no longer told apart. */
const PICTURE_MIN_H = 56;
const PICTURE_SHARE = 0.115;

interface CanvasBudget {
  narrowWindow: boolean;
  headerRoom: HeaderRoom;
  windowWidth: number;
  windowHeight: number;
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
): CanvasBudget {
  const narrowWindow = viewportWidth < NARROW_BREAKPOINT_W;
  const headerRoom = HEADER_ROOMS.find(([, least]) => viewportWidth >= least)?.[0] ?? 'tight';
  const railWidth =
    viewportWidth < FULL_RAIL_MIN_W ? MAP_RAIL_W : narrowWindow ? RAIL_NARROW_W : RAIL_W;
  const inspectorWidth = inspectorOpen && !narrowWindow ? panelInspectorWidth : 0;
  const canvasWidth = Math.max(CANVAS_MIN_W, viewportWidth - railWidth - inspectorWidth);
  const canvasHeight = Math.max(240, viewportHeight - TOP_BAR_H - BOTTOM_BAR_H);
  return {
    windowWidth: viewportWidth,
    windowHeight: viewportHeight,
    narrowWindow,
    headerRoom,
    railWidth,
    inspectorWidth,
    canvasWidth,
    canvasHeight,
  };
}

/** The cards and the small map keep this distance to the edges of the rail. */
export function railPad(railWidth: number): number {
  return railWidth === MAP_RAIL_W ? SPACE.s4 : railWidth === RAIL_NARROW_W ? SPACE.s10 : SPACE.s12;
}

/** The place of the small map at the lower end of the rail, the same on every screen. */
export function smallMapRoom({
  railWidth,
  windowHeight,
}: Pick<CanvasBudget, 'railWidth' | 'windowHeight'>) {
  const isFolded = railWidth === MAP_RAIL_W;
  const pad = railPad(railWidth);
  const width = railWidth - 2 * pad - 2 * RULE.hairline;
  const height = isFolded ? width : miniPictureHeight(windowHeight);
  return {
    isFolded,
    size: { width, height },
    /** From the lower edge of the page to its upper end. */
    reach: height + (isFolded ? 0 : CONTROL.smallMapBarH) + 2 * RULE.hairline + pad,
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
  /** What the small map opened beside the rail, over the screen. */
  besideRailZone?: NativeElement | null;
  canvasZone: NativeElement;
  inspectorZone: NativeElement | null;
  actionNoticeZone: NativeElement | null;
  focusHintZone?: NativeElement | null;
  /** Where the line of hints begins, past the rail. */
  focusHintLeft?: number;
  bottomBarZone: NativeElement;
  hudOverlayZone?: NativeElement | null;
  modalZone?: NativeElement | null;
  onInspectorMouseDown?: (event: MouseButtonEvent, cx: Context) => void;
}

/** Named-zone shell layout: sky backdrop, top bar, rail + canvas + inspector row, bottom bar. */
export function workspaceLayout(zones: WorkspaceZones): NativeElement {
  const { t, narrowWindow, inspectorZone, focusHintZone } = zones;
  const workspace = h_flex().w_full().flex_1().min_h(SPACE.s0).items_stretch().relative();
  const canvas = v_flex().flex_1().min_w(SPACE.s0).h_full();
  const isOverPage = narrowWindow && inspectorZone !== null;
  // The line of hints takes its room from the page alone: the rail with the small map stays.
  // Pages take their height with flex_1, so the box around them is a column, too.
  if (focusHintZone)
    canvas
      .child(v_flex().w_full().flex_1().min_h(SPACE.s0).child(zones.canvasZone))
      .child(isOverPage ? div().h(CONTROL.focusHintH).flex_none() : focusHintZone);
  else canvas.child(zones.canvasZone);
  // What lies on the map is drawn after it.
  if (zones.widthUnderRail) workspace.child(canvas.ml(zones.widthUnderRail)).child(zones.railZone);
  else workspace.child(zones.railZone).child(canvas);
  const { besideRailZone } = zones;
  const outerStack = v_flex()
    .relative()
    .size_full()
    .child(zones.topBarZone)
    .child(
      workspace
        .when(inspectorZone !== null, (el) =>
          inspectorZone
            ? narrowWindow
              ? el.children(columnOver(zones, inspectorZone))
              : el.child(inspectorZone)
            : el,
        )
        .when(!!besideRailZone, (el) => (besideRailZone ? el.child(besideRailZone) : el)),
    )
    .when(zones.actionNoticeZone !== null, (el) =>
      zones.actionNoticeZone ? el.child(zones.actionNoticeZone) : el,
    );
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

/**
 * A column that lies on the page. It may cover the rail with the small map, too, so it goes down to
 * the lower edge, and the line of hints lies over its end.
 */
function columnOver(zones: WorkspaceZones, inspectorZone: NativeElement): NativeElement[] {
  const { t, focusHintZone } = zones;
  const column = div()
    .id('narrow-inspector-overlay')
    .absolute()
    .top(SPACE.s0)
    .bottom(SPACE.s0)
    .right(SPACE.s0)
    .w(zones.inspectorWidth)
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
    .child(inspectorZone);
  if (!focusHintZone) return [column];
  const line = div()
    .absolute()
    .left(zones.focusHintLeft ?? SPACE.s0)
    .right(SPACE.s0)
    .bottom(SPACE.s0)
    .child(focusHintZone);
  // As dark as the column above it, which has a ground of its own on this one.
  const end = div()
    .absolute()
    .left(SPACE.s0)
    .right(SPACE.s0)
    .bottom(SPACE.s0)
    .h(CONTROL.focusHintH)
    .bg(t.panelDenseBg);
  return [column.pb(CONTROL.focusHintH).child(end), line];
}

/** The height of the picture follows the window alone, so that it is the same on every screen. */
function miniPictureHeight(windowHeight: number): number {
  return Math.max(PICTURE_MIN_H, Math.min(PICTURE_MAX_H, Math.round(windowHeight * PICTURE_SHARE)));
}

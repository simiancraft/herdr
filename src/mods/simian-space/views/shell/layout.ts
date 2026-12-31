import { h_flex, v_flex } from 'gpui-base';
import type { Context, MouseButtonEvent, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { READOUT_FONT } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { CONTROL, RULE, SPACE } from '../../ui/tokens.ts';

export const RAIL_W = 232;
export const RAIL_NARROW_W = 196;
export const TOP_BAR_H = CONTROL.topBarH;
export const BOTTOM_BAR_H = CONTROL.bottomBarH;
const NARROW_BREAKPOINT_W = 960;
const SKY_ASPECT = 1456 / 816;

interface CanvasBudget {
  narrowWindow: boolean;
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
  const railWidth = narrowWindow ? RAIL_NARROW_W : RAIL_W;
  const inspectorWidth = inspectorOpen && !narrowWindow ? panelInspectorWidth : 0;
  const canvasWidth = Math.max(320, viewportWidth - railWidth - inspectorWidth);
  const canvasHeight = Math.max(240, viewportHeight - TOP_BAR_H - BOTTOM_BAR_H);
  return { narrowWindow, railWidth, inspectorWidth, canvasWidth, canvasHeight };
}

interface SkyCoverRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function computeSkyCover(viewportWidth: number, viewportHeight: number): SkyCoverRect {
  const width = Math.max(viewportWidth, Math.ceil(viewportHeight * SKY_ASPECT));
  const height = Math.max(viewportHeight, Math.ceil(viewportWidth / SKY_ASPECT));
  return {
    left: Math.round((viewportWidth - width) / 2),
    top: Math.round((viewportHeight - height) / 2),
    width,
    height,
  };
}

interface WorkspaceZones {
  t: UiTokens;
  narrowWindow: boolean;
  inspectorWidth: number;
  skyZone: NativeElement;
  topBarZone: NativeElement;
  railZone: NativeElement;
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
  const outerStack = v_flex()
    .relative()
    .size_full()
    .child(zones.topBarZone)
    .child(
      h_flex()
        .w_full()
        .flex_1()
        .min_h(SPACE.s0)
        .items_stretch()
        .relative()
        .child(zones.railZone)
        .child(v_flex().flex_1().min_w(SPACE.s0).h_full().child(zones.canvasZone))
        .when(inspectorZone !== null, (el) =>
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
                      .bg(t.panelDenseBg)
                      .on_mouse_down('left', (e, cx) => {
                        zones.onInspectorMouseDown?.(e, cx);
                        cx.stop_propagation();
                      })
                      .on_mouse_down('right', stopPointer)
                      .on_mouse_down('middle', stopPointer)
                      .on_mouse_up('left', stopPointer)
                      .on_mouse_up('right', stopPointer)
                      .on_mouse_up('middle', stopPointer)
                      .on_click(stopPointer)
                      .on_scroll_wheel(stopPointer)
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

function stopPointer(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}

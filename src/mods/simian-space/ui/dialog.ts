/**
 * Domain-free modal dialog chrome primitive: full-viewport translucent veil,
 * centered square plate, balanced title strip with dedicated close button,
 * pointer containment, and scrollable body slot.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { displayTitle } from './display-title.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, RULE, SPACE } from './tokens.ts';

const DIALOG_TITLE_HEIGHT = 12;
const DIALOG_TITLE_MIN_HEIGHT = 9;
const DIALOG_TITLE_MAX_RATIO = 19;

export interface DialogOptions {
  readonly id: string;
  readonly title: string;
  readonly closeId: string;
  readonly closeIcon: string;
  readonly closeLabel: string;
  readonly closeFocused?: boolean | undefined;
  readonly width: number;
  readonly maxBodyHeight?: number | undefined;
  readonly bodyZone: NativeElement;
  readonly onClose: (cx: Context) => void;
}

/**
 * Renders a centered modal dialog above the active viewport.
 * Backdrop clicks and the header close button call `onClose`; all pointer and
 * scroll events are contained so the underlying scene cannot be interacted with.
 */
export function dialog(t: UiTokens, options: DialogOptions): NativeElement {
  const closeButton = renderDialogCloseButton(t, options);
  const titleLaneW = Math.max(SPACE.s0, options.width - CONTROL.dialogCloseSize * 2 - SPACE.s16);
  const titleHeight = Math.min(
    DIALOG_TITLE_HEIGHT,
    Math.max(DIALOG_TITLE_MIN_HEIGHT, Math.floor(titleLaneW / DIALOG_TITLE_MAX_RATIO)),
  );
  const titleStrip = h_flex()
    .w_full()
    .h(CONTROL.dialogTitleH)
    .flex_none()
    .px(SPACE.s4)
    .items_center()
    .justify_between()
    .border_b(RULE.hairline)
    .border_color(t.hairline)
    .child(div().w(CONTROL.dialogCloseSize).h(CONTROL.dialogCloseSize).flex_none())
    .child(
      div()
        .flex_1()
        .min_w(SPACE.s0)
        .flex()
        .items_center()
        .justify_center()
        .overflow_hidden()
        .child(displayTitle(options.title, titleHeight, t.text)),
    )
    .child(closeButton);

  const bodyContainer = v_flex().w_full().min_h(SPACE.s0);
  if (options.maxBodyHeight !== undefined) {
    bodyContainer.max_h(options.maxBodyHeight).overflow_y_scrollbar();
  }
  bodyContainer.child(options.bodyZone);

  const plate = v_flex()
    .id(options.id)
    .role('dialog')
    .w(options.width)
    .bg(t.dialogPlate)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .overflow_hidden()
    .on_mouse_down('left', stopPointer)
    .on_mouse_down('right', stopPointer)
    .on_mouse_down('middle', stopPointer)
    .on_mouse_up('left', stopPointer)
    .on_mouse_up('right', stopPointer)
    .on_mouse_up('middle', stopPointer)
    .on_click(stopPointer)
    .on_scroll_wheel(stopPointer)
    .child(titleStrip)
    .child(bodyContainer);

  const backdrop = div()
    .id(`${options.id}-backdrop`)
    .absolute()
    .inset_0()
    .bg(t.dialogVeil)
    .flex()
    .items_center()
    .justify_center()
    .p(SPACE.s16)
    .on_mouse_down('right', stopPointer)
    .on_mouse_down('middle', stopPointer)
    .on_mouse_up('right', stopPointer)
    .on_mouse_up('middle', stopPointer)
    .on_scroll_wheel(stopPointer);

  return onPressClick(backdrop, `${options.id}-backdrop`, (_event, cx) => options.onClose(cx), {
    stopMouseDown: true,
    onMouseUp: stopPointer,
  }).child(plate);
}

function renderDialogCloseButton(t: UiTokens, options: DialogOptions): NativeElement {
  const el = h_flex()
    .id(options.closeId)
    .w(CONTROL.dialogCloseSize)
    .h(CONTROL.dialogCloseSize)
    .flex_none()
    .items_center()
    .justify_center()
    .text_color(t.textMuted)
    .cursor_pointer()
    .tooltip(options.closeLabel)
    .hover((s) => s.bg(t.hoverBg).text_color(t.text))
    .active((s) => s.bg(t.pressBg));

  onPressClick(el, options.closeId, (_event, cx) => options.onClose(cx), {
    stopMouseDown: true,
  }).child(svg(options.closeIcon).size(ICON_SIZE.sm).flex_none());

  return applyKeyboardFocusMark(el, t, options.closeFocused === true, 'button');
}

function stopPointer(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}

import { HEADING_FONT } from './tokens.ts';
/**
 * Domain-free modal dialog chrome primitive: full-viewport translucent veil,
 * centered square plate, balanced title strip with dedicated close button,
 * pointer containment, and scrollable body slot.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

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
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.title)
        .font_semibold()
        .text_color(t.text)
        .truncate()
        .child(options.title),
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

  return div()
    .id(`${options.id}-backdrop`)
    .absolute()
    .inset_0()
    .bg(t.dialogVeil)
    .flex()
    .items_center()
    .justify_center()
    .p(SPACE.s16)
    .on_mouse_down('left', stopPointer)
    .on_mouse_down('right', stopPointer)
    .on_mouse_down('middle', stopPointer)
    .on_mouse_up('left', stopPointer)
    .on_mouse_up('right', stopPointer)
    .on_mouse_up('middle', stopPointer)
    .on_scroll_wheel(stopPointer)
    .on_click((_event, cx) => {
      cx.stop_propagation();
      options.onClose(cx);
    })
    .child(plate);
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
    .active((s) => s.bg(t.pressBg))
    .on_mouse_down('left', stopPointer)
    .on_click((_event, cx) => {
      cx.stop_propagation();
      options.onClose(cx);
    })
    .child(svg(options.closeIcon).size(ICON_SIZE.sm).flex_none());

  return applyKeyboardFocusMark(el, t, options.closeFocused === true, 'button');
}

function stopPointer(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}

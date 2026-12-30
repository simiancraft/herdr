/** Shared Inspector header bar and full panel frame builder. */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { INSPECTOR_BODY_PAD, INSPECTOR_BORDER_L, INSPECTOR_W } from '../../../model/geometry.ts';
import { CONTROL, ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { inspectorShellLayout } from '../layout.ts';
import type { InspectorProps } from '../types.ts';

export function inspectorHeader(
  props: InspectorProps,
  title: string | NativeElement,
  subtitle: string | NativeElement,
): NativeElement {
  const { t, handlers } = props;
  const titleZone =
    typeof title === 'string'
      ? div().text_size(TEXT_SIZE.title).font_semibold().text_color(t.text).truncate().child(title)
      : title;
  const subtitleZone =
    typeof subtitle === 'string'
      ? div().text_size(TEXT_SIZE.body).text_color(t.textDim).truncate().child(subtitle)
      : subtitle;

  return h_flex()
    .w_full()
    .h(CONTROL.headerH)
    .flex_none()
    .px(SPACE.s16)
    .items_center()
    .justify_between()
    .gap(SPACE.s10)
    .child(v_flex().flex_1().min_w(SPACE.s0).gap(SPACE.s3).child(titleZone).child(subtitleZone))
    .child(
      h_flex()
        .id('inspector-close')
        .w(CONTROL.iconButtonSize)
        .h(CONTROL.iconButtonSize)
        .items_center()
        .justify_center()
        .cursor_pointer()
        .tooltip('Close inspector (Esc)')
        .hover((s) => s.bg(t.hoverBg))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onCloseInspector(cx);
        })
        .child(svg(ICONS.close).size(ICON_SIZE.md).flex_none().text_color(t.textMuted)),
    );
}

export function inspectorFrame(
  props: InspectorProps,
  title: string | NativeElement,
  subtitle: string | NativeElement,
  bodyZones: NativeElement[],
  footerZone?: NativeElement,
  options?: { bodyGap?: number },
): NativeElement {
  return inspectorShellLayout({
    t: props.t,
    width: INSPECTOR_W,
    borderLeft: INSPECTOR_BORDER_L,
    bodyPadding: INSPECTOR_BODY_PAD,
    headerZone: inspectorHeader(props, title, subtitle),
    bodyZones,
    footerZone,
    scrollHandle: props.inspectorScrollHandle ?? null,
    bodyGap: options?.bodyGap ?? SPACE.s14,
  });
}

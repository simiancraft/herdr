/** Pure named-zone shell layout for the Inspector panel. */

import type { ScrollHandle } from 'gpui-base';
import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { scrollArea } from '../../ui/scroll-area.ts';
import { separator } from '../../ui/separator.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { SPACE } from '../../ui/tokens.ts';

export interface InspectorShellLayoutZones {
  t: UiTokens;
  width: number;
  borderLeft: number;
  bodyPadding: number;
  headerZone: NativeElement;
  bodyZones: NativeElement[];
  footerZone: NativeElement | undefined;
  scrollHandle: ScrollHandle | null;
  bodyGap: number;
}

/** Arranges the pinned inspector header, scrollable body, and optional pinned footer. */
export function inspectorShellLayout(zones: InspectorShellLayoutZones): NativeElement {
  const {
    t,
    width,
    borderLeft,
    bodyPadding,
    headerZone,
    bodyZones,
    footerZone,
    scrollHandle,
    bodyGap,
  } = zones;
  return v_flex()
    .w(width)
    .h_full()
    .flex_none()
    .bg(t.panelDenseBg)
    .border_l(borderLeft)
    .border_color(t.hairline)
    .child(headerZone)
    .child(separator(t))
    .child(
      scrollArea({
        id: 'inspector-body-scroll',
        fill: true,
        handle: scrollHandle,
        padding: bodyPadding,
        gap: bodyGap,
        itemZones: bodyZones,
      }),
    )
    .when(footerZone !== undefined, (el) =>
      el.child(separator(t)).child(
        div()
          .w_full()
          .p(SPACE.s12)
          .bg(t.panelBg)
          .child(footerZone ?? div()),
      ),
    );
}

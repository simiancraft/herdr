/** Pure named-zone shell layouts for the Inspector panel. */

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

export interface InspectorPinnedQueueLayoutZones {
  t: UiTokens;
  width: number;
  borderLeft: number;
  headerZone: NativeElement;
  summaryZone: NativeElement | null;
  searchZone: NativeElement;
  queueZone: NativeElement;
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
  return buildInspectorOuterFrame(t, width, borderLeft, headerZone)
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

/** Arranges the pinned inspector header, optional summary, search bar, and primary queue viewport. */
export function inspectorPinnedQueueLayout(zones: InspectorPinnedQueueLayoutZones): NativeElement {
  const { t, width, borderLeft, headerZone, summaryZone, searchZone, queueZone } = zones;
  return buildInspectorOuterFrame(t, width, borderLeft, headerZone)
    .when(summaryZone !== null, (el) =>
      summaryZone !== null ? el.child(summaryZone).child(separator(t)) : el,
    )
    .child(searchZone)
    .child(separator(t))
    .child(queueZone);
}

function buildInspectorOuterFrame(
  t: UiTokens,
  width: number,
  borderLeft: number,
  headerZone: NativeElement,
): NativeElement {
  return v_flex()
    .w(width)
    .max_w_full()
    .h_full()
    .flex_none()
    .bg(t.panelDenseBg)
    .border_l(borderLeft)
    .border_color(t.hairline)
    .child(headerZone)
    .child(separator(t));
}

/**
 * Named-zone layout for the Debug screen.
 * Pure zone arrangement only: no domain state or branching beyond optional notice/FPS zones.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { SPACE, type UiTokens } from '../../ui/tokens.ts';

/** Right-side padding reserved so top rows clear the floating native FPS HUD. */
export const FPS_HUD_CLEARANCE_PX = 185;

export interface DebugScreenLayoutZones {
  readonly t: UiTokens;
  readonly headerZone: NativeElement;
  readonly errorZone: NativeElement | null;
  readonly controlsZone: NativeElement;
  readonly contentZone: NativeElement;
  readonly fpsMonitorZone: NativeElement | null;
}

/** Arranges the Debug screen zones inside a scrollable column with an optional floating FPS HUD. */
export function debugScreenLayout(zones: DebugScreenLayoutZones): NativeElement {
  return v_flex()
    .id('debug-screen-root')
    .relative()
    .size_full()
    .child(
      v_flex()
        .id('debug-screen-scroll')
        .flex_1()
        .min_h(SPACE.s0)
        .overflow_y_scrollbar()
        .p(SPACE.s14)
        .gap(SPACE.s12)
        .child(zones.headerZone)
        .when(zones.errorZone !== null, (el) => (zones.errorZone ? el.child(zones.errorZone) : el))
        .child(zones.controlsZone)
        .child(zones.contentZone),
    )
    .when(zones.fpsMonitorZone !== null, (el) =>
      zones.fpsMonitorZone ? el.child(zones.fpsMonitorZone) : el,
    );
}

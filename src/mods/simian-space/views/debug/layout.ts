/**
 * Named-zone layout for the Debug screen.
 * Pure zone arrangement only: no domain state or branching beyond optional notice and FPS zones.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { scrollArea } from '../../ui/scroll-area.ts';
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
  const scrollItems = [
    zones.headerZone,
    zones.errorZone,
    zones.controlsZone,
    zones.contentZone,
  ].filter((zone): zone is NativeElement => zone !== null);

  return v_flex()
    .id('debug-screen-root')
    .relative()
    .size_full()
    .child(
      scrollArea({
        id: 'debug-screen-scroll',
        fill: true,
        padding: SPACE.s14,
        gap: SPACE.s12,
        itemZones: scrollItems,
      }),
    )
    .when(zones.fpsMonitorZone !== null, (el) =>
      zones.fpsMonitorZone ? el.child(zones.fpsMonitorZone) : el,
    );
}

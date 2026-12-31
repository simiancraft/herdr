/**
 * Named-zone layout for the Components catalogue screen.
 * Pure zone arrangement only: zero `model/` imports and zero domain branching.
 */

import { type ScrollHandle, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { scrollArea } from '../../ui/scroll-area.ts';
import { SPACE } from '../../ui/tokens.ts';

export interface ComponentsScreenLayoutZones {
  readonly headerZone: NativeElement;
  readonly controlsZone: NativeElement | null;
  readonly jumpBarZone: NativeElement | null;
  readonly paginationZone: NativeElement | null;
  readonly entriesZone: NativeElement;
  readonly scrollHandle?: ScrollHandle | null | undefined;
}

/** Arranges the Components screen zones inside a scrollable column. */
export function componentsScreenLayout(zones: ComponentsScreenLayoutZones): NativeElement {
  const scrollItems = [
    zones.headerZone,
    zones.controlsZone,
    zones.paginationZone,
    zones.jumpBarZone,
    zones.entriesZone,
  ].filter((zone): zone is NativeElement => zone !== null);

  return v_flex()
    .id('components-screen-root')
    .relative()
    .size_full()
    .child(
      scrollArea({
        id: 'components-screen-scroll',
        handle: zones.scrollHandle,
        fill: true,
        padding: SPACE.s14,
        gap: SPACE.s12,
        itemZones: scrollItems,
      }),
    );
}

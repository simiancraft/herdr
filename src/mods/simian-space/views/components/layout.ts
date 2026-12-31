/**
 * Named-zone layout for the Components catalogue screen.
 * Pure zone arrangement only: zero `model/` imports and zero domain branching.
 */

import { type ScrollHandle, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { scrollArea } from '../../ui/scroll-area.ts';
import { SPACE } from '../../ui/tokens.ts';

export interface ComponentsScreenLayoutZones {
  readonly headerZone: NativeElement;
  readonly controlsZone: NativeElement | null;
  readonly jumpBarZone: NativeElement | null;
  readonly paginationZone: NativeElement | null;
  readonly entriesZone: NativeElement;
  readonly scrollHandle?: ScrollHandle | null | undefined;
  readonly onViewportSizeChange?:
    | ((size: { width: number; height: number }, cx: Context) => void)
    | undefined;
  readonly onScrollActivity?: ((cx: Context) => void) | undefined;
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

  const root = v_flex()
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

  if (zones.onViewportSizeChange !== undefined) {
    const onViewportSizeChange = zones.onViewportSizeChange;
    root.on_size_change((size, cx) => {
      onViewportSizeChange(size, cx);
    });
  }
  if (zones.onScrollActivity !== undefined) {
    const onScrollActivity = zones.onScrollActivity;
    root
      .on_scroll_wheel((_ev, cx) => {
        onScrollActivity(cx);
      })
      .on_window_mouse_move((ev, cx) => {
        if (ev.pressed_button === 'left') {
          onScrollActivity(cx);
        }
      })
      .on_window_mouse_up('left', (_ev, cx) => {
        onScrollActivity(cx);
      });
  }

  return root;
}

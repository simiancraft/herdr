import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { scrollArea } from '../../ui/scroll-area.ts';
import { RULE, SPACE, type UiTokens } from '../../ui/tokens.ts';

export type { UniverseViewHandlers } from './types.ts';
export interface UniverseSceneZones {
  titleZone: NativeElement;
  detailZone: NativeElement;
  contentZones: NativeElement[];
}

/** Shared scrollable gallery layout for Universe and Galaxy scale scenes. */
export function universeScene(t: UiTokens, zones: UniverseSceneZones): NativeElement {
  return scrollArea({
    fill: true,
    padding: { x: SPACE.s20, y: SPACE.s18 },
    gap: SPACE.s12,
    itemZones: [
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .pb(SPACE.s9)
        .gap(SPACE.s10)
        .border_b(RULE.hairline)
        .border_color(t.hairline)
        .child(zones.titleZone)
        .child(zones.detailZone),
      h_flex()
        .w_full()
        .flex_wrap()
        .flex_grow(1)
        .flex_shrink(0)
        .justify_center()
        .items_center()
        .gap(SPACE.s16)
        .children(zones.contentZones),
    ],
  });
}

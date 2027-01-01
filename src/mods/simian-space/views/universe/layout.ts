import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { scrollArea } from '../../ui/scroll-area.ts';
import { RULE, SPACE, type UiTokens } from '../../ui/tokens.ts';

export interface UniverseSceneZones {
  titleZone: NativeElement;
  detailZone: NativeElement;
  contentZones: NativeElement[];
}

export const SCENE_PAD_X = SPACE.s20;
/** Between the cards of a row. */
export const SCENE_GAP = SPACE.s16;

/** Shared scrollable gallery layout for Universe and Galaxy scale scenes. */
export function universeScene(t: UiTokens, zones: UniverseSceneZones): NativeElement {
  return scrollArea({
    id: 'universe-scene-scroll',
    fill: true,
    padding: { x: SCENE_PAD_X, y: SPACE.s18 },
    gap: SPACE.s12,
    itemZones: [
      // In a narrow window, what does not fit beside the title stands below it.
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .flex_wrap()
        .pb(SPACE.s9)
        .gap_x(SPACE.s10)
        .gap_y(SPACE.s4)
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
        // The rows stand in the middle; the cards of a row begin at one height.
        .content_center()
        .items_start()
        .gap(SCENE_GAP)
        .children(zones.contentZones),
    ],
  });
}

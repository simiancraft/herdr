import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { panel } from '../../ui/panel.ts';
import { SPACE, type UiTokens } from '../../ui/tokens.ts';

export interface EventsTabLayoutProps {
  t: UiTokens;
  compact: boolean;
  headerZone: NativeElement;
  noteZone: NativeElement;
  filterZone: NativeElement;
  listZone: NativeElement;
  /** The list takes the height that is left and scrolls in it. */
  listFills: boolean;
}

/** The switch between the two views of Events, over the chosen one. */
export function eventsScreenLayout(zones: {
  readonly t: UiTokens;
  readonly switchHeight: number;
  readonly switchZones: readonly NativeElement[];
  readonly viewZone: NativeElement;
}): NativeElement {
  const { t, switchHeight, switchZones, viewZone } = zones;
  const bar = h_flex()
    .w_full()
    .flex_none()
    .items_center()
    .gap(SPACE.s3)
    .px(SPACE.s6)
    .h(switchHeight)
    .bg(t.scrimSoft)
    .children(switchZones);
  return v_flex().size_full().min_h(SPACE.s0).child(bar).child(viewZone);
}

/** Arranges the Events screen header, scope note, filter chips, and list surface. */
export function eventsTabLayout(props: EventsTabLayoutProps): NativeElement {
  const { t, compact, headerZone, noteZone, filterZone, listZone, listFills } = props;
  return v_flex()
    .w_full()
    .flex_1()
    .min_h(SPACE.s0)
    .px(compact ? SPACE.s14 : SPACE.s24)
    .py(SPACE.s20)
    .gap(SPACE.s12)
    .child(headerZone)
    .child(noteZone)
    .child(filterZone)
    .child(
      panel(t, {
        surface: 'dense',
        padding: 'none',
        gap: 'none',
        fill: listFills,
        contentZone: listZone,
      }),
    );
}

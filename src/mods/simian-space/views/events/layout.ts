import { v_flex } from 'gpui-base';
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
}

/** Arranges the Events screen header, scope note, filter chips, and list surface. */
export function eventsTabLayout(props: EventsTabLayoutProps): NativeElement {
  const { t, compact, headerZone, noteZone, filterZone, listZone } = props;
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
    .child(panel(t, { surface: 'dense', padding: 'none', gap: 'none', contentZone: listZone }));
}

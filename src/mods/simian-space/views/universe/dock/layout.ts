import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { SPACE } from '../../../ui/tokens.ts';

/** Three lists beside each other need this: names and an age on one line, about 200 px each. */
const BESIDE_MIN_W = 3 * 200 + 2 * SPACE.s14;

interface DemoDockZones {
  /** Width of the whole dock. */
  width: number;
  exchangesZone: NativeElement;
  assignmentsZone: NativeElement;
  workstationsZone: NativeElement;
}

/**
 * Pure named-zone layout for the system dock: recent exchanges, linked assignments, and
 * workstations side by side, or one below the other where they have no room.
 */
export function demoDockLayout(zones: DemoDockZones): NativeElement {
  if (zones.width < BESIDE_MIN_W) {
    const lists = [zones.exchangesZone, zones.assignmentsZone, zones.workstationsZone];
    return v_flex()
      .w_full()
      .gap(SPACE.s18)
      .children(lists.map((list) => list.w_full().flex_none()));
  }
  return h_flex()
    .w_full()
    .items_start()
    .gap(SPACE.s14)
    .child(zones.exchangesZone)
    .child(zones.assignmentsZone)
    .child(zones.workstationsZone);
}

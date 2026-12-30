import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { SPACE } from '../../ui/tokens.ts';

interface DemoDockZones {
  exchangesZone: NativeElement;
  assignmentsZone: NativeElement;
  workstationsZone: NativeElement;
}

/**
 * Pure named-zone layout for the three-column system demo dock:
 * recent exchanges, linked assignments, and workstations side by side.
 */
export function demoDockLayout(zones: DemoDockZones): NativeElement {
  return h_flex()
    .w_full()
    .items_start()
    .gap(SPACE.s14)
    .child(zones.exchangesZone)
    .child(zones.assignmentsZone)
    .child(zones.workstationsZone);
}

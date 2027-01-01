/** What a caller puts into one place of a component: an element, a text, a list of both, or nothing. */

import type { NativeElement } from 'gpui-kit';

export type ZoneContent =
  | NativeElement
  | string
  | readonly (NativeElement | string | null | undefined)[]
  | null
  | undefined;

/** The same content as a list, without the empty places. */
export function normalizeZone(zone: ZoneContent): Array<NativeElement | string> {
  if (zone === null || zone === undefined) return [];
  return Array.isArray(zone)
    ? zone.filter((item): item is NativeElement | string => item !== null && item !== undefined)
    : [zone as NativeElement | string];
}

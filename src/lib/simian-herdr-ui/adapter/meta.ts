/**
 * WeakMap-backed semantic metadata registry for rendered GPUI part elements.
 *
 * Keeps WAI-ARIA role, state, attribute, tab-stop, and slot provenance attached
 * to rendered element objects without calling unknown methods on the host's
 * native element prototype, and releases entries automatically upon garbage collection.
 */

import type { Role as GpuiRole } from 'gpui-kit';
import type { AttrMap } from '../define-primitive.ts';
import type { FocusMode, HandledKey, KitRole } from '../roles.ts';
import type { SkinStateKey } from '../skins/contract.ts';

export interface RenderedPartMeta {
  readonly component: string;
  readonly instanceId: string;
  readonly slot: string;
  readonly dataSlot: string;
  readonly domId: string;
  readonly key: string;
  readonly role: KitRole | undefined;
  readonly gpuiRole: GpuiRole | null;
  readonly focusMode: FocusMode | undefined;
  readonly tabIndex: number | null;
  readonly tabStop: boolean;
  readonly focused: boolean;
  readonly disabled: boolean;
  readonly attrs: AttrMap;
  readonly state: Readonly<Record<string, unknown>>;
  readonly skinStates: readonly SkinStateKey[];
  readonly handledKeys: readonly HandledKey[];
}

const PART_META_MAP = new WeakMap<object, RenderedPartMeta>();
let partMetaTrackingEnabled = false;

/**
 * Enables semantic part metadata retention on rendered elements (used by the
 * headless tree driver and WAI-ARIA pattern inspector in tests).
 */
export function enablePartMetaTracking(enabled = true): void {
  partMetaTrackingEnabled = enabled;
}

/**
 * Reports whether semantic part metadata retention is currently active.
 */
export function isPartMetaTrackingEnabled(): boolean {
  return partMetaTrackingEnabled;
}

/**
 * Associates semantic part metadata with a constructed host element.
 */
export function attachPartMeta(element: object, meta: RenderedPartMeta): void {
  PART_META_MAP.set(element, meta);
}

/**
 * Reads semantic part metadata previously attached to a constructed host element.
 */
export function getPartMeta(element: unknown): RenderedPartMeta | undefined {
  if (typeof element !== 'object' || element === null) {
    return undefined;
  }
  return PART_META_MAP.get(element);
}

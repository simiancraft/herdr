/**
 * Canonical catalogue of every component registered in `simian-herdr-ui`
 * together with its kitchen-sink scenes.
 *
 * Read by the Debug screen's Components kitchen sink and enforced by
 * `tests/lib/simian-herdr-ui/structure.test.ts` so no component folder can
 * exist without a catalogue entry and rendered scenes.
 */

import { ACCORDION_CATALOGUE_ENTRY } from './components/accordion/scene.ts';
import { BUTTON_CATALOGUE_ENTRY } from './components/button/scene.ts';
import type { KitCatalogueEntry } from './components/scene-types.ts';
import { SWITCH_CATALOGUE_ENTRY } from './components/switch/scene.ts';

export const KIT_CATALOGUE: readonly KitCatalogueEntry[] = [
  BUTTON_CATALOGUE_ENTRY,
  SWITCH_CATALOGUE_ENTRY,
  ACCORDION_CATALOGUE_ENTRY,
];

export const KIT_CATALOGUE_BY_ID: ReadonlyMap<string, KitCatalogueEntry> = new Map(
  KIT_CATALOGUE.map((entry) => [entry.id, entry]),
);

/** The file that keeps the looks of all factories, `looks.json`: written, and read with care. */

import {
  EMPTY_FACTORY_LOOKS,
  FACTORY_LOOKS_VERSION,
  type FactoryColorId,
  type FactoryLookRecord,
  type FactoryLooksDoc,
  type FactoryPictureChoice,
  isOwnedFactoryPictureFile,
  isValidColorId,
  isValidSkySlot,
} from './looks.ts';

/** True when `raw` is absent or parses cleanly as a `version: 1` `looks.json` document. */
export function looksReadable(raw: string | null): boolean {
  if (raw === null) return true;
  return parseFactoryLooks(raw) !== null;
}

/** Parses `looks.json`, returning `EMPTY_FACTORY_LOOKS` when absent or damaged. */
export function readFactoryLooks(raw: string | null): FactoryLooksDoc {
  if (raw === null) return EMPTY_FACTORY_LOOKS;
  return parseFactoryLooks(raw) ?? EMPTY_FACTORY_LOOKS;
}

/** Serializes a `FactoryLooksDoc` deterministically for `data/simian-space/looks.json`. */
export function serializeFactoryLooks(doc: FactoryLooksDoc): string {
  const pairs: [string, unknown][] = [];
  for (const [id, entry] of doc.entries) {
    const wire: [string, unknown][] = [
      ['assignedColor', entry.assignedColor],
      ['assignedSky', entry.assignedSky],
    ];
    if (entry.chosenColor !== undefined) {
      wire.push(['chosenColor', entry.chosenColor]);
      if (entry.chosenColorSky !== undefined) {
        wire.push(['chosenColorSky', entry.chosenColorSky]);
      }
    }
    if (entry.chosenPicture !== undefined) {
      wire.push([
        'chosenPicture',
        entry.chosenPicture.kind === 'sky'
          ? { kind: 'sky', slot: entry.chosenPicture.slot }
          : { kind: 'file', file: entry.chosenPicture.file },
      ]);
    }
    pairs.push([id, Object.fromEntries(wire)]);
  }
  return JSON.stringify(
    { version: FACTORY_LOOKS_VERSION, factories: Object.fromEntries(pairs) },
    null,
    2,
  );
}

function parsePictureChoice(raw: unknown): FactoryPictureChoice | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'sky') {
    return isValidSkySlot(obj.slot) ? { kind: 'sky', slot: obj.slot } : null;
  }
  if (obj.kind === 'file') {
    return typeof obj.file === 'string' && isOwnedFactoryPictureFile(obj.file)
      ? { kind: 'file', file: obj.file }
      : null;
  }
  return null;
}

function parseFactoryLooks(raw: string): FactoryLooksDoc | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const root = parsed as Record<string, unknown>;
    if (root.version !== FACTORY_LOOKS_VERSION) return null;
    if (!root.factories || typeof root.factories !== 'object' || Array.isArray(root.factories)) {
      return null;
    }
    const entries = new Map<string, FactoryLookRecord>();
    for (const [id, item] of Object.entries(root.factories as Record<string, unknown>)) {
      if (id.trim().length === 0 || !item || typeof item !== 'object' || Array.isArray(item)) {
        return null;
      }
      const rec = item as Record<string, unknown>;
      if (!(isValidColorId(rec.assignedColor) && isValidSkySlot(rec.assignedSky))) {
        return null;
      }
      let chosenColor: FactoryColorId | undefined;
      let chosenColorSky: number | undefined;
      if (rec.chosenColor !== undefined) {
        if (!isValidColorId(rec.chosenColor)) return null;
        chosenColor = rec.chosenColor;
        if (rec.chosenColorSky !== undefined) {
          if (!isValidSkySlot(rec.chosenColorSky)) return null;
          chosenColorSky = rec.chosenColorSky;
        }
      }
      let chosenPicture: FactoryPictureChoice | undefined;
      if (rec.chosenPicture !== undefined) {
        const choice = parsePictureChoice(rec.chosenPicture);
        if (choice === null) return null;
        chosenPicture = choice;
      }
      entries.set(id, {
        assignedColor: rec.assignedColor,
        assignedSky: rec.assignedSky,
        ...(chosenColor !== undefined ? { chosenColor } : {}),
        ...(chosenColorSky !== undefined ? { chosenColorSky } : {}),
        ...(chosenPicture !== undefined ? { chosenPicture } : {}),
      });
    }
    return { version: FACTORY_LOOKS_VERSION, entries };
  } catch {
    return null;
  }
}

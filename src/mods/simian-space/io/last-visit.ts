/**
 * The last visit, kept beside the daily history as `history/last-visit.json`: two times and a
 * version. Written with compare-and-swap, so two windows on one Herdr home keep the later look.
 * The daily pruning never touches this name.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { mkdir } from 'fs/promises';
import { checking, readTextFile, writeTextFile } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { join } from 'path';
import {
  joinVisits,
  parseVisitText,
  serializeVisit,
  type VisitRecord,
} from '../model/activity/last-visit.ts';
import { type HistoryIoDeps, resolveHistoryDir } from './history.ts';
import { setAside } from './set-aside.ts';

const VISIT_FILE = 'last-visit.json';
const UNREADABLE_VISIT_FILE = 'last-visit.unreadable.json';
const MAX_CAS_ATTEMPTS = 3;

export type VisitIoDeps = Pick<
  HistoryIoDeps,
  'appHome' | 'checking' | 'readTextFile' | 'writeTextFile' | 'mkdir'
>;

/** The stored visit, or null when there is none that can be read. */
export async function loadVisit(deps?: VisitIoDeps): Promise<VisitRecord | null> {
  const read = deps?.readTextFile ?? readTextFile;
  try {
    return parseVisitText(await read(join(resolveHistoryDir(deps), VISIT_FILE)));
  } catch {
    return null;
  }
}

/** Stores `record`, joined with what another window stored since. False when nothing was written. */
export async function saveVisit(record: VisitRecord, deps?: VisitIoDeps): Promise<boolean> {
  if ((deps?.checking ?? checking)()) return false;
  const read = deps?.readTextFile ?? readTextFile;
  const write = deps?.writeTextFile ?? writeTextFile;
  const dir = resolveHistoryDir(deps);
  const path = join(dir, VISIT_FILE);
  try {
    await (deps?.mkdir ?? mkdir)(dir, { recursive: true });
    for (let attempt = 1; attempt <= MAX_CAS_ATTEMPTS; attempt += 1) {
      const raw = await read(path);
      const stored = parseVisitText(raw);
      if (raw !== null && stored === null) {
        const kept = await setAside(join(dir, UNREADABLE_VISIT_FILE), raw, read, write);
        if (!kept) return false;
      }
      try {
        await write(path, serializeVisit(joinVisits(record, stored) ?? record), raw);
        return true;
      } catch {
        if ((await read(path)) === raw) return false;
      }
    }
  } catch {
    return false;
  }
  return false;
}

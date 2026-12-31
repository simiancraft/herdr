import { describe, expect, test } from 'bun:test';
import type { VisitIoDeps } from '../../../../src/mods/simian-space/io/last-visit.ts';
import {
  parseVisitText,
  serializeVisit,
} from '../../../../src/mods/simian-space/model/activity/last-visit.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';

await installKitStandin();
const { loadVisit, saveVisit } =
  await importMod<typeof import('../../../../src/mods/simian-space/io/last-visit.ts')>(
    'io/last-visit.ts',
  );

const now = Date.parse('2026-06-16T09:00:00Z');
const HOUR = 3_600_000;
const HISTORY = '/virtual-home/data/simian-space/history';
const FILE = `${HISTORY}/last-visit.json`;
const ASIDE = `${HISTORY}/last-visit.unreadable.json`;

/** Files in memory that refuse a write based on an old text, as Herdr does. */
function memoryFiles(checking = false) {
  const files = new Map<string, string>();
  let beforeWrite: (() => void) | null = null;
  const deps: VisitIoDeps = {
    appHome: () => '/virtual-home',
    checking: () => checking,
    mkdir: () => Promise.resolve(undefined),
    readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
    writeTextFile: (path, text, expected) => {
      const interrupt = beforeWrite;
      beforeWrite = null;
      interrupt?.();
      if ((files.get(path) ?? null) !== expected) return Promise.reject(new Error('stale'));
      files.set(path, text);
      return Promise.resolve(null);
    },
  };
  return {
    files,
    deps,
    interruptNextWrite: (run: () => void) => {
      beforeWrite = run;
    },
  };
}

describe('io/last-visit', () => {
  test('stores a visit beside the daily history and reads it back', async () => {
    const { files, deps } = memoryFiles();
    expect(await loadVisit(deps)).toBeNull();
    const record = { seenAtMs: now, beforeMs: now - HOUR };
    expect(await saveVisit(record, deps)).toBe(true);
    expect([...files.keys()]).toEqual([FILE]);
    expect(await loadVisit(deps)).toEqual(record);
  });

  test('an older look of a second window does not replace a newer one', async () => {
    const { deps } = memoryFiles();
    const later = { seenAtMs: now, beforeMs: now - HOUR };
    await saveVisit(later, deps);
    await saveVisit({ seenAtMs: now - 5_000, beforeMs: null }, deps);
    expect(await loadVisit(deps)).toEqual(later);
  });

  test('a write of another window in between is joined, not lost', async () => {
    const { files, deps, interruptNextWrite } = memoryFiles();
    const other = { seenAtMs: now + 1_000, beforeMs: now - HOUR };
    interruptNextWrite(() => files.set(FILE, serializeVisit(other)));
    expect(await saveVisit({ seenAtMs: now, beforeMs: null }, deps)).toBe(true);
    expect(await loadVisit(deps)).toEqual(other);
  });

  test('a file that cannot be read is kept aside before it is replaced', async () => {
    const { files, deps } = memoryFiles();
    const newer = '{"version":2,"visits":[]}';
    files.set(FILE, newer);
    expect(await loadVisit(deps)).toBeNull();
    expect(await saveVisit({ seenAtMs: now, beforeMs: null }, deps)).toBe(true);
    expect(files.get(ASIDE)).toBe(newer);
    expect(parseVisitText(files.get(FILE) ?? null)).toEqual({ seenAtMs: now, beforeMs: null });
  });

  test('writes nothing while the mod is only checked, and a failing disk is no error', async () => {
    const checked = memoryFiles(true);
    expect(await saveVisit({ seenAtMs: now, beforeMs: null }, checked.deps)).toBe(false);
    expect(checked.files.size).toBe(0);
    const broken: VisitIoDeps = {
      ...memoryFiles().deps,
      readTextFile: () => Promise.reject(new Error('disk')),
    };
    expect(await loadVisit(broken)).toBeNull();
    expect(await saveVisit({ seenAtMs: now, beforeMs: null }, broken)).toBe(false);
  });
});

import { describe, expect, test } from 'bun:test';
import { setAside } from '../../../../src/mods/simian-space/io/set-aside.ts';
import { backgroundsReadable } from '../../../../src/mods/simian-space/model/backgrounds.ts';

const asidePath = 'backgrounds.unreadable.json';

/** Small in-memory store so `setAside` runs without touching the file system. */
function memory() {
  const files = new Map<string, string>();
  const read = (path: string) => Promise.resolve(files.get(path) ?? null);
  const write = (path: string, content: string) => {
    files.set(path, content);
    return Promise.resolve();
  };
  return { files, read, write };
}

describe('setAside', () => {
  test('writes the first copy when no aside file exists', async () => {
    const store = memory();
    const kept = await setAside(asidePath, 'damaged', store.read, store.write);
    expect(kept).toBe(true);
    expect(store.files.get(asidePath)).toBe('damaged');
  });

  test('keeps the first copy when a second damaged file appears, and the second beside it', async () => {
    const store = memory();
    await setAside(asidePath, 'first damage', store.read, store.write);
    const kept = await setAside(asidePath, 'second damage', store.read, store.write);
    expect(kept).toBe(true);
    expect(store.files.get(asidePath)).toBe('first damage');
    expect([...store.files.values()]).toEqual(['first damage', 'second damage']);
    expect([...store.files.keys()][1]).toMatch(/^backgrounds\.unreadable\.[0-9a-f]{16}\.json$/);
    // The same content again needs no further copy.
    expect(await setAside(asidePath, 'second damage', store.read, store.write)).toBe(true);
    expect(store.files.size).toBe(2);
  });

  test('counts a copy another window made first only when it holds the same', async () => {
    const racing = (copy: string) => {
      const store = memory();
      const write = (path: string) => {
        store.files.set(path, copy);
        return Promise.reject(new Error('write failed'));
      };
      return { store, kept: setAside(asidePath, 'damaged', store.read, write) };
    };
    const same = racing('damaged');
    expect(await same.kept).toBe(true);
    expect([...same.store.files]).toEqual([[asidePath, 'damaged']]);
    const other = racing('racing copy');
    expect(await other.kept).toBe(false);
    expect(other.store.files.get(asidePath)).toBe('racing copy');
  });

  test('returns false when the write fails and no copy exists', async () => {
    const store = memory();
    const failingWrite = () => Promise.reject(new Error('write failed'));
    const kept = await setAside(asidePath, 'damaged', store.read, failingWrite);
    expect(kept).toBe(false);
    expect(store.files.size).toBe(0);
  });

  test('returns false when reading the aside path fails', async () => {
    const store = memory();
    const failingRead = () => Promise.reject(new Error('read failed'));
    const kept = await setAside(asidePath, 'damaged', failingRead, store.write);
    expect(kept).toBe(false);
  });
});

describe('backgroundsReadable', () => {
  test('accepts an absent or empty file', () => {
    expect(backgroundsReadable(null)).toBe(true);
    expect(backgroundsReadable('')).toBe(true);
  });

  test('accepts text that parses to a plain object', () => {
    expect(backgroundsReadable('{}')).toBe(true);
    expect(backgroundsReadable('{"factory":false}')).toBe(true);
  });

  test('rejects damaged text and any non-object JSON', () => {
    expect(backgroundsReadable('{')).toBe(false);
    expect(backgroundsReadable('[]')).toBe(false);
    expect(backgroundsReadable('4')).toBe(false);
    expect(backgroundsReadable('null')).toBe(false);
  });
});

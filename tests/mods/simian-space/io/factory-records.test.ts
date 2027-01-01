import { describe, expect, mock, test } from 'bun:test';
import type { RecordIoDeps } from '../../../../src/mods/simian-space/io/factory-records.ts';
import {
  emptyRepository,
  emptyStoredRecord,
  type StoredRecord,
  serializeStoredRecord,
} from '../../../../src/mods/simian-space/model/factory/record-file.ts';
import type { PageRequest } from '../../../../src/mods/simian-space/model/factory/record-page.ts';

// Mock Herdr's runtime-only `'herdr'` module before dynamically importing IO modules.
// Includes all exports mocked by io.test.ts and history.test.ts so any test order runs cleanly.
await mock.module('herdr', () => ({
  agents: () => [],
  appHome: () => '/home/me/.config/herdr-app',
  checking: () => false,
  closeOverlay: () => null,
  exec: async () => ({ code: 1, stdout: '', stderr: 'unexpected default exec call' }),
  hc: async () => ({ code: 1, stdout: '', stderr: 'unexpected default hc call' }),
  machines: () => [],
  openOverlay: () => 'overlay-id',
  panes: () => [],
  props: () => ({}),
  readTextFile: async () => null,
  run: () => null,
  spaces: () => [],
  terminals: () => [],
  theme: () => ({}),
  window: () => ({ visible: true }),
  writeTextFile: async () => null,
}));

const { createRecordIo, loadRecordFile, readRecordPage, recordPath, saveRecordFile } = await import(
  '../../../../src/mods/simian-space/io/factory-records.ts'
);

const HOME = '/test-home';
const PATH = `${HOME}/data/simian-space/records/f-alpha.json`;
const ASIDE = `${HOME}/data/simian-space/records/f-alpha.unreadable.json`;

function memory(options: { folder?: boolean } = {}) {
  const files = new Map<string, string>();
  let folder = options.folder ?? true;
  const writes: string[] = [];
  const deps: RecordIoDeps = {
    appHome: () => HOME,
    checking: () => false,
    readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
    writeTextFile: (path, text, expected) => {
      if (!folder) return Promise.reject(new Error('No such folder'));
      if ((files.get(path) ?? null) !== expected) return Promise.reject(new Error('Stale'));
      files.set(path, text);
      if (text !== '') writes.push(path);
      return Promise.resolve(null);
    },
    mkdir: () => {
      folder = true;
      return Promise.resolve();
    },
  };
  return { files, deps, writes };
}

const record: StoredRecord = {
  ...emptyStoredRecord('f-alpha'),
  writtenMs: Date.UTC(2026, 0, 5),
  repositories: [emptyRepository('acme/widgets')],
};

describe('record files', () => {
  test('live in records/ under the mod data folder, one per factory id', () => {
    expect(recordPath('f-alpha', { appHome: () => `${HOME}/` })).toBe(PATH);
    expect(() => recordPath('../escape', { appHome: () => HOME })).toThrow();
  });

  test('are written only over the text this window last saw', async () => {
    const { files, deps } = memory();
    const first = await saveRecordFile(record, null, deps);
    expect(first.saved).toBe(true);
    files.set(PATH, 'written by another window');
    const expected = first.saved ? first.text : null;
    const second = await saveRecordFile({ ...record, writtenMs: 1 }, expected, deps);
    expect(second).toEqual({ saved: false, reason: 'changed' });
    expect(files.get(PATH)).toBe('written by another window');
  });

  test('create their folder on the first write', async () => {
    const { files, deps } = memory({ folder: false });
    const result = await saveRecordFile(record, null, deps);
    expect(result.saved).toBe(true);
    expect(files.get(PATH)).toBe(serializeStoredRecord(record));
  });

  test('refuse more than the size limit', async () => {
    const { deps } = memory();
    expect(await saveRecordFile(record, null, { ...deps, maxBytes: 10 })).toEqual({
      saved: false,
      reason: 'too-large',
    });
  });

  test('set every damaged file aside once and never delete it', async () => {
    const { files, deps, writes } = memory();
    files.set(PATH, '{"version":1');
    expect(await loadRecordFile('f-alpha', deps)).toEqual({
      kind: 'unreadable',
      text: '{"version":1',
      preserved: true,
    });
    expect(files.get(ASIDE)).toBe('{"version":1');
    files.set(PATH, '{"version":0}');
    await loadRecordFile('f-alpha', deps);
    await loadRecordFile('f-alpha', deps);
    expect(files.get(ASIDE)).toBe('{"version":1');
    expect(writes).toHaveLength(2);
    expect(files.get(writes[1] ?? '')).toBe('{"version":0}');
  });

  test('leave a file of a later version where it is, with no copy', async () => {
    const { files, deps, writes } = memory();
    files.set(PATH, '{"version":2}');
    expect(await loadRecordFile('f-alpha', deps)).toEqual({ kind: 'newer' });
    expect(writes).toEqual([]);
  });

  test('read back what was saved', async () => {
    const { deps } = memory();
    const io = createRecordIo(deps);
    const saved = await io.save(record, null);
    expect(saved.saved).toBe(true);
    expect(await io.load('f-alpha')).toMatchObject({ kind: 'ok', record });
    expect(await io.load('f-beta')).toEqual({ kind: 'missing' });
  });
});

describe('record pages', () => {
  const request: PageRequest = {
    repository: 'acme/widgets',
    kind: 'pulls',
    order: 'first',
    after: 'c2',
  };

  test('run one gh api graphql per page on the factory machine', async () => {
    const calls: { command: string; args: string[]; on: string | null | undefined }[] = [];
    const page = await readRecordPage('machine-a', request, {
      checking: () => false,
      exec: (command, args = [], options) => {
        calls.push({ command, args, on: options?.on });
        return Promise.resolve({
          code: 0,
          stderr: '',
          stdout: `HTTP/2.0 200 OK\nDate: Mon, 05 Jan 2026 12:00:00 GMT\r\n\r\n${JSON.stringify({
            data: {
              rateLimit: { remaining: 4_000, resetAt: '2026-01-05T13:00:00Z' },
              repository: {
                nameWithOwner: 'acme/widgets',
                pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
              },
            },
          })}`,
        });
      },
    });
    expect(page.kind).toBe('page');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBe('gh');
    expect(calls[0]?.on).toBe('machine-a');
    expect(calls[0]?.args).toContain('after=c2');
  });

  test('count a program that cannot start as a failed page', async () => {
    const page = await readRecordPage(null, request, {
      checking: () => false,
      exec: () => Promise.reject(new Error('gh is not installed')),
    });
    expect(page).toEqual({ kind: 'failed' });
  });

  test('run nothing during herdr-app check', async () => {
    let ran = false;
    const page = await readRecordPage(null, request, {
      checking: () => true,
      exec: () => {
        ran = true;
        return Promise.resolve({ code: 0, stdout: '', stderr: '' });
      },
    });
    expect(page).toEqual({ kind: 'failed' });
    expect(ran).toBe(false);
  });
});

import { describe, expect, test } from 'bun:test';
import {
  canRetry,
  recordWords,
  sinceWords,
} from '../../../../../../src/mods/simian-space/views/factory/life/words.ts';
import { DAY, NOW, subject } from '../../../model/factory/life-fixtures.ts';

describe('views/factory/life/words', () => {
  test('each state in words', () => {
    expect(recordWords({ kind: 'not-started' })).toBe('not started');
    expect(recordWords({ kind: 'waiting', on: 'file' })).toBe('opening its record');
    expect(recordWords({ kind: 'waiting', on: 'board' })).toContain('its board');
    expect(recordWords({ kind: 'reading', from: NOW - 90 * DAY, reachesMs: NOW, items: 4 })).toBe(
      'reading history, Feb 2026 to May 2026',
    );
    expect(
      recordWords({
        kind: 'paused',
        record: null,
        untilMs: new Date(2026, 4, 20, 14, 5).getTime(),
        reason: 'rate-limit',
      }),
    ).toBe('paused until 14:05');
    expect(recordWords(subject('a', 3, 1).state)).toBeNull();
  });

  test('a failure can be tried again unless a later version wrote the file', () => {
    const failed = { kind: 'failed', reason: 'read-failed', repositories: [] } as const;
    const newer = { ...failed, reason: 'newer-version' } as const;
    expect([canRetry(failed), canRetry(newer)]).toEqual([true, false]);
    expect(recordWords(newer)).toContain('newer version');
    const ready = subject('a', 3, 1).state;
    if (ready.kind !== 'ready') throw new Error('The fixture has a record.');
    const stale = (reason: 'update-failed' | 'not-saved') =>
      canRetry({ ...ready, kind: 'stale', reason });
    expect([stale('update-failed'), stale('not-saved')]).toEqual([true, true]);
  });

  test('a record cut at its start says since when', () => {
    const cut = subject('cut', 60, 1, 1, 'example/cut', new Date(2026, 2, 4).getTime());
    expect(sinceWords(cut.state)).toBe('since Mar 4, 2026');
    expect(sinceWords(subject('a', 3, 1).state)).toBeNull();
  });
});

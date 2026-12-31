import { describe, expect, test } from 'bun:test';
import {
  emptyRepository,
  emptyStoredRecord,
  type KindProgress,
  newerRecord,
  parseStoredRecord,
  type RecordLease,
  type StoredRecord,
  serializeStoredRecord,
} from '../../../../../src/mods/simian-space/model/factory/record-file.ts';

const BASE = Date.UTC(2026, 0, 5, 12);
const SECOND = 1000;

const done: KindProgress = {
  cursor: null,
  complete: true,
  reachesMs: BASE,
  sinceMs: BASE - 60_000,
};
const lease: RecordLease = { owner: 'w-one', untilMs: BASE + 180 * SECOND };

const record: StoredRecord = {
  factoryId: 'f-alpha',
  writtenMs: BASE,
  lease,
  pausedUntilMs: null,
  completeFromMs: BASE - 10_000 * SECOND,
  listed: ['acme/widgets'],
  repositories: [
    {
      ...emptyRepository('acme/widgets'),
      startedMs: BASE - 60 * SECOND,
      updatedMs: BASE,
      pulls: done,
      issues: {
        cursor: 'Y3Vyc29y',
        complete: false,
        reachesMs: BASE - 3_600 * SECOND,
        sinceMs: null,
      },
      pullRequests: [
        { number: 3, openedMs: BASE - 7_200 * SECOND, mergedMs: BASE - 3_600 * SECOND },
        { number: 4, openedMs: BASE - 3_600 * SECOND, mergedMs: null },
      ],
      issueTimes: [
        { number: 1, openedMs: BASE - 9_000 * SECOND, closedMs: BASE - 60 * SECOND, points: 3 },
        { number: 2, openedMs: BASE - 8_000 * SECOND, closedMs: null, points: null },
      ],
    },
  ],
};

describe('record file', () => {
  test('writes version 1 with compact rows in whole seconds and reads it back', () => {
    const text = serializeStoredRecord(record);
    const raw = JSON.parse(text) as Record<string, unknown>;
    expect(raw.version).toBe(1);
    expect(text).toContain(`"p":[[3,${(BASE - 7_200 * SECOND) / SECOND},`);
    expect(text).toContain(`"lease":["w-one",${BASE + 180 * SECOND}]`);
    expect(parseStoredRecord(text, 'f-alpha')).toEqual(record);
  });

  test('keeps 10,000 items well under 1 MiB', () => {
    const pullRequests = Array.from({ length: 5_000 }, (_, i) => ({
      number: 10_000 + i,
      openedMs: BASE - i * 3_600 * SECOND,
      mergedMs: BASE - i * 3_600 * SECOND + 600 * SECOND,
    }));
    const issueTimes = Array.from({ length: 5_000 }, (_, i) => ({
      number: 20_000 + i,
      openedMs: BASE - i * 3_600 * SECOND,
      closedMs: i % 3 === 0 ? null : BASE - i * 1_800 * SECOND,
      points: i % 2 === 0 ? 3 : null,
    }));
    const big: StoredRecord = {
      ...emptyStoredRecord('f-alpha'),
      repositories: [{ ...emptyRepository('acme/widgets'), pullRequests, issueTimes }],
    };
    const bytes = serializeStoredRecord(big).length;
    expect(bytes).toBeLessThan(400_000);
    expect(bytes).toBeGreaterThan(250_000);
  });

  test('refuses a damaged file, another version, another factory, or a broken row', () => {
    const text = serializeStoredRecord(record);
    expect(parseStoredRecord('{not json', 'f-alpha')).toBeNull();
    expect(parseStoredRecord(text, 'f-beta')).toBeNull();
    expect(parseStoredRecord(text.replace('"version":1', '"version":2'), 'f-alpha')).toBeNull();
    expect(parseStoredRecord(text.replace('[4,', '[3,'), 'f-alpha')).toBeNull();
    expect(parseStoredRecord(text.replace('"i":[[1,', '"i":[[0,'), 'f-alpha')).toBeNull();
    expect(parseStoredRecord(text.replace(',3]', ',-3]'), 'f-alpha')).toBeNull();
    const noOwner = text.replace('"lease":["w-one"', '"lease":[""');
    expect(parseStoredRecord(noOwner, 'f-alpha')).toBeNull();
  });

  test('takes the copy written last', () => {
    const older = { ...record, writtenMs: BASE - SECOND };
    expect(newerRecord(record, older)).toBe(record);
    expect(newerRecord(older, record)).toBe(record);
    expect(newerRecord(null, record)).toBe(record);
    expect(newerRecord(record, null)).toBe(record);
  });
});

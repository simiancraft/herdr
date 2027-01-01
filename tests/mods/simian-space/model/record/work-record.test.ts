import { describe, expect, test } from 'bun:test';
import type { RecordStretch } from '../../../../../src/mods/simian-space/model/record/record-window.ts';
import {
  describeElsewhere,
  describeMerged,
  describeUnmarked,
  describeWorkHour,
} from '../../../../../src/mods/simian-space/model/record/words.ts';
import {
  type WorkRecord,
  workAt,
  workRecord,
} from '../../../../../src/mods/simian-space/model/record/work-record.ts';
import type { SessionPullRequest } from '../../../../../src/mods/simian-space/model/session/pull-requests.ts';
import { HOUR_MS } from '../../../../../src/mods/simian-space/model/system/day.ts';

const HOUR = HOUR_MS;
/** A Monday, 08:00 local time. */
const START = new Date(2026, 0, 12, 8).getTime();
const END = START + 20 * HOUR;
const STRETCH: RecordStretch = {
  fromMs: START,
  toMs: END,
  activeUntilMs: END,
  until: null,
  beganEarlier: false,
};
const FOUND = { links: [], elsewhere: 0, atLeast: false };

function pull(number: number, change: Partial<SessionPullRequest> = {}): SessionPullRequest {
  return {
    repository: 'sample/app',
    number,
    firstMs: START + number * HOUR,
    outcome: { kind: 'not-known', reason: 'not-read' },
    closedIssues: { kind: 'not-known', reason: 'outcome-not-known' },
    ...change,
  };
}

function merged(number: number, atMs: number, issue: number | null = null): SessionPullRequest {
  return pull(number, {
    outcome: { kind: 'merged', atMs },
    closedIssues:
      issue === null
        ? { kind: 'not-known', reason: 'no-card' }
        : {
            kind: 'known',
            issues: [{ repository: 'sample/app', number: issue, closedMs: atMs + 1 }],
          },
  });
}

function work(items: readonly SessionPullRequest[], found: Partial<typeof FOUND> = {}): WorkRecord {
  const record = workRecord({ ...FOUND, ...found }, items, START, END);
  if (record === null) throw new Error('the software notes pull requests');
  return record;
}

describe('model/record/work-record', () => {
  test('software that notes no pull requests has no record, which is not an empty one', () => {
    expect(workRecord(null, [], START, END)).toBeNull();
    expect(work([])).toMatchObject({ pulls: [], issues: [], elsewhere: 0 });
  });

  test('a mark stands where it was merged, or where the record names it', () => {
    const record = work([
      merged(1, START + 5 * HOUR),
      // Merged before the record began, and after its last reading.
      merged(2, START - HOUR),
      merged(3, END + HOUR, 9),
      pull(4),
    ]);
    expect(record.pulls.map(({ id, atMs }) => [id, atMs - START])).toEqual([
      ['sample/app#2', 2 * HOUR],
      ['sample/app#4', 4 * HOUR],
      ['sample/app#1', 5 * HOUR],
      ['sample/app#3', 20 * HOUR - 1],
    ]);
    expect(workAt(record, END - 1).pulls.map(({ name }) => name)).toEqual(['#3']);
    expect(workAt(record, END - 1).issues.map(({ name }) => name)).toEqual(['#9']);
    expect(record.counts).toEqual({ merged: 3, 'not-merged': 0, 'not-known': 1 });
  });

  test('the words name the real time, what is not known, and what the marks leave out', () => {
    const asOfMs = START + 19 * HOUR;
    const record = work(
      [
        merged(1, START + 5 * HOUR + 600_000, 7),
        merged(3, END + HOUR),
        pull(4, { outcome: { kind: 'not-merged', asOfMs } }),
        pull(6),
      ],
      { elsewhere: 2, atLeast: true },
    );
    const said = (hour: number): string =>
      describeWorkHour(STRETCH, record, START + hour * HOUR + 1);
    expect(said(5)).toBe('13:00 to 14:00: #1 merged 13:10, closed #7');
    expect(said(4)).toBe('12:00 to 13:00: #4 not merged at 03:00');
    expect(said(6)).toBe('14:00 to 15:00: #6, outcome not known');
    expect(said(8)).toBe('16:00 to 17:00: no pull request');
    expect(said(19)).toContain('#3 merged 05:00');
    expect(describeMerged(record)).toBe('at least 2 pull requests merged');
    expect(describeMerged(work([merged(1, START + HOUR)]))).toBe('1 pull request merged');
    expect(describeMerged(work([pull(6)]))).toBe('no pull request known as merged');
    expect(describeMerged(work([pull(4, { outcome: { kind: 'not-merged', asOfMs } })]))).toBe(
      '0 pull requests merged',
    );
    expect(describeElsewhere(record)).toBe('2 more in other repositories');
    expect(describeElsewhere(work([], { elsewhere: 1 }))).toBe(
      '1 pull request in other repositories',
    );
    expect(describeUnmarked(record)).toBe('Older pull requests may be missing');
  });

  test('an hour that does not fit names fewer whole, and each repository once', () => {
    const at = START + 5 * HOUR;
    const site = { repository: 'sample/site' };
    const record = work([
      merged(1, at + 1, 7),
      merged(2, at + 2),
      pull(3, { ...site, firstMs: at + 3 }),
      pull(4, { ...site, firstMs: at + 4 }),
      merged(5, at + 5),
    ]);
    const all =
      '13:00 to 14:00: app#1 merged 13:00, closed #7 · #2 merged 13:00 · site#3, outcome not known · #4, outcome not known · 1 more';
    expect(describeWorkHour(STRETCH, record, at)).toBe(all);
    const within = (length: number): string =>
      describeWorkHour(STRETCH, record, at, (text) => text.length <= length);
    expect(within(all.length - 1)).toBe(
      '13:00 to 14:00: app#1 merged 13:00, closed #7 · #2 merged 13:00 · site#3, outcome not known · 2 more',
    );
    expect(within(10)).toBe('13:00 to 14:00: app#1 merged 13:00, closed #7 · 4 more');
  });

  test('the repository is named only where there are several', () => {
    const record = work([pull(1), pull(1, { repository: 'sample/site' })]);
    expect(record.pulls.map(({ name }) => name)).toEqual(['app#1', 'site#1']);
  });

  test('an issue without a time is counted, and not placed', () => {
    const record = work([
      pull(1, {
        outcome: { kind: 'merged', atMs: START + HOUR },
        closedIssues: {
          kind: 'known',
          issues: [{ repository: 'sample/app', number: 9, closedMs: null }],
        },
      }),
    ]);
    expect(record.issues).toEqual([]);
    expect(describeUnmarked(record)).toBe('1 closed issue without a time');
  });
});

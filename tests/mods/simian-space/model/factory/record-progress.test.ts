import { describe, expect, test } from 'bun:test';
import {
  emptyRepository,
  emptyStoredRecord,
  type RepositoryRecord,
  type StoredRecord,
} from '../../../../../src/mods/simian-space/model/factory/record-file.ts';
import type { PageItem } from '../../../../../src/mods/simian-space/model/factory/record-page.ts';
import {
  applyFirstPage,
  applyUpdatePage,
  type FailedReason,
  finishUpdate,
  firstReadingComplete,
  firstReadingRequest,
  hasWork,
  NO_NOTES,
  RECORD_OVERLAP_MS,
  RECORD_STALE_MS,
  RECORD_UPDATE_INTERVAL_MS,
  recordState,
  type StaleReason,
  toFactoryRecord,
  updateDue,
  withRepositories,
} from '../../../../../src/mods/simian-space/model/factory/record-progress.ts';

const BASE = Date.UTC(2026, 0, 5, 12);
const MINUTE = 60_000;

const item = (number: number, openedMin: number, updatedMin = openedMin, doneMin?: number) =>
  ({
    number,
    openedMs: BASE + openedMin * MINUTE,
    updatedMs: BASE + updatedMin * MINUTE,
    doneMs: doneMin === undefined ? null : BASE + doneMin * MINUTE,
    points: null,
  }) satisfies PageItem;

function completeRepository(name: string, updatedMs: number | null): RepositoryRecord {
  let repo = applyFirstPage(
    emptyRepository(name),
    'pulls',
    { items: [item(1, -100, -90, -90), item(2, -80)], hasNextPage: false, endCursor: null },
    BASE - 10 * MINUTE,
  );
  repo = applyFirstPage(
    repo,
    'issues',
    { items: [item(1, -95, -50, -50)], hasNextPage: false, endCursor: null },
    BASE - 10 * MINUTE,
  );
  return { ...repo, updatedMs, asOfMs: updatedMs };
}

function storedWith(...repositories: RepositoryRecord[]): StoredRecord {
  return { ...emptyStoredRecord('f-alpha'), repositories };
}

describe('first reading', () => {
  test('asks for pull requests, then issues, each from its own cursor', () => {
    const empty = emptyRepository('acme/widgets');
    expect(firstReadingRequest(empty)).toEqual({
      repository: 'acme/widgets',
      kind: 'pulls',
      order: 'first',
      after: null,
    });
    const half = applyFirstPage(
      empty,
      'pulls',
      { items: [item(1, -100)], hasNextPage: true, endCursor: 'c1' },
      BASE,
    );
    expect(firstReadingRequest(half)?.after).toBe('c1');
    expect(half.pulls).toEqual({
      cursor: 'c1',
      complete: false,
      reachesMs: BASE - 100 * MINUTE,
      sinceMs: null,
    });
    expect(half.startedMs).toBe(BASE);
    const pullsDone = applyFirstPage(
      half,
      'pulls',
      { items: [], hasNextPage: false, endCursor: null },
      BASE + MINUTE,
    );
    expect(pullsDone.startedMs).toBe(BASE);
    expect(firstReadingRequest(pullsDone)?.kind).toBe('issues');
  });

  test('sets the update mark to the start of the reading once both kinds are complete', () => {
    const repo = completeRepository('acme/widgets', null);
    expect(firstReadingComplete(repo)).toBe(true);
    expect(firstReadingRequest(repo)).toBeNull();
    expect(repo.pulls.sinceMs).toBe(BASE - 10 * MINUTE);
    expect(repo.issues.sinceMs).toBe(BASE - 10 * MINUTE);
    expect(updateDue(repo, BASE)).toBe(true);
  });
});

describe('updates', () => {
  test('merge a changed old item by number and keep the count', () => {
    const repo = completeRepository('acme/widgets', BASE - 20 * MINUTE);
    const applied = applyUpdatePage(repo, 'pulls', {
      items: [item(2, -80, -1, -1), item(1, -100, -90, -90)],
      hasNextPage: true,
    });
    expect(applied.repo.pullRequests).toEqual([
      { number: 1, openedMs: BASE - 100 * MINUTE, mergedMs: BASE - 90 * MINUTE },
      { number: 2, openedMs: BASE - 80 * MINUTE, mergedMs: BASE - MINUTE },
    ]);
    expect(applied.more).toBe(false);
    expect(applied.newestMs).toBe(BASE - MINUTE);
  });

  test('goes on while the next page can hold changes after the mark minus the overlap', () => {
    const repo = completeRepository('acme/widgets', BASE);
    const inside = BASE - 10 * MINUTE - RECORD_OVERLAP_MS + MINUTE;
    const applied = applyUpdatePage(repo, 'issues', {
      items: [{ ...item(5, -1, 0), updatedMs: inside }],
      hasNextPage: true,
    });
    expect(applied.more).toBe(true);
    expect(applied.repo.issueTimes.map((issue) => issue.number)).toEqual([1, 5]);
  });

  test('move each mark forward only and note when they began', () => {
    const repo = completeRepository('acme/widgets', null);
    const finished = finishUpdate(
      repo,
      { pulls: BASE - 60 * MINUTE, issues: BASE - MINUTE },
      BASE,
      BASE,
    );
    expect(finished.pulls.sinceMs).toBe(BASE - 10 * MINUTE);
    // A later issue does not move the mark of pull requests, which were read before it.
    expect(finished.issues.sinceMs).toBe(BASE - MINUTE);
    expect(finished.updatedMs).toBe(BASE);
    const idle = finishUpdate(repo, { pulls: null, issues: null }, BASE, BASE);
    expect(idle.pulls.sinceMs).toBe(BASE - 10 * MINUTE);
  });

  test('come at most every 15 minutes', () => {
    const repo = completeRepository('acme/widgets', BASE);
    expect(updateDue(repo, BASE + RECORD_UPDATE_INTERVAL_MS - 1)).toBe(false);
    expect(updateDue(repo, BASE + RECORD_UPDATE_INTERVAL_MS)).toBe(true);
    expect(hasWork(storedWith(repo), ['acme/widgets'], BASE + MINUTE)).toBe(false);
    expect(hasWork(storedWith(repo), ['acme/widgets', 'acme/other'], BASE + MINUTE)).toBe(true);
  });
});

describe('several repositories', () => {
  test('are joined into one record, and unlisted ones stay for reuse', () => {
    const widgets = completeRepository('acme/widgets', BASE);
    const gadgets = completeRepository('acme/gadgets', BASE);
    const stored = withRepositories(storedWith(widgets, gadgets), ['Acme/Widgets', 'acme/new']);
    expect(stored.repositories.map((repo) => repo.name)).toEqual([
      'acme/widgets',
      'acme/gadgets',
      'acme/new',
    ]);
    const record = toFactoryRecord(stored, ['acme/widgets', 'acme/gadgets'], BASE);
    expect(record.pullRequests).toHaveLength(4);
    expect(record.issues).toHaveLength(2);
    expect(record.readAtMs).toBe(BASE);
  });
});

describe('state for the view', () => {
  const names = ['acme/widgets'];

  test('is not started before anything was read', () => {
    expect(recordState(null, names, NO_NOTES, BASE)).toEqual({ kind: 'not-started' });
    expect(recordState(null, [], NO_NOTES, BASE)).toEqual({ kind: 'not-started' });
  });

  test('says reading, never a whole record, until the first reading is complete', () => {
    const half = applyFirstPage(
      emptyRepository('acme/widgets'),
      'pulls',
      { items: [item(1, -100), item(2, -80)], hasNextPage: true, endCursor: 'c2' },
      BASE,
    );
    expect(recordState(storedWith(half), names, NO_NOTES, BASE)).toEqual({
      kind: 'reading',
      from: BASE - 100 * MINUTE,
      reachesMs: null,
      items: 2,
    });
    const pullsDone = applyFirstPage(
      half,
      'pulls',
      { items: [], hasNextPage: false, endCursor: null },
      BASE,
    );
    const issuesHalf = applyFirstPage(
      pullsDone,
      'issues',
      { items: [item(9, -70)], hasNextPage: true, endCursor: 'c1' },
      BASE,
    );
    expect(recordState(storedWith(issuesHalf), names, NO_NOTES, BASE)).toMatchObject({
      kind: 'reading',
      reachesMs: BASE - 70 * MINUTE,
      items: 3,
    });
  });

  test('is ready when complete and fresh, stale when old', () => {
    const stored = storedWith(completeRepository('acme/widgets', BASE));
    const ready = recordState(stored, names, NO_NOTES, BASE + MINUTE);
    expect(ready.kind).toBe('ready');
    if (ready.kind === 'ready') {
      expect(ready.readAtMs).toBe(BASE);
      expect(ready.record.pullRequests).toHaveLength(2);
    }
    const reason: StaleReason = 'out-of-date';
    expect(recordState(stored, names, NO_NOTES, BASE + RECORD_STALE_MS + 1)).toMatchObject({
      kind: 'stale',
      reason,
    });
  });

  test('names a repository that could not be read instead of counting it as zero', () => {
    const stored = storedWith(completeRepository('acme/widgets', BASE));
    const reason: FailedReason = 'not-read';
    const notes = { ...NO_NOTES, notRead: ['Acme/Gone'] };
    expect(recordState(stored, ['acme/widgets', 'acme/gone'], notes, BASE)).toEqual({
      kind: 'failed',
      reason,
      repositories: ['acme/gone'],
    });
  });

  test('pauses on a low rate limit, with the record when it is whole', () => {
    const stored = storedWith(completeRepository('acme/widgets', BASE));
    const notes = { ...NO_NOTES, pausedUntilMs: BASE + 30 * MINUTE };
    const paused = recordState(stored, names, notes, BASE);
    expect(paused.kind === 'paused' && paused.record !== null).toBe(true);
    const fresh = storedWith(emptyRepository('acme/widgets'));
    const waiting = { ...fresh, pausedUntilMs: BASE + MINUTE };
    expect(recordState(waiting, names, NO_NOTES, BASE)).toEqual({
      kind: 'paused',
      record: null,
      untilMs: BASE + MINUTE,
      reason: 'rate-limit',
    });
    const over = { ...fresh, pausedUntilMs: BASE - MINUTE };
    expect(recordState(over, names, NO_NOTES, BASE)).toEqual({ kind: 'not-started' });
  });

  test('keeps a whole record stale after a failure and fails an unfinished one', () => {
    const notes = { ...NO_NOTES, failure: 'read-failed' as const };
    const whole = storedWith(completeRepository('acme/widgets', BASE));
    expect(recordState(whole, names, notes, BASE)).toMatchObject({
      kind: 'stale',
      reason: 'update-failed',
    });
    expect(recordState(null, names, notes, BASE)).toEqual({
      kind: 'failed',
      reason: 'read-failed',
      repositories: ['acme/widgets'],
    });
    const unreadable = { ...NO_NOTES, failure: 'unreadable-file' as const };
    expect(recordState(whole, names, unreadable, BASE)).toEqual({
      kind: 'failed',
      reason: 'unreadable-file',
      repositories: ['acme/widgets'],
    });
  });
});

import { describe, expect, test } from 'bun:test';
import {
  cleanMomentTitle,
  githubUrlOrNull,
  keepNewestMoments,
  MOMENTS_KEPT_MAX,
  parseRepositoryActivity,
  readRepositoryMoment,
  TITLE_MAX_CHARACTERS,
} from '../../../../../src/mods/simian-space/model/factory/repository-moments.ts';
import { activity, HOUR, localMs, moment } from '../activity/fixtures.ts';

const readAt = localMs(2026, 6, 16, 9);

describe('repository moments', () => {
  test('reads a search node into a moment with a cleaned title and a GitHub address only', () => {
    const node = {
      id: 'x',
      number: 12,
      title: 'Fix\u0000 the\n\u202Eparser\t  now',
      url: 'https://github.com/example-org/demo/pull/12',
      repository: { nameWithOwner: 'example-org/demo' },
    };
    expect(readRepositoryMoment('merged-pull-request', node, readAt)).toEqual({
      kind: 'merged-pull-request',
      atMs: readAt,
      repository: 'example-org/demo',
      number: 12,
      title: 'Fix the parser now',
      url: 'https://github.com/example-org/demo/pull/12',
    });
    for (const url of [
      'http://github.com/example-org/demo/pull/12',
      'https://github.com.example.net/x',
      'https://github.com@example.net/x',
      'https://github.com/a b',
      42,
    ]) {
      expect(readRepositoryMoment('closed-issue', { ...node, url }, readAt)?.url).toBeNull();
    }
    expect(readRepositoryMoment('closed-issue', { ...node, number: 0 }, readAt)).toBeNull();
    expect(readRepositoryMoment('closed-issue', { ...node, repository: null }, readAt)).toBeNull();
    expect(readRepositoryMoment('closed-issue', { ...node, title: 5 }, readAt)).toBeNull();
  });

  test('cuts a title to the limit with an ellipsis and keeps short ones whole', () => {
    const long = 'a'.repeat(TITLE_MAX_CHARACTERS + 20);
    const cut = cleanMomentTitle(long);
    expect([...cut]).toHaveLength(TITLE_MAX_CHARACTERS);
    expect(cut.endsWith('\u2026')).toBe(true);
    expect(cleanMomentTitle('a'.repeat(TITLE_MAX_CHARACTERS))).toHaveLength(TITLE_MAX_CHARACTERS);
    expect(cleanMomentTitle('  \u0007  ')).toBe('');
    expect(githubUrlOrNull('https://github.com/x')).toBe('https://github.com/x');
  });

  test('keeps the newest moments and says when older ones were left out', () => {
    const many = Array.from({ length: MOMENTS_KEPT_MAX + 5 }, (_, i) =>
      moment('closed-issue', readAt - i * HOUR, i + 1),
    );
    const kept = keepNewestMoments([...many].reverse());
    expect(kept.items).toHaveLength(MOMENTS_KEPT_MAX);
    expect(kept.olderLeftOut).toBe(true);
    expect(kept.items[0]?.atMs).toBe(readAt);
    expect(keepNewestMoments(many.slice(0, 3)).olderLeftOut).toBe(false);
  });

  test('an older saved activity without moments stays readable and its times are unknown', () => {
    const old = activity(readAt);
    old.merged[13] = 2;
    const parsed = parseRepositoryActivity(JSON.parse(JSON.stringify(old)));
    expect(parsed?.merged[13]).toBe(2);
    expect(parsed?.moments).toBeUndefined();
  });

  test('a damaged moment list is dropped while the daily counts stay', () => {
    const saved = activity(readAt, [moment('merged-pull-request', readAt - HOUR, 3)]);
    expect(parseRepositoryActivity(saved)?.moments?.items).toHaveLength(1);
    const damaged = [
      { items: [{ ...saved.moments?.items[0], atMs: readAt + HOUR }], olderLeftOut: false },
      { items: [{ ...saved.moments?.items[0], kind: 'opened' }], olderLeftOut: false },
      { items: 'none', olderLeftOut: false },
      { items: [], olderLeftOut: false },
    ];
    for (const moments of damaged) {
      const parsed = parseRepositoryActivity({ ...saved, moments });
      expect(parsed?.merged).toEqual(saved.merged);
      expect(parsed?.moments).toBeUndefined();
    }
    expect(parseRepositoryActivity({ ...saved, merged: [1] })).toBeNull();
  });
});

import { describe, expect, test } from 'bun:test';
import type { FactoryRecordState } from '../../../../../src/mods/simian-space/model/factory/record-progress.ts';
import type { PullRequestTimes } from '../../../../../src/mods/simian-space/model/factory/score.ts';
import {
  type PullRequestSource,
  sessionPullRequests,
} from '../../../../../src/mods/simian-space/model/session/pull-requests.ts';
import type { Card } from '../../../../../src/mods/simian-space/model/types.ts';

const READ = 9000;
const link = (repository: string, number: number) => ({ repository, number, firstMs: 100 });

const ready = (pullRequests: PullRequestTimes[], readAtMs = READ): FactoryRecordState => ({
  kind: 'ready',
  record: { factoryId: 'f', readAtMs, pullRequests, issues: [] },
  completeFromMs: null,
  readAtMs,
});
const pull = (repository: string, number: number, mergedMs: number | null) => ({
  repository,
  number,
  openedMs: 50,
  mergedMs,
});
const source = (more: Partial<PullRequestSource>): PullRequestSource => ({
  repositories: ['acme/site'],
  record: { kind: 'waiting', on: 'file' },
  activity: null,
  cards: [],
  ...more,
});
const issueCard = (number: number, prUrl: string | null, more: Partial<Card> = {}) =>
  ({
    itemType: 'issue',
    trackerState: 'closed',
    repository: 'Acme/Site',
    number,
    prUrl,
    ...more,
  }) as Card;

describe('what became of a session’s pull requests', () => {
  test('merged, not merged since the last reading, or not known with its reason', () => {
    const record = ready([
      pull('acme/site', 1, 700),
      pull('acme/site', 2, null),
      pull('acme/engine', 3, 800),
    ]);
    const items = sessionPullRequests(
      [link('Acme/Site', 1), link('acme/site', 2), link('acme/site', 3), link('acme/other', 1)],
      [source({ repositories: ['acme/site', 'acme/engine'], record })],
    );
    expect(items.map((item) => item.outcome)).toEqual([
      { kind: 'merged', atMs: 700 },
      { kind: 'not-merged', asOfMs: READ },
      { kind: 'not-known', reason: 'not-in-record' },
      { kind: 'not-known', reason: 'not-read' },
    ]);
    expect(items[0]).toMatchObject({ repository: 'Acme/Site', number: 1, firstMs: 100 });
    expect(items[1]?.closedIssues).toEqual({ kind: 'none' });
    expect(items[3]?.closedIssues).toEqual({ kind: 'not-known', reason: 'outcome-not-known' });
  });

  test('a record that is not there says nothing, and an old one says as of when', () => {
    const states: FactoryRecordState[] = [
      { kind: 'waiting', on: 'board' },
      { kind: 'not-started' },
      { kind: 'reading', from: null, reachesMs: null, items: 4 },
      { kind: 'failed', reason: 'not-read', repositories: ['acme/site'] },
      { kind: 'paused', record: null, untilMs: 1, reason: 'rate-limit' },
    ];
    for (const record of states) {
      const [item] = sessionPullRequests([link('acme/site', 1)], [source({ record })]);
      expect(item?.outcome).toEqual({ kind: 'not-known', reason: 'not-read' });
    }
    const open = pull('acme/site', 1, null);
    const [old] = sessionPullRequests(
      [link('acme/site', 1)],
      [source({ record: ready([open], 500) }), source({ record: ready([open], 400) })],
    );
    expect(old?.outcome).toEqual({ kind: 'not-merged', asOfMs: 500 });
  });

  test('a merge read since wins over an older record, and needs no record', () => {
    const moments = {
      items: [
        {
          kind: 'merged-pull-request' as const,
          atMs: 9500,
          repository: 'Acme/Site',
          number: 2,
          title: 'x',
          url: null,
        },
        {
          kind: 'closed-issue' as const,
          atMs: 9600,
          repository: 'Acme/Site',
          number: 1,
          title: 'x',
          url: null,
        },
      ],
      olderLeftOut: false,
    };
    const activity = { merged: [], closed: [], readAt: 9900, latest: null, moments };
    for (const record of [ready([pull('acme/site', 2, null)]), source({}).record]) {
      const items = sessionPullRequests(
        [link('acme/site', 1), link('acme/site', 2)],
        [source({ record, activity })],
      );
      // An issue of the same number is no pull request.
      expect(items[0]?.outcome.kind).toBe('not-known');
      expect(items[1]?.outcome).toEqual({ kind: 'merged', atMs: 9500 });
    }
  });

  test('issues closed by it come from the cards of an open board, else it says why not', () => {
    const record = ready([pull('acme/site', 5, 700), pull('acme/engine', 5, 700)]);
    const url = 'https://github.com/ACME/site/pull/5';
    const cards = [
      issueCard(12, url),
      issueCard(11, url),
      issueCard(12, url),
      issueCard(13, url, { trackerState: 'open' }),
      issueCard(14, 'https://github.com/acme/engine/pull/5', { trackerState: 'unknown' }),
      issueCard(15, 'https://github.com/acme/site/pull/50'),
      issueCard(16, 'https://example.com/acme/site/pull/5'),
      issueCard(17, null),
      issueCard(18, url, { itemType: 'pull-request' }),
    ];
    const activity = {
      merged: [],
      closed: [],
      readAt: 9900,
      latest: null,
      moments: {
        items: [
          {
            kind: 'closed-issue' as const,
            atMs: 710,
            repository: 'acme/site',
            number: 11,
            title: 'x',
            url: null,
          },
        ],
        olderLeftOut: false,
      },
    };
    const repositories = ['acme/site', 'acme/engine'];
    const links = [link('acme/site', 5), link('acme/engine', 5)];
    const read = (more: Partial<PullRequestSource>) =>
      sessionPullRequests(links, [source({ repositories, record, ...more })]).map(
        (item) => item.closedIssues,
      );
    expect(read({ cards, activity })).toEqual([
      {
        kind: 'known',
        issues: [
          { repository: 'Acme/Site', number: 11, closedMs: 710 },
          { repository: 'Acme/Site', number: 12, closedMs: null },
        ],
      },
      { kind: 'not-known', reason: 'board-not-read' },
    ]);
    expect(read({ cards: [issueCard(17, null)] })[0]).toEqual({
      kind: 'not-known',
      reason: 'no-card',
    });
    expect(read({})[0]).toEqual({ kind: 'not-known', reason: 'board-not-read' });
  });
});

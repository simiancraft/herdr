import { describe, expect, test } from 'bun:test';
import type {
  LoadedRecordFile,
  RecordIo,
  SaveRecordResult,
} from '../../../../src/mods/simian-space/io/factory-records.ts';
import {
  emptyRepository,
  emptyStoredRecord,
  isNewerRecordFile,
  parseStoredRecord,
  type StoredRecord,
  serializeStoredRecord,
} from '../../../../src/mods/simian-space/model/factory/record-file.ts';
import type {
  PageItem,
  PageRequest,
  RecordPage,
} from '../../../../src/mods/simian-space/model/factory/record-page.ts';
import {
  fitRecord,
  MAX_RECORD_BYTES,
  RECORD_RETRY_MS,
  RECORD_UPDATE_INTERVAL_MS,
} from '../../../../src/mods/simian-space/model/factory/record-progress.ts';
import {
  FactoryRecords,
  MAX_RECORD_RUNS,
  type RecordFactory,
} from '../../../../src/mods/simian-space/runtime/factory-records.ts';

const BASE = Date.UTC(2026, 0, 5, 12);
const MINUTE = 60_000;

interface Repository {
  pulls: PageItem[];
  issues: PageItem[];
}

/** A made-up GitHub, a shared disk, and a clock, all in memory. */
class World {
  /** GitHub's clock. This computer's is `skew` ahead of it. */
  nowMs = BASE;
  skew = 0;
  maxBytes: number | undefined;
  visible = true;
  pageSize = 2;
  remaining = 4_000;
  readonly files = new Map<string, string>();
  readonly asides = new Map<string, string>();
  readonly repositories = new Map<string, Repository>();
  readonly requests: PageRequest[] = [];
  loads = 0;
  saves = 0;
  /** Runs before each answer; may change the world or return an answer of its own. */
  onPage: (request: PageRequest, index: number) => RecordPage | undefined = () => undefined;
  /** Runs before each save, for another window to write first. */
  beforeSave: () => void = () => {};
  unreadable = false;

  readonly io: RecordIo = {
    checking: () => false,
    load: (id) => {
      this.loads += 1;
      return Promise.resolve(this.load(id));
    },
    save: (record, expected) => {
      this.saves += 1;
      this.beforeSave();
      return Promise.resolve(this.save(record, expected));
    },
    page: (_machine, request) => {
      this.requests.push(request);
      const own = this.onPage(request, this.requests.length);
      return Promise.resolve(own ?? this.serve(request));
    },
  };

  records(owner = 'w-one'): FactoryRecords {
    return new FactoryRecords({
      io: this.io,
      visible: () => this.visible,
      now: () => this.nowMs + this.skew,
      owner,
      ...(this.maxBytes === undefined ? {} : { maxBytes: this.maxBytes }),
    });
  }

  repository(name: string, pulls: number, issues: number): Repository {
    const repo: Repository = {
      pulls: Array.from({ length: pulls }, (_, i) =>
        made(i + 1, -1_000 + i * 10, -900 + i * 10, i % 2 === 0 ? -800 + i * 10 : null),
      ),
      issues: Array.from({ length: issues }, (_, i) =>
        made(i + 1, -1_000 + i * 10, -900 + i * 10, null, i + 1),
      ),
    };
    this.repositories.set(name, repo);
    return repo;
  }

  stored(id = 'f-alpha'): StoredRecord | null {
    const text = this.files.get(id);
    return text === undefined ? null : parseStoredRecord(text, id);
  }

  private load(id: string): LoadedRecordFile {
    if (this.unreadable) return { kind: 'unreadable', text: null, preserved: false };
    const text = this.files.get(id);
    if (text === undefined) return { kind: 'missing' };
    const record = parseStoredRecord(text, id);
    if (record !== null) return { kind: 'ok', record, text };
    if (isNewerRecordFile(text)) return { kind: 'newer' };
    if (!this.asides.has(id)) this.asides.set(id, text);
    return { kind: 'unreadable', text, preserved: true };
  }

  private save(record: StoredRecord, expected: string | null): SaveRecordResult {
    const found = this.files.get(record.factoryId) ?? null;
    if (found !== expected) return { saved: false, reason: 'changed' };
    const text = serializeStoredRecord(record);
    this.files.set(record.factoryId, text);
    return { saved: true, text, bytes: text.length };
  }

  private serve(request: PageRequest): RecordPage {
    const repo = this.repositories.get(request.repository);
    if (repo === undefined) return { kind: 'not-read', reason: 'missing' };
    const all = request.kind === 'pulls' ? repo.pulls : repo.issues;
    const sorted =
      request.order === 'first'
        ? [...all].sort((a, b) => a.openedMs - b.openedMs)
        : [...all].sort((a, b) => b.updatedMs - a.updatedMs);
    const start = request.after === null ? 0 : Number(request.after.slice(1));
    const items = sorted.slice(start, start + this.pageSize);
    const end = start + items.length;
    return {
      kind: 'page',
      items,
      hasNextPage: end < sorted.length,
      endCursor: items.length > 0 ? `c${end}` : null,
      rateLimit: { remaining: this.remaining, resetMs: this.nowMs + 30 * MINUTE },
      serverMs: this.nowMs,
    };
  }
}

const ALPHA: RecordFactory = { id: 'f-alpha', machine: null, repositories: ['acme/widgets'] };

function made(
  number: number,
  openedMin: number,
  updatedMin: number,
  doneMin: number | null,
  points: number | null = null,
): PageItem {
  return {
    number,
    openedMs: BASE + openedMin * MINUTE,
    updatedMs: BASE + updatedMin * MINUTE,
    doneMs: doneMin === null ? null : BASE + doneMin * MINUTE,
    points,
  };
}

const notify = () => {};

describe('factory records: first reading', () => {
  test('reads every page oldest first, then one update, and is ready', async () => {
    const world = new World();
    world.repository('acme/widgets', 5, 3);
    const records = world.records();
    records.update([ALPHA]);
    expect(await records.turn(notify)).toBe(true);
    expect(world.requests.map((r) => [r.kind, r.order, r.after])).toEqual([
      ['pulls', 'first', null],
      ['pulls', 'first', 'c2'],
      ['pulls', 'first', 'c4'],
      ['issues', 'first', null],
      ['issues', 'first', 'c2'],
      ['pulls', 'update', null],
      ['issues', 'update', null],
    ]);
    const state = records.state('f-alpha');
    expect(state.kind).toBe('ready');
    if (state.kind !== 'ready') return;
    expect(state.record.pullRequests).toHaveLength(5);
    expect(state.record.issues.map((issue) => issue.points)).toEqual([1, 2, 3]);
    expect(state.readAtMs).toBe(BASE);
    expect(world.stored()?.lease).toBeNull();
    expect(world.stored()?.repositories[0]?.pullRequests).toHaveLength(5);
  });

  test('goes on from the kept cursor after a stop after page 2', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    world.onPage = (_request, index) => {
      if (index === 2) world.visible = false;
      return undefined;
    };
    const first = world.records();
    first.update([ALPHA]);
    await first.turn(notify);
    expect(world.requests).toHaveLength(2);
    // Page 2 arrived after Factories closed, so only page 1 was written.
    expect(world.stored()?.repositories[0]?.pullRequests).toHaveLength(2);
    expect(first.state('f-alpha')).toEqual({
      kind: 'reading',
      from: BASE - 1_000 * MINUTE,
      // Issues are not read yet, so how far everything reaches is not known.
      reachesMs: null,
      items: 2,
    });

    world.visible = true;
    world.onPage = () => undefined;
    const second = world.records();
    second.update([ALPHA]);
    await second.turn(notify);
    expect(world.requests[2]).toEqual({
      repository: 'acme/widgets',
      kind: 'pulls',
      order: 'first',
      after: 'c2',
    });
    const state = second.state('f-alpha');
    expect(state.kind === 'ready' ? state.record.pullRequests.length : null).toBe(6);
  });

  test('keeps what opens or changes during the first reading', async () => {
    const world = new World();
    const repo = world.repository('acme/widgets', 4, 0);
    world.onPage = (_request, index) => {
      if (index !== 2) return undefined;
      world.nowMs = BASE + 2 * MINUTE;
      repo.pulls.push(made(5, 1, 1, null));
      const old = repo.pulls[1];
      if (old !== undefined) repo.pulls[1] = { ...old, updatedMs: BASE + MINUTE, doneMs: BASE };
      return undefined;
    };
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    const state = records.state('f-alpha');
    expect(state.kind).toBe('ready');
    if (state.kind !== 'ready') return;
    expect(state.record.pullRequests.map((pull) => pull.number)).toEqual([1, 2, 3, 4, 5]);
    expect(state.record.pullRequests[1]?.mergedMs).toBe(BASE);
  });
});

describe('factory records: updates', () => {
  test('merge an old item that changed, by number, at most every 15 minutes', async () => {
    const world = new World();
    const repo = world.repository('acme/widgets', 2, 2);
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    const before = world.requests.length;

    world.nowMs = BASE + RECORD_UPDATE_INTERVAL_MS - 1;
    expect(records.due()).toBe(false);
    expect(await records.turn(notify)).toBe(false);
    expect(world.requests).toHaveLength(before);

    world.nowMs = BASE + RECORD_UPDATE_INTERVAL_MS;
    const old = repo.issues[0];
    if (old !== undefined) {
      repo.issues[0] = { ...old, updatedMs: world.nowMs - MINUTE, doneMs: world.nowMs - MINUTE };
    }
    await records.turn(notify);
    expect(world.requests.slice(before).every((r) => r.order === 'update')).toBe(true);
    const state = records.state('f-alpha');
    expect(state.kind).toBe('ready');
    if (state.kind !== 'ready') return;
    expect(state.record.issues).toHaveLength(2);
    expect(state.record.issues[0]?.closedMs).toBe(world.nowMs - MINUTE);
    expect(state.readAtMs).toBe(world.nowMs);
  });
});

describe('factory records: each kind keeps its own mark', () => {
  test('a pull request that changes while issues are read is not lost', async () => {
    const world = new World();
    const repo = world.repository('acme/widgets', 2, 2);
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);

    world.nowMs = BASE + RECORD_UPDATE_INTERVAL_MS;
    world.onPage = (request) => {
      if (request.kind !== 'issues') return undefined;
      // Twenty minutes pass between the two kinds: a pull request merges, then an issue moves.
      world.onPage = () => undefined;
      const at = world.nowMs;
      world.nowMs = at + 20 * MINUTE;
      const pull = repo.pulls[1];
      if (pull !== undefined) repo.pulls[1] = { ...pull, updatedMs: at + MINUTE, doneMs: at };
      const issue = repo.issues[0];
      if (issue !== undefined) repo.issues[0] = { ...issue, updatedMs: at + 19 * MINUTE };
      return undefined;
    };
    await records.turn(notify);
    await records.turn(notify);
    const state = records.state('f-alpha');
    expect(state.kind === 'ready' ? state.record.pullRequests[1]?.mergedMs : null).toBe(
      BASE + RECORD_UPDATE_INTERVAL_MS,
    );
  });
});

describe('factory records: failures', () => {
  test('stops without writing when current() turns false in the middle', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    const records = world.records();
    world.onPage = (_request, index) => {
      if (index === 2) records.update([]);
      return undefined;
    };
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.requests).toHaveLength(2);
    expect(world.stored()?.repositories[0]?.pullRequests).toHaveLength(2);
    expect(records.state('f-alpha')).toEqual({ kind: 'not-started' });
  });

  test('waits at least five minutes after a failed page and retries no sooner', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    world.onPage = (_request, index) => (index === 2 ? { kind: 'failed' } : undefined);
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.requests).toHaveLength(2);
    expect(records.state('f-alpha')).toEqual({
      kind: 'failed',
      reason: 'read-failed',
      repositories: ['acme/widgets'],
    });
    expect(world.stored()?.repositories[0]?.pullRequests).toHaveLength(2);
    expect(world.stored()?.lease).toBeNull();

    world.onPage = () => undefined;
    world.nowMs = BASE + RECORD_RETRY_MS - 1;
    await records.turn(notify);
    expect(world.requests).toHaveLength(2);
    world.nowMs = BASE + RECORD_RETRY_MS;
    await records.turn(notify);
    expect(world.requests[2]?.after).toBe('c2');
    expect(records.state('f-alpha').kind).toBe('ready');
  });

  test('treats a malformed page like a failure and keeps nothing of it', async () => {
    const world = new World();
    world.repository('acme/widgets', 2, 0);
    world.onPage = () => ({ kind: 'malformed' });
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.requests).toHaveLength(1);
    expect(records.state('f-alpha')).toMatchObject({ kind: 'failed', reason: 'read-failed' });
    expect(world.stored()?.repositories[0]?.pullRequests).toEqual([]);
  });

  test('pauses below 500 remaining until GitHub resets, and says when', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    world.remaining = 499;
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.requests).toHaveLength(1);
    const resetMs = BASE + 30 * MINUTE;
    expect(records.state('f-alpha')).toEqual({
      kind: 'paused',
      record: null,
      untilMs: resetMs,
      reason: 'rate-limit',
    });
    expect(world.stored()?.pausedUntilMs).toBe(resetMs);

    world.remaining = 4_000;
    world.nowMs = resetMs - 1;
    await records.turn(notify);
    expect(world.requests).toHaveLength(1);
    world.nowMs = resetMs;
    await records.turn(notify);
    expect(world.requests[1]?.after).toBe('c2');
  });

  test('names an unreadable repository and still reads the other one', async () => {
    const world = new World();
    world.repository('acme/widgets', 3, 1);
    const records = world.records();
    records.update([{ ...ALPHA, repositories: ['acme/widgets', 'acme/vanished'] }]);
    await records.turn(notify);
    expect(records.state('f-alpha')).toEqual({
      kind: 'failed',
      reason: 'not-read',
      repositories: ['acme/vanished'],
    });
    const widgets = world.stored()?.repositories.find((r) => r.name === 'acme/widgets');
    expect(widgets?.pullRequests).toHaveLength(3);
  });

  test('keeps a repository not read while the next run is under way', async () => {
    const world = new World();
    world.repository('acme/widgets', 1, 1);
    const records = world.records();
    records.update([{ ...ALPHA, repositories: ['acme/vanished', 'acme/widgets'] }]);
    await records.turn(notify);
    world.nowMs = BASE + RECORD_UPDATE_INTERVAL_MS;
    const seen: string[] = [];
    world.onPage = () => {
      seen.push(records.state('f-alpha').kind);
      return undefined;
    };
    await records.turn(notify);
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(['failed']));
  });

  test('names an unreadable repository even when the run then stops on the limit', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    world.remaining = 10;
    const records = world.records();
    records.update([{ ...ALPHA, repositories: ['acme/vanished', 'acme/widgets'] }]);
    await records.turn(notify);
    expect(records.state('f-alpha')).toEqual({
      kind: 'failed',
      reason: 'not-read',
      repositories: ['acme/vanished'],
    });
  });

  test('goes on at once with the next repository after a hidden window returns', async () => {
    const world = new World();
    world.repository('acme/widgets', 1, 0);
    world.repository('acme/gadgets', 1, 0);
    const records = world.records();
    records.update([{ ...ALPHA, repositories: ['acme/widgets', 'acme/gadgets'] }]);
    world.onPage = (request) => {
      if (request.repository === 'acme/gadgets') world.visible = false;
      return undefined;
    };
    await records.turn(notify);
    world.visible = true;
    world.onPage = () => undefined;
    await records.turn(notify);
    expect(records.state('f-alpha').kind).toBe('ready');
  });

  test('still waits when the reset time GitHub gives has already passed', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    world.onPage = () => ({
      kind: 'page',
      items: [],
      hasNextPage: true,
      endCursor: `c${world.requests.length}`,
      rateLimit: { remaining: 1, resetMs: BASE - MINUTE },
      serverMs: BASE,
    });
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    await records.turn(notify);
    expect(world.requests).toHaveLength(1);
    expect(records.state('f-alpha')).toMatchObject({
      kind: 'paused',
      untilMs: BASE + RECORD_RETRY_MS,
    });
  });

  test('sets a damaged file aside once and starts again', async () => {
    const world = new World();
    world.repository('acme/widgets', 1, 1);
    world.files.set('f-alpha', '{"version":1,"factory":"f-alpha"');
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.asides.get('f-alpha')).toBe('{"version":1,"factory":"f-alpha"');
    expect(records.state('f-alpha').kind).toBe('ready');
  });

  test('asks GitHub nothing when the file cannot be read or set aside', async () => {
    const world = new World();
    world.repository('acme/widgets', 1, 1);
    world.unreadable = true;
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.requests).toHaveLength(0);
    expect(records.state('f-alpha')).toMatchObject({ kind: 'failed', reason: 'unreadable-file' });
  });
});

describe('factory records: two windows', () => {
  test('takes the file another window changed instead of overwriting it', async () => {
    const world = new World();
    world.repository('acme/widgets', 4, 0);
    const other = world.records('w-two');
    other.update([ALPHA]);
    const mine = world.records('w-one');
    mine.update([ALPHA]);
    let written = '';
    world.beforeSave = () => {
      world.beforeSave = () => {};
      // The other window claims the file between this window's read and its write.
      const claimed = {
        factoryId: 'f-alpha',
        writtenMs: BASE + 5,
        lease: { owner: 'w-two', untilMs: BASE + 3 * MINUTE },
        pausedUntilMs: null,
        completeFromMs: null,
        listed: [],
        repositories: [],
      };
      written = serializeStoredRecord(claimed);
      world.files.set('f-alpha', written);
    };
    await mine.turn(notify);
    expect(world.requests).toHaveLength(0);
    expect(world.files.get('f-alpha')).toBe(written);
    // After a refused write this window waits before it tries again.
    world.nowMs = BASE + RECORD_RETRY_MS - 1;
    expect(await mine.turn(notify)).toBe(false);
    expect(world.requests).toHaveLength(0);
  });

  test('does not read a factory twice: the second window takes the newer file', async () => {
    const world = new World();
    world.repository('acme/widgets', 4, 2);
    const first = world.records('w-one');
    const second = world.records('w-two');
    first.update([ALPHA]);
    second.update([ALPHA]);
    await first.turn(notify);
    const after = world.requests.length;
    await second.turn(notify);
    expect(world.requests).toHaveLength(after);
    expect(second.state('f-alpha').kind).toBe('ready');
  });

  test('skips a factory another window is reading right now', async () => {
    const world = new World();
    world.repository('acme/widgets', 4, 2);
    world.files.set(
      'f-alpha',
      serializeStoredRecord({
        factoryId: 'f-alpha',
        writtenMs: BASE,
        lease: { owner: 'w-two', untilMs: BASE + MINUTE },
        pausedUntilMs: null,
        completeFromMs: null,
        listed: [],
        repositories: [],
      }),
    );
    const records = world.records('w-one');
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.requests).toHaveLength(0);
    world.nowMs = BASE + MINUTE;
    await records.turn(notify);
    expect(world.requests.length).toBeGreaterThan(0);
  });
});

describe('factory records: a failure another window made good', () => {
  test('is dropped when that window has finished the record', async () => {
    const world = new World();
    world.repository('acme/widgets', 2, 0);
    world.onPage = () => ({ kind: 'failed' });
    const mine = world.records('w-one');
    mine.update([ALPHA]);
    await mine.turn(notify);
    expect(mine.state('f-alpha').kind).toBe('failed');

    world.onPage = () => undefined;
    world.nowMs = BASE + RECORD_RETRY_MS;
    const other = world.records('w-two');
    other.update([ALPHA]);
    await other.turn(notify);
    const requests = world.requests.length;
    await mine.turn(notify);
    expect(world.requests).toHaveLength(requests);
    expect(mine.state('f-alpha').kind).toBe('ready');
  });
});

describe('factory records: a removed factory', () => {
  test('is not read twice while its earlier run is still waiting for a page', async () => {
    const world = new World();
    world.repository('acme/widgets', 4, 0);
    let running = 0;
    let most = 0;
    const { page } = world.io;
    const records = new FactoryRecords({
      io: {
        ...world.io,
        page: async (machine, request) => {
          running += 1;
          most = Math.max(most, running);
          const answer = await page(machine, request);
          running -= 1;
          return answer;
        },
      },
      visible: () => true,
      now: () => world.nowMs,
    });
    records.update([ALPHA]);
    let second: Promise<boolean> | undefined;
    world.onPage = (_request, index) => {
      if (index !== 1) return undefined;
      records.update([]);
      records.update([ALPHA]);
      expect(records.due()).toBe(false);
      second = records.turn(notify);
      return undefined;
    };
    await records.turn(notify);
    expect(await second).toBe(false);
    // The page that came too late was dropped; the same turn then read it again, once.
    expect(most).toBe(1);
    expect(records.state('f-alpha').kind).toBe('ready');
  });

  test('keeps its record and uses it again when it is added back', async () => {
    const world = new World();
    world.repository('acme/widgets', 4, 0);
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    records.update([]);
    expect(world.files.has('f-alpha')).toBe(true);
    const requests = world.requests.length;
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.requests).toHaveLength(requests);
    expect(records.state('f-alpha').kind).toBe('ready');
  });
});

describe('factory records: a computer clock that is wrong', () => {
  for (const [name, skew] of [
    ['20 minutes ahead', 20 * MINUTE],
    ['20 minutes behind', -20 * MINUTE],
  ] as const) {
    test(`${name} loses nothing and takes its marks from GitHub`, async () => {
      const world = new World();
      world.skew = skew;
      const repo = world.repository('acme/widgets', 4, 0);
      world.onPage = (_request, index) => {
        if (index !== 2) return undefined;
        world.nowMs = BASE + 2 * MINUTE;
        const old = repo.pulls[1];
        if (old !== undefined) repo.pulls[1] = { ...old, updatedMs: BASE + MINUTE, doneMs: BASE };
        return undefined;
      };
      const records = world.records();
      records.update([ALPHA]);
      await records.turn(notify);
      const state = records.state('f-alpha');
      expect(state.kind).toBe('ready');
      if (state.kind !== 'ready') return;
      expect(state.record.pullRequests[1]?.mergedMs).toBe(BASE);
      expect(state.readAtMs).toBe(BASE + 2 * MINUTE);
      expect(world.stored()?.repositories[0]?.pulls.sinceMs).toBeLessThanOrEqual(BASE + MINUTE);
      expect(world.stored()?.repositories[0]?.startedMs).toBe(BASE);
    });

    test(`${name} waits for a GitHub reset as long as GitHub means`, async () => {
      const world = new World();
      world.skew = skew;
      world.remaining = 499;
      world.repository('acme/widgets', 6, 0);
      const records = world.records();
      records.update([ALPHA]);
      await records.turn(notify);
      expect(records.state('f-alpha')).toMatchObject({
        kind: 'paused',
        untilMs: BASE + skew + 30 * MINUTE,
      });
    });
  }
});

describe('factory records: the size limit', () => {
  const full = async (maxBytes: number | undefined) => {
    const world = new World();
    world.pageSize = 100;
    world.maxBytes = maxBytes;
    world.repository('acme/widgets', 200, 0);
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    const bytes = world.files.get('f-alpha')?.length ?? 0;
    return { world, records, bytes };
  };

  test('keeps everything at the limit', async () => {
    const whole = await full(undefined);
    // The lease is released in the last write, so the largest write is a little bigger.
    const at = await full(whole.bytes + 100);
    expect(at.records.state('f-alpha')).toMatchObject({ kind: 'ready', completeFromMs: null });
    expect(at.world.stored()?.repositories[0]?.pullRequests).toHaveLength(200);
  });

  test('drops the oldest items past it and says from when the record is complete', async () => {
    const whole = await full(undefined);
    const limit = whole.bytes - 500;
    const cut = await full(limit);
    expect(cut.bytes).toBeLessThanOrEqual(limit);
    const state = cut.records.state('f-alpha');
    expect(state.kind).toBe('ready');
    if (state.kind !== 'ready') return;
    const from = state.completeFromMs;
    expect(from).not.toBeNull();
    if (from === null) return;
    const kept = state.record.pullRequests;
    expect(kept.length).toBeGreaterThan(100);
    expect(kept.length).toBeLessThan(200);
    // Every pull request with an event since the date is still there.
    const due = cut.world.repositories
      .get('acme/widgets')
      ?.pulls.filter((pull) => (pull.doneMs ?? pull.openedMs) >= from);
    expect(kept.map((pull) => pull.number)).toEqual(due?.map((pull) => pull.number) ?? []);
  });

  test('does not take a dropped item back when an update brings it', async () => {
    const whole = await full(undefined);
    const { world, records } = await full(whole.bytes - 500);
    const repo = world.repositories.get('acme/widgets');
    const dropped = repo?.pulls[0];
    expect(world.stored()?.repositories[0]?.pullRequests[0]?.number).toBeGreaterThan(1);
    world.nowMs = BASE + RECORD_UPDATE_INTERVAL_MS;
    if (repo !== undefined && dropped !== undefined) {
      repo.pulls[0] = { ...dropped, updatedMs: world.nowMs - MINUTE };
    }
    await records.turn(notify);
    expect(world.requests.at(-2)?.order).toBe('update');
    const numbers = world.stored()?.repositories[0]?.pullRequests.map((pull) => pull.number);
    expect(numbers).not.toContain(1);
  });

  test('cuts a record at the real limit of 1 MiB instead of failing', () => {
    const record: StoredRecord = {
      ...emptyStoredRecord('f-alpha'),
      repositories: [
        {
          ...emptyRepository('acme/widgets'),
          pullRequests: Array.from({ length: 40_000 }, (_, i) => ({
            number: i + 1,
            openedMs: BASE + i * 1000,
            mergedMs: BASE + i * 1000,
          })),
        },
      ],
    };
    expect(serializeStoredRecord(record).length).toBeGreaterThan(MAX_RECORD_BYTES);
    const fitted = fitRecord(record, MAX_RECORD_BYTES);
    expect(serializeStoredRecord(fitted).length).toBeLessThanOrEqual(MAX_RECORD_BYTES * 0.9);
    expect(serializeStoredRecord(fitted).length).toBeGreaterThan(MAX_RECORD_BYTES * 0.85);
    expect(fitted.completeFromMs).toBe(fitted.repositories[0]?.pullRequests[0]?.mergedMs ?? 0);
  });
});

describe('factory records: a file of a later version', () => {
  test('is left untouched, and GitHub is not asked', async () => {
    const world = new World();
    world.repository('acme/widgets', 4, 0);
    const later = '{"version":2,"factory":"f-alpha","shape":"unknown"}';
    world.files.set('f-alpha', later);
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    world.nowMs = BASE + RECORD_UPDATE_INTERVAL_MS;
    await records.turn(notify);
    records.update([{ ...ALPHA, repositories: ['acme/widgets', 'acme/gadgets'] }]);
    await records.turn(notify);
    expect(world.files.get('f-alpha')).toBe(later);
    expect(world.asides.size).toBe(0);
    expect(world.saves).toBe(0);
    expect(world.requests).toHaveLength(0);
    expect(records.state('f-alpha')).toMatchObject({ kind: 'failed', reason: 'newer-version' });
  });

  test('written by another window in the middle of a run ends it', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    const later = '{"version":2,"factory":"f-alpha"}';
    world.onPage = (_request, index) => {
      if (index === 2) world.files.set('f-alpha', later);
      return undefined;
    };
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.files.get('f-alpha')).toBe(later);
    expect(world.requests).toHaveLength(2);
    expect(records.state('f-alpha')).toMatchObject({ reason: 'newer-version' });
  });
});

describe('factory records: an exhausted budget', () => {
  test('is paused until the reset when GitHub gives it', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    world.onPage = () => ({ kind: 'rate-limited', retryInMs: 40 * MINUTE });
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    expect(records.state('f-alpha')).toEqual({
      kind: 'paused',
      record: null,
      untilMs: BASE + 40 * MINUTE,
      reason: 'rate-limit',
    });
    world.nowMs = BASE + 39 * MINUTE;
    await records.turn(notify);
    expect(world.requests).toHaveLength(1);
  });

  test('is paused until the next try when no reset is known, keeping the record', async () => {
    const world = new World();
    world.repository('acme/widgets', 2, 0);
    const records = world.records();
    records.update([ALPHA]);
    await records.turn(notify);
    world.nowMs = BASE + RECORD_UPDATE_INTERVAL_MS;
    world.onPage = () => ({ kind: 'rate-limited', retryInMs: null });
    await records.turn(notify);
    const state = records.state('f-alpha');
    expect(state).toMatchObject({
      kind: 'paused',
      untilMs: world.nowMs + RECORD_RETRY_MS,
      completeFromMs: null,
    });
    expect(state.kind === 'paused' ? state.record?.pullRequests.length : null).toBe(2);
  });
});

describe('factory records: a factory the user paused', () => {
  const PAUSED: RecordFactory = { ...ALPHA, repositories: [], paused: true };

  test('shows the stored record as stale and asks GitHub nothing', async () => {
    const world = new World();
    world.repository('acme/widgets', 3, 0);
    const earlier = world.records('w-one');
    earlier.update([ALPHA]);
    await earlier.turn(notify);
    const requests = world.requests.length;
    const text = world.files.get('f-alpha');

    world.nowMs = BASE + 60 * MINUTE;
    const records = world.records('w-two');
    records.update([PAUSED]);
    expect(await records.turn(notify)).toBe(true);
    const state = records.state('f-alpha');
    expect(state).toMatchObject({ kind: 'stale', reason: 'factory-paused', readAtMs: BASE });
    expect(state.kind === 'stale' ? state.record.pullRequests.length : null).toBe(3);
    expect(await records.turn(notify)).toBe(false);
    expect(world.requests).toHaveLength(requests);
    expect(world.files.get('f-alpha')).toBe(text);
  });

  test('stops a run at its next page and is read again when resumed', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    const records = world.records();
    world.onPage = (_request, index) => {
      if (index === 2) records.update([PAUSED]);
      return undefined;
    };
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.requests).toHaveLength(2);
    // An unfinished first reading is never shown as a record.
    expect(records.state('f-alpha').kind).toBe('reading');
    world.onPage = () => undefined;
    records.update([ALPHA]);
    await records.turn(notify);
    expect(records.state('f-alpha').kind).toBe('ready');
  });

  test('has nothing to show without a file', async () => {
    const world = new World();
    const records = world.records();
    records.update([PAUSED]);
    await records.turn(notify);
    expect(records.state('f-alpha')).toEqual({ kind: 'not-started' });
    expect(world.saves).toBe(0);
  });
});

describe('factory records: only while Factories is open', () => {
  test('touches neither disk nor GitHub while closed or hidden', async () => {
    const world = new World();
    world.repository('acme/widgets', 4, 2);
    world.visible = false;
    const records = world.records();
    records.update([ALPHA]);
    expect(records.due()).toBe(false);
    expect(await records.turn(notify)).toBe(false);
    expect(world.loads).toBe(0);
    expect(world.saves).toBe(0);
    expect(world.requests).toHaveLength(0);
  });

  test('reads at most two factories at once, and the next one when one ends', async () => {
    const world = new World();
    world.repository('acme/widgets', 2, 0);
    const factories = ['f-alpha', 'f-beta', 'f-gamma'].map((id) => ({ ...ALPHA, id }));
    let running = 0;
    let most = 0;
    const page = world.io.page;
    const io: RecordIo = {
      ...world.io,
      page: async (machine, request) => {
        running += 1;
        most = Math.max(most, running);
        await Promise.resolve();
        const answer = await page(machine, request);
        running -= 1;
        return answer;
      },
    };
    const records = new FactoryRecords({ io, visible: () => true, now: () => world.nowMs });
    records.update(factories);
    await records.turn(notify);
    expect(most).toBe(MAX_RECORD_RUNS);
    expect(records.state('f-gamma').kind).toBe('ready');
    expect(records.due()).toBe(false);
  });

  test('shows every record on disk in one turn, before GitHub answers for the first', async () => {
    const world = new World();
    world.repository('acme/widgets', 2, 0);
    const ids = ['f-a', 'f-b', 'f-c', 'f-d', 'f-e', 'f-f', 'f-g'];
    const factories = ids.map((id) => ({ ...ALPHA, id }));
    const earlier = world.records('w-one');
    earlier.update(factories);
    await earlier.turn(notify);

    // Two more have no record yet, and GitHub does not answer.
    const missing = ['f-new', 'f-newer'].map((id) => ({ ...ALPHA, id }));
    let answer = () => {};
    const asked = new Promise<void>((resolve) => {
      answer = resolve;
    });
    let requests = 0;
    const records = new FactoryRecords({
      io: {
        ...world.io,
        page: () => {
          requests += 1;
          answer();
          return new Promise(() => {});
        },
      },
      visible: () => true,
      now: () => world.nowMs,
      owner: 'w-two',
    });
    records.update([...missing, ...factories]);
    records.turn(notify).catch(() => {});
    await asked;
    expect(ids.map((id) => records.state(id).kind)).toEqual(ids.map(() => 'ready'));
    expect(requests).toBeLessThanOrEqual(MAX_RECORD_RUNS);
  });

  test('reads the file of a factory added while two others are still running', async () => {
    const world = new World();
    world.repository('acme/widgets', 2, 0);
    const late = { ...ALPHA, id: 'f-late' };
    const earlier = world.records('w-one');
    earlier.update([late]);
    await earlier.turn(notify);

    let started = () => {};
    const both = new Promise<void>((resolve) => {
      started = resolve;
    });
    let requests = 0;
    const page = () => {
      requests += 1;
      if (requests === MAX_RECORD_RUNS) started();
      return new Promise<never>(() => {});
    };
    const records = new FactoryRecords({
      io: { ...world.io, page },
      visible: () => true,
      now: () => world.nowMs,
      owner: 'w-two',
    });
    const busy = ['f-one', 'f-two'].map((id) => ({ ...ALPHA, id }));
    records.update(busy);
    records.turn(notify).catch(() => {});
    await both;
    expect(records.due()).toBe(false);
    records.update([...busy, late]);
    expect(records.due()).toBe(true);
    await records.turn(notify);
    expect(records.state('f-late').kind).toBe('ready');
    expect(requests).toBe(MAX_RECORD_RUNS);
  });

  test('stops at the next page when the window closes', async () => {
    const world = new World();
    world.repository('acme/widgets', 6, 0);
    const records = world.records();
    world.onPage = (_request, index) => {
      if (index === 1) records.close();
      return undefined;
    };
    records.update([ALPHA]);
    await records.turn(notify);
    expect(world.requests).toHaveLength(1);
    expect(world.stored()?.repositories[0]?.pullRequests).toEqual([]);
  });
});

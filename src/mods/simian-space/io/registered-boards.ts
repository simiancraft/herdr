import { BURNDOWN_BLUEPRINT } from '../model/blueprint.data.ts';
import { parseBoardUrl } from '../model/board-url.ts';
import { boardCounts, buildFactorySnapshot } from '../model/factory/snapshot.ts';
import { overviewCounts } from '../model/factory/totals.ts';
import type { Factory, RepositoryActivity } from '../model/types.ts';
import {
  type CacheDeps,
  loadCachedFactory,
  loadSummary,
  saveCachedFactory,
  saveSummary,
} from './cache.ts';
import type { Registration } from './factory-register.ts';
import { type ExecFn, fetchBoardPages } from './github.ts';
import { readRepositoryActivity } from './repository-activity.ts';

const BOARD_READ_INTERVAL_MS = 5 * 60_000;

interface Board {
  entry: Registration;
  counts: ReturnType<typeof boardCounts> | null;
  initial: boolean;
  notice: string | null;
  readAt: number | null;
  failure: string | null;
  failures: number;
  nextRead: number;
  nextActivity: number;
  history: RepositoryActivity | null;
  cached: boolean;
  fromCache: boolean;
}

interface Options {
  now?: () => number;
  cache?: CacheDeps;
  exec?: ExecFn;
  visible: () => boolean;
}

/** Feed from the existing visible clock. No timers or network work during render. */
export class RegisteredBoards {
  private boards = new Map<string, Board>();
  private selected: string | null = null;
  private generation = 0;
  private busy = false;
  private nextStart = 0;
  private urgent = false;
  private requested: Board | undefined;
  private readonly now: () => number;
  private readonly options: Options;
  private detail: Factory | null = null;

  constructor(options: Options) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  update(entries: readonly Registration[]) {
    const next = new Map<string, Board>();
    for (const entry of entries) {
      const old = this.boards.get(entry.id);
      if (old && old.entry.url === entry.url && old.entry.machine === entry.machine) {
        old.entry = entry;
        next.set(entry.id, old);
      } else
        next.set(entry.id, {
          entry,
          counts: null,
          initial: true,
          notice: null,
          readAt: null,
          failure: null,
          failures: 0,
          nextRead: 0,
          nextActivity: 0,
          history: null,
          cached: false,
          fromCache: false,
        });
    }
    if (this.selected !== null && next.get(this.selected) !== this.boards.get(this.selected))
      this.select(null);
    if (this.requested && next.get(this.requested.entry.id) !== this.requested)
      this.requested = undefined;
    this.boards = next;
  }

  async checked(id: string, pages: readonly unknown[]) {
    const row = this.boards.get(id);
    if (!row) return;
    const counts = boardCounts(pages, BURNDOWN_BLUEPRINT);
    if (row.counts?.repositories?.join(',') !== counts.repositories?.join(',')) {
      row.history = null;
      row.nextActivity = 0;
    }
    row.counts = counts;
    row.cached = true;
    row.initial = false;
    row.failure = null;
    row.failures = 0;
    row.fromCache = false;
    row.readAt = this.now();
    row.nextRead = row.readAt + BOARD_READ_INTERVAL_MS;
    await saveSummary(row.entry.url, row.entry.machine, row.readAt, counts, {
      ...this.options.cache,
      registrationId: id,
    });
  }

  reader(id: string) {
    return this.boards.get(id)?.entry.machine;
  }

  select(id: string | null) {
    if (id !== null && !this.boards.has(id)) return;
    if (this.selected === id) return;
    this.generation++;
    this.requested = undefined;
    this.selected = id;
    this.detail = null;
    this.urgent = id !== null;
    const row = id === null ? null : this.boards.get(id);
    if (row) row.cached = false;
  }

  retryDue(now: number) {
    if (this.busy) return false;
    for (const row of this.boards.values()) {
      if (row.failures && row.nextRead <= now) return true;
    }
    return false;
  }

  retry(id?: string) {
    if (id && this.selected === null) this.requested = this.boards.get(id);
    if (this.selected !== null) this.urgent = true;
  }

  moreInitial() {
    return (
      (this.selected === null && Array.from(this.boards.values()).some((b) => b.initial)) ||
      this.dueActivity() !== undefined
    );
  }

  /** True while a factory is open and another's saved counts have not been looked at. */
  othersUnread() {
    return (
      this.selected !== null &&
      Array.from(this.boards.values()).some((b) => !b.cached && b.entry.id !== this.selected)
    );
  }

  /** Read only local summaries. Do not fetch or parse full boards on the home screen. */
  async restoreSummaries() {
    let changed = false;
    for (const row of this.boards.values()) {
      const { id, url, machine } = row.entry;
      if (row.cached || id === this.selected) continue;
      const saved = await loadSummary(url, machine, { ...this.options.cache, registrationId: id });
      if (!saved || this.boards.get(id) !== row || row.cached || id === this.selected) continue;
      row.cached = true;
      this.applySummary(row, saved, false, this.now());
      changed = true;
    }
    return changed;
  }

  private applySummary(
    row: Board,
    saved: NonNullable<Awaited<ReturnType<typeof loadSummary>>>,
    selected: boolean,
    now: number,
  ) {
    row.fromCache = true;
    row.readAt = saved.time;
    row.counts = saved.counts;
    const due = Math.min(now, saved.time) + BOARD_READ_INTERVAL_MS;
    row.nextRead = due <= now ? 0 : due;
    if (!selected && row.nextRead > 0) row.initial = false;
  }

  needsCache() {
    return this.selected === null
      ? Array.from(this.boards.values()).some((b) => !b.cached)
      : this.boards.get(this.selected)?.cached === false;
  }

  snapshot() {
    return {
      rows: Array.from(this.boards.values(), (b) => ({
        entry: b.entry,
        history: b.history,
        counts: b.counts,
        notice: b.notice,
        readAt: b.readAt,
        failure: b.failure,
        fromCache: b.fromCache,
      })),
      detail: this.detail,
    };
  }

  /** At most one cache or network operation per call. Selection takes priority. */
  async tick(): Promise<boolean> {
    if (this.busy || !this.options.visible()) return false;
    const now = this.now();
    const active = this.selected === null ? null : this.boards.get(this.selected);
    const rows = active ? [active] : Array.from(this.boards.values());
    const row =
      rows.find((b) => !b.cached) ??
      this.requested ??
      rows.find((b) => b.initial) ??
      (this.urgent
        ? active
        : (Array.from(this.boards.values()).find((b) => b.failures && b.nextRead <= now) ??
          (now < this.nextStart
            ? null
            : rows.reduce<Board | null>(
                (oldest, b) =>
                  b.nextRead <= now && (!oldest || b.nextRead < oldest.nextRead) ? b : oldest,
                null,
              ))));
    if (!row) return this.readActivity();
    const selected = row === active;
    const generation = this.generation;
    const { id, url, machine } = row.entry;
    const current = () =>
      generation === this.generation && this.boards.get(id) === row && this.options.visible();
    const cache = { ...this.options.cache, registrationId: id };
    this.busy = true;
    try {
      if (!row.cached) {
        const saved = await loadSummary(url, machine, cache);
        if (!current()) return false;
        const prior = selected || !saved ? await loadCachedFactory(url, machine, cache) : null;
        if (!current()) return false;
        row.cached = true;
        if (!(prior || saved)) return false;
        if (saved && (!prior || saved.time >= prior.fetchedAtMs)) {
          this.applySummary(row, saved, selected, now);
        }
        if (!prior) return true;
        if (selected) this.detail = { ...prior.factory, id, fromCache: true };
        if (row.readAt === null || prior.fetchedAtMs > row.readAt) {
          const counts = overviewCounts(prior.factory);
          row.counts = { ...counts, phases: { Unassigned: counts.open } };
          row.fromCache = true;
          row.readAt = prior.fetchedAtMs;
          const due = Math.min(now, prior.fetchedAtMs) + BOARD_READ_INTERVAL_MS;
          row.nextRead = due <= now ? 0 : due;
          if (!selected && row.nextRead > 0) row.initial = false;
        }
        return true;
      }
      if (row === this.requested) this.requested = undefined;
      const target = parseBoardUrl(url);
      if (!target) throw new Error('Invalid board address.');
      this.nextStart = now + 15000;
      const pages = await fetchBoardPages(target, {
        machine,
        summary: !selected,
        deadlineMs: Date.now() + 30000,
        current,
        ...(this.options.exec ? { execFn: this.options.exec } : {}),
      });
      if (!current()) return false;
      const time = this.now();
      const counts = boardCounts(pages, BURNDOWN_BLUEPRINT);
      let notice: string | null = null;
      let nextDetail: Factory | null = null;
      if (selected) {
        const factory = buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, time, { id });
        const result = await saveCachedFactory({ url, machine, fetchedAtMs: time, factory }, cache);
        if (!current()) return false;
        nextDetail = factory;
        if (!result.saved)
          notice =
            result.reason === 'too-large'
              ? 'Board exceeds the 1 MiB cache limit. Only counts are saved.'
              : 'Could not cache this board.';
      }
      const saved = await saveSummary(url, machine, time, counts, cache);
      if (!current()) return false;
      if (nextDetail) this.detail = nextDetail;
      row.notice = saved.saved ? notice : 'Could not save board counts.';
      row.initial = false;
      if (row.counts?.repositories?.join(',') !== counts.repositories?.join(',')) {
        row.nextActivity = 0;
        row.history = null;
      }
      row.counts = counts;
      row.fromCache = false;
      row.readAt = time;
      row.failure = null;
      row.failures = 0;
      row.nextRead = time + BOARD_READ_INTERVAL_MS;
      this.urgent = false;
      return true;
    } catch (error) {
      if (!current()) return false;
      row.cached = true;
      row.initial = false;
      row.failure = error instanceof Error ? error.message : 'Board unavailable.';
      row.nextRead = this.now() + ([20000, 60000][row.failures++] ?? BOARD_READ_INTERVAL_MS);
      this.urgent = false;
      return true;
    } finally {
      this.busy = false;
    }
  }

  private dueActivity() {
    const now = this.now();
    return Array.from(this.boards.values()).find(
      (b) => b.counts?.repositories?.length && b.nextActivity <= now,
    );
  }

  private async readActivity() {
    const row = this.dueActivity();
    const repositories = row?.counts?.repositories;
    if (!(row && repositories)) return false;
    const generation = this.generation;
    const current = () =>
      generation === this.generation &&
      this.boards.get(row.entry.id) === row &&
      this.options.visible();
    this.busy = true;
    try {
      const history = await readRepositoryActivity(repositories, {
        current,
        now: this.now(),
        machine: row.entry.machine,
        run: this.options.exec,
      });
      if (!current()) return false;
      row.history = history;
    } catch {
      if (!current()) return false;
      // An incomplete search is unknown. Never replace it with an all-zero series.
      row.history = null;
    } finally {
      this.busy = false;
    }
    row.nextActivity = this.now() + 15 * 60_000;
    return true;
  }
}

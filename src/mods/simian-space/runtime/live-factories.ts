import type { FactoryLoaderHost } from '../io/async-host.ts';
import { createRecordIo } from '../io/factory-records.ts';
import { type Registration, readRegister } from '../io/factory-register.ts';
import { isWindowVisible } from '../io/herdr.ts';
import { RegisteredBoards } from '../io/registered-boards.ts';
import {
  completeFactoryLoad,
  type FactoryLoadState,
  failFactoryLoad,
} from '../model/factory/load.ts';
import { type FactoryRecordState, repositoryKey } from '../model/factory/record-progress.ts';
import type { Factory } from '../model/types.ts';
import { FactoryRecords } from './factory-records.ts';

type Row = ReturnType<RegisteredBoards['snapshot']>['rows'][number];

/** A visit owns its outstanding reads. Switching tabs or entering Demo invalidates the visit. */
export class LiveFactories {
  allPaused = false;
  factories: Factory[] | null = null;
  /**
   * Every repository a board names, in lower case and in order; the same array until one comes or
   * goes. A paused factory's board is not read, so its repositories are not among them.
   */
  repositories: readonly string[] = [];
  registeredIds: string[] | null = null;
  state: FactoryLoadState = { kind: 'never-loaded' };
  cacheNotice: string | null = null;
  notice: string | null = null;
  private open = false;
  private selected: string | null = null;
  private serial = 0;
  registerState: 'pending' | 'ready' | 'failed' = 'pending';

  private closed = false;
  private loading = false;
  private reading: ReturnType<typeof readRegister> | null = null;
  private registeredCount = 0;
  private pausedEntries: readonly Registration[] = [];

  get registerStatus() {
    return this.registerState === 'ready' ? this.registeredCount : this.registerState;
  }

  readLocal() {
    this.reading ??= readRegister().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  /** Local startup outlives a tab change. Only an open visit can start polling. */
  prime(host: FactoryLoaderHost) {
    if (this.closed || this.loading || this.registerState !== 'pending') return;
    this.loading = true;
    host.spawn(async (task) => {
      try {
        const register = await this.readLocal();
        if (this.closed || this.registerState !== 'pending') return;
        this.update(register.entries);
        if (!register.entries.length && register.revision === null) this.factories = null;
        this.boards.select(this.selected);
        task.notify();
        if ((await this.boards.restoreSummaries()) && !this.closed) {
          this.publish();
          task.notify();
        }
      } catch {
        if (!this.closed && this.registerState === 'pending') {
          this.registerFailed();
          task.notify();
        }
      } finally {
        this.loading = false;
        if (this.open) this.refresh(task);
      }
    });
  }

  registerFailed() {
    this.registerState = 'failed';
    this.notice = 'Cannot read the factory register. Saved boards have been left in place.';
    this.state = { kind: 'failed', failure: this.notice };
  }
  private running = false;
  private queued = false;
  private readonly boards = new RegisteredBoards({ visible: () => this.open && isWindowVisible() });
  /** Pull requests and issues of each factory, read only while Factories is open. */
  private readonly records = new FactoryRecords({
    io: createRecordIo(),
    visible: () => this.open && isWindowVisible(),
  });

  reader(id: string) {
    return this.boards.reader(id);
  }

  /** What is known of a factory's record of pull requests and issues. */
  recordState(id: string): FactoryRecordState {
    return this.records.state(id);
  }

  recordRepositories(id: string): readonly string[] {
    return this.records.repositories(id);
  }

  retryRecord(id: string, host: FactoryLoaderHost) {
    this.records.retry(id);
    this.readRecords(host);
  }

  visit(open: boolean, id: string | null, host: FactoryLoaderHost) {
    if (open === this.open && id === this.selected) return;
    this.open = open;
    this.selected = id;
    this.serial++;
    this.boards.select(id);
    if (open) {
      this.state = id ? { kind: 'loading', previous: null } : { kind: 'never-loaded' };
      this.refresh(host);
    }
  }

  close() {
    this.closed = true;
    this.open = false;
    this.serial++;
    this.boards.update([]);
    this.records.close();
  }

  update(entries: readonly Registration[]) {
    this.registerState = 'ready';
    this.registeredCount = entries.length;
    this.registeredIds = entries.map((entry) => entry.id);
    if (this.notice) this.state = { kind: 'never-loaded' };
    this.notice = null;
    this.allPaused = entries.length > 0 && entries.every((entry) => entry.paused);
    this.pausedEntries = entries.filter((e) => e.paused);
    this.boards.update(entries.filter((e) => !e.paused));
    this.publish();
  }

  async checked(id: string, pages: readonly unknown[]) {
    await this.boards.checked(id, pages);
    this.publish();
  }

  retryDue(now: number) {
    return this.open && !this.running && this.boards.retryDue(now);
  }

  refresh(host: FactoryLoaderHost, manual = false, id?: string) {
    if (!(this.open && isWindowVisible())) return;
    if (this.loading) return;
    if (this.registerState !== 'ready') {
      if (manual) this.registerState = 'pending';
      this.prime(host);
      return;
    }
    if (manual && this.registerState === 'ready') this.boards.retry(id);
    this.readRecords(host);
    if (this.running) {
      this.queued = true;
      return;
    }
    this.running = true;
    const serial = this.serial;
    host.spawn(async (task) => {
      try {
        if (!this.factories) return;
        // Saved counts of the others name their repositories, which their records need.
        if (this.boards.othersUnread() && (await this.boards.restoreSummaries())) {
          if (this.serial !== serial || !isWindowVisible()) return;
          this.publish();
          this.readRecords(task);
          task.notify();
        }
        while (this.boards.needsCache()) {
          const changed = await this.boards.tick();
          if (this.serial !== serial || !isWindowVisible()) return;
          if (changed) {
            this.publish();
            this.readRecords(task);
            task.notify();
          }
        }
        do {
          if (this.serial !== serial || !isWindowVisible()) return;
          const changed = await this.boards.tick();
          if (!changed || this.serial !== serial) return;
          this.publish();
          this.readRecords(task);
          task.notify();
        } while (this.boards.moreInitial());
      } catch {
        if (this.serial !== serial) return;
        this.notice = 'Could not refresh the boards. Saved boards have been left in place.';
        this.state = { kind: 'failed', failure: this.notice };
        task.notify();
      } finally {
        this.running = false;
        if (this.queued) {
          this.queued = false;
          this.refresh(task);
        }
      }
    });
  }

  /** Also called whenever a board has named its repositories, which the records wait for. */
  private readRecords(host: FactoryLoaderHost) {
    if (!this.records.due()) return;
    host.spawn(async (task) => {
      if (await this.records.turn(() => task.notify())) task.notify();
    });
  }

  private publish() {
    const { rows, detail } = this.boards.snapshot();
    const names = [
      ...new Set(rows.flatMap((row) => (row.counts?.repositories ?? []).map(repositoryKey))),
    ].sort();
    if (names.join('\n') !== this.repositories.join('\n')) this.repositories = names;
    this.records.update([
      ...rows.map((row) => ({
        id: row.entry.id,
        machine: row.entry.machine,
        repositories: row.counts?.repositories ?? [],
      })),
      // A paused factory is not on the boards, but its record on disk is still shown.
      ...this.pausedEntries.map(({ id, machine }) => ({
        id,
        machine,
        repositories: [],
        paused: true,
      })),
    ]);
    this.factories = rows.map((row) =>
      row.entry.id === detail?.id
        ? {
            ...detail,
            name: row.entry.name,
            staleError: row.failure,
            summary: row.counts,
            repositoryActivity: row.history,
          }
        : summaryFactory(row),
    );
    const selected = rows.find((r) => r.entry.id === this.selected);
    this.cacheNotice = selected?.notice ?? null;
    if (!selected) return;
    const current = this.factories.find((f) => f.id === detail?.id);
    this.state = current
      ? completeFactoryLoad(current, current.refreshedAtMs)
      : { kind: 'loading', previous: null };
    if (selected.failure) this.state = failFactoryLoad(this.state, selected.failure);
  }
}

function summaryFactory({ entry, counts, readAt, failure, history, fromCache }: Row): Factory {
  return {
    id: entry.id,
    name: entry.name,
    summary: counts,
    fromCache,
    repositoryActivity: history,
    boardLabel: entry.url,
    repository: '',
    sourceLabel: 'GitHub Projects',
    refreshedAtMs: readAt ?? 0,
    boardUpdatedAtMs: counts?.line?.boardAt ?? null,
    blueprintVersion: '',
    blueprintMismatchNote: null,
    staleError: failure,
    lineState: 'unknown',
    pauseReason: null,
    driverLabel: null,
    workforceOccupied: null,
    workforceCapacity: null,
    phases: [],
    stations: [],
    cards: [],
    unclassifiedCardIds: [],
    decisionCount: counts?.review ?? 0,
    discrepancyCount: 0,
  };
}

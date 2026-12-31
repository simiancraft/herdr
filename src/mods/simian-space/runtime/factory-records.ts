/**
 * Keeps every registered factory's record of pull requests and issues: reads the file, asks
 * GitHub page by page, and writes after every page. Only orchestrates; what a page means is
 * decided in `model/factory/record-progress.ts`.
 *
 * Rules kept here: nothing runs unless `visible()` (Factories open and the window shown); every
 * file on disk is read before GitHub is asked for the first page; at most two factories at
 * once, and the next one starts when one ends; every page checks `current()` before it writes; a low rate limit
 * pauses until GitHub's reset; a paused factory's file is read and GitHub is not asked; a file
 * of a later version is left alone; a failure waits at least five minutes and is never retried in a
 * loop; and the file is read again before every run so two windows take the newer state, while
 * a lease in the file keeps the second window from reading the same factory at the same time.
 */

import type { LoadedRecordFile, RecordIo } from '../io/factory-records.ts';
import {
  emptyStoredRecord,
  newerRecord,
  type RepositoryRecord,
  type StoredRecord,
} from '../model/factory/record-file.ts';
import type { RateLimit, RecordKind, RecordPage } from '../model/factory/record-page.ts';
import {
  applyFirstPage,
  applyUpdatePage,
  type FactoryRecordState,
  finishUpdate,
  firstReadingRequest,
  fitRecord,
  hasWork,
  MAX_RECORD_BYTES,
  NO_NOTES,
  pausedFactoryState,
  RECORD_LEASE_MS,
  RECORD_RETRY_MS,
  type RecordNotes,
  rateLimitLow,
  recordState,
  replaceRepository,
  repositoryKey,
  repositoryOf,
  updateDue,
  updateRequest,
  withRepositories,
} from '../model/factory/record-progress.ts';

/** A factory as the records see it: where to read and which repositories. */
export interface RecordFactory {
  readonly id: string;
  readonly machine: string | null;
  readonly repositories: readonly string[];
  /** The user paused it: show what is on disk and ask GitHub nothing. */
  readonly paused?: boolean;
}

interface Options {
  readonly io: RecordIo;
  readonly visible: () => boolean;
  readonly now?: () => number;
  readonly owner?: string;
  /** Size limit of one record file, for tests. */
  readonly maxBytes?: number;
}

interface Slot {
  factory: RecordFactory;
  stored: StoredRecord | null;
  text: string | null;
  loaded: boolean;
  /** A later version wrote the file: this window leaves it and GitHub alone. */
  newer: boolean;
  nextMs: number;
  notes: RecordNotes;
  generation: number;
}

type Outcome = 'done' | 'not-read' | 'stop';

/** At most this many factories are read at the same time. */
export const MAX_RECORD_RUNS = 2;

const KINDS: readonly RecordKind[] = ['pulls', 'issues'];

/** The records of all registered factories in one window. */
export class FactoryRecords {
  private slots = new Map<string, Slot>();
  private readonly machinePauses = new Map<string, number>();
  /** Ids with a run in flight; a run outlives the slot of a removed factory until its page. */
  private readonly running = new Set<string>();
  private closed = false;
  private readonly now: () => number;
  private readonly owner: string;
  private readonly options: Options;

  constructor(options: Options) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.owner = options.owner ?? `w-${Date.now().toString(36)}-${Math.random().toString(36)}`;
  }

  /** Sets the factories to keep. A removed factory's file stays on disk for when it returns. */
  update(factories: readonly RecordFactory[]): void {
    const next = new Map<string, Slot>();
    for (const factory of factories) {
      const old = this.slots.get(factory.id);
      if (old === undefined) {
        next.set(factory.id, {
          factory,
          stored: null,
          text: null,
          loaded: false,
          newer: false,
          nextMs: 0,
          notes: NO_NOTES,
          generation: 0,
        });
        continue;
      }
      if (
        old.factory.machine !== factory.machine ||
        old.factory.paused !== factory.paused ||
        keysOf(old.factory.repositories) !== keysOf(factory.repositories)
      ) {
        old.generation += 1;
        if (!old.newer) old.notes = NO_NOTES;
        old.nextMs = 0;
      }
      old.factory = factory;
      next.set(factory.id, old);
    }
    this.slots = next;
  }

  /** What the view may say about one factory's record now. */
  state(id: string): FactoryRecordState {
    const slot = this.slots.get(id);
    if (slot === undefined) return { kind: 'not-started' };
    const machinePause = this.machinePauses.get(machineKey(slot.factory.machine)) ?? null;
    // An unopened file may hold a record: "not started" would be a claim.
    if (!slot.loaded && slot.stored === null && slot.notes === NO_NOTES) {
      if (!slot.factory.paused && slot.factory.repositories.length === 0) {
        return { kind: 'waiting', on: 'board' };
      }
      if ((machinePause ?? 0) <= this.now()) return { kind: 'waiting', on: 'file' };
    }
    if (slot.factory.paused) return pausedFactoryState(slot.stored, slot.notes);
    const notes =
      machinePause === null
        ? slot.notes
        : { ...slot.notes, pausedUntilMs: Math.max(machinePause, slot.notes.pausedUntilMs ?? 0) };
    return recordState(slot.stored, slot.factory.repositories, notes, this.now());
  }

  /** The repositories a factory's record joins. */
  repositories(id: string): readonly string[] {
    return this.slots.get(id)?.factory.repositories ?? [];
  }

  /** Asks again now for a factory whose reading failed. */
  retry(id: string): void {
    const slot = this.slots.get(id);
    if (slot === undefined || slot.newer) return;
    slot.generation += 1;
    slot.notes = NO_NOTES;
    slot.loaded = false;
    slot.nextMs = 0;
  }

  /** True when a turn would read at least one file or start at least one run. */
  due(): boolean {
    return this.nextUnread() !== undefined || this.nextRun() !== undefined;
  }

  /**
   * Reads the files not read yet, so that every record on disk is shown at once, then runs the
   * factories that still need GitHub, two at a time, until none is due. `notify` is called
   * whenever `state` says something new. Returns whether anything changed.
   */
  async turn(notify: () => void): Promise<boolean> {
    if (!this.due()) return false;
    let changed = false;
    // Each is taken once per turn; whatever becomes due again waits for the next one.
    const opened = new Set<Slot>();
    const ran = new Set<Slot>();
    const each = async (
      next: () => Slot | undefined,
      act: (slot: Slot, current: () => boolean) => Promise<boolean>,
    ) => {
      for (let slot = next(); slot !== undefined; slot = next()) {
        const chosen = slot;
        if (!(await this.run(chosen, (current) => act(chosen, current)))) continue;
        changed = true;
        notify();
      }
    };
    await each(
      () => this.nextUnread(opened),
      (slot, current) => this.open(slot, current),
    );
    const work = () =>
      each(
        () => this.nextRun(ran),
        (slot, current) => this.runSlot(slot, current, notify),
      );
    await Promise.all(Array.from({ length: MAX_RECORD_RUNS }, work));
    return changed;
  }

  /** Stops every run at its next page and starts no more. */
  close(): void {
    this.closed = true;
  }

  /** The next factory whose file has not been read; that needs no place among the runs. */
  private nextUnread(taken?: Set<Slot>): Slot | undefined {
    return this.take((slot) => !slot.loaded, taken);
  }

  /** The next factory to run, while there is a place for it. */
  private nextRun(taken?: Set<Slot>): Slot | undefined {
    return this.running.size < MAX_RECORD_RUNS ? this.take(() => true, taken) : undefined;
  }

  /** Finds the first due factory that fits and is not in `taken`, and adds it there. */
  private take(fits: (slot: Slot) => boolean, taken?: Set<Slot>): Slot | undefined {
    const found = this.dueSlots(this.now()).find((slot) => fits(slot) && !taken?.has(slot));
    if (found !== undefined) taken?.add(found);
    return found;
  }

  private dueSlots(nowMs: number): Slot[] {
    if (this.closed || !this.options.visible() || this.options.io.checking()) return [];
    const due: Slot[] = [];
    for (const slot of this.slots.values()) {
      if (this.running.has(slot.factory.id) || slot.newer || slot.nextMs > nowMs) continue;
      if (slot.factory.paused) {
        // Its file is read once, for the view.
        if (!slot.loaded) due.push(slot);
        continue;
      }
      if (slot.factory.repositories.length === 0) continue;
      if ((this.machinePauses.get(machineKey(slot.factory.machine)) ?? 0) > nowMs) continue;
      if ((slot.stored?.pausedUntilMs ?? 0) > nowMs) continue;
      if (slot.loaded && !hasWork(slot.stored, slot.factory.repositories, nowMs)) continue;
      due.push(slot);
    }
    return due;
  }

  private async run(
    slot: Slot,
    act: (current: () => boolean) => Promise<boolean>,
  ): Promise<boolean> {
    const generation = slot.generation;
    const id = slot.factory.id;
    const current = () =>
      !this.closed &&
      this.options.visible() &&
      !this.options.io.checking() &&
      this.slots.get(id) === slot &&
      slot.generation === generation;
    this.running.add(id);
    try {
      return await act(current);
    } catch {
      if (!current()) return false;
      slot.notes = { ...slot.notes, failure: 'read-failed' };
      slot.nextMs = this.now() + RECORD_RETRY_MS;
      return true;
    } finally {
      this.running.delete(id);
    }
  }

  /** Takes the file on disk into the slot. Returns false when the run ended meanwhile. */
  private async open(slot: Slot, current: () => boolean): Promise<boolean> {
    const loaded = await this.options.io.load(slot.factory.id);
    if (!current()) return false;
    if (loaded.kind === 'newer') return leaveNewer(slot);
    if (!adopt(slot, loaded, false)) {
      slot.notes = { ...NO_NOTES, failure: 'unreadable-file' };
      slot.nextMs = this.now() + RECORD_RETRY_MS;
      return true;
    }
    slot.loaded = true;
    // Another window finished the work: what this one failed at no longer holds.
    if (
      loaded.kind === 'ok' &&
      slot.stored === loaded.record &&
      !hasWork(slot.stored, slot.factory.repositories, this.now())
    ) {
      slot.notes = NO_NOTES;
    }
    return true;
  }

  private async runSlot(slot: Slot, current: () => boolean, notify: () => void): Promise<boolean> {
    // The file may have been read a while ago; another window may have written it since.
    if (!(await this.open(slot, current))) return false;
    if (slot.newer || slot.nextMs > this.now() || slot.factory.paused) return true;
    const nowMs = this.now();
    const lease = slot.stored?.lease ?? null;
    if (lease !== null && lease.owner !== this.owner && lease.untilMs > nowMs) {
      // Another window is reading this factory; take its file again once its claim ends.
      slot.nextMs = lease.untilMs;
      return true;
    }
    const pausedUntilMs = slot.stored?.pausedUntilMs ?? null;
    if (pausedUntilMs !== null && pausedUntilMs > nowMs) return true;
    const names = slot.factory.repositories;
    if (!hasWork(slot.stored, names, nowMs)) return true;
    // A repository that was not read stays so until it is read again.
    slot.notes = { ...NO_NOTES, notRead: slot.notes.notRead };
    const known = withRepositories(slot.stored ?? emptyStoredRecord(slot.factory.id), names);
    const start = { ...known, listed: [...new Set(names.map(repositoryKey))] };
    if (!(await this.write(slot, { ...start, pausedUntilMs: null }, true, current))) return true;
    notify();
    for (const name of names) {
      const outcome = await this.readRepository(slot, name, current, notify);
      if (outcome === 'stop') return true;
      const key = repositoryKey(name);
      const others = slot.notes.notRead.filter((entry) => entry !== key);
      slot.notes = { ...slot.notes, notRead: outcome === 'not-read' ? [...others, key] : others };
    }
    if (slot.stored !== null) await this.write(slot, slot.stored, false, current);
    if (slot.notes.notRead.length > 0) slot.nextMs = this.now() + RECORD_RETRY_MS;
    return true;
  }

  private async readRepository(
    slot: Slot,
    name: string,
    current: () => boolean,
    notify: () => void,
  ): Promise<Outcome> {
    for (;;) {
      const repo = repositoryOf(slot.stored, name);
      const request = firstReadingRequest(repo);
      if (request === null) break;
      const page = await this.options.io.page(slot.factory.machine, request);
      if (!current()) return 'stop';
      if (page.kind === 'not-read') return 'not-read';
      if (page.kind !== 'page') return await this.refused(slot, page, current);
      // GitHub's clock marks where the first update starts, never this computer's.
      const grown = applyFirstPage(repo, request.kind, page, page.serverMs);
      if (!(await this.writePage(slot, grown, page, current))) return 'stop';
      notify();
      if (rateLimitLow(page.rateLimit)) return 'stop';
    }
    const updateMs = this.now();
    if (!updateDue(repositoryOf(slot.stored, name), updateMs)) return 'done';
    const newest: Record<RecordKind, number | null> = { pulls: null, issues: null };
    let asOfMs: number | null = null;
    for (const kind of KINDS) {
      let after: string | null = null;
      for (;;) {
        const repo = repositoryOf(slot.stored, name);
        const page = await this.options.io.page(
          slot.factory.machine,
          updateRequest(repo, kind, after),
        );
        if (!current()) return 'stop';
        if (page.kind === 'not-read') return 'not-read';
        if (page.kind !== 'page') return await this.refused(slot, page, current);
        asOfMs ??= page.serverMs;
        const applied = applyUpdatePage(repo, kind, page);
        const seenMs = newest[kind];
        if (applied.newestMs !== null && (seenMs === null || applied.newestMs > seenMs)) {
          newest[kind] = applied.newestMs;
        }
        if (!(await this.writePage(slot, applied.repo, page, current))) return 'stop';
        notify();
        if (rateLimitLow(page.rateLimit)) return 'stop';
        if (!applied.more) break;
        after = page.endCursor;
      }
    }
    if (asOfMs === null) return 'done';
    const finished = finishUpdate(repositoryOf(slot.stored, name), newest, updateMs, asOfMs);
    if (!(await this.writePage(slot, finished, null, current))) return 'stop';
    notify();
    return 'done';
  }

  /** Writes one grown repository; a low budget pauses the factory and its machine. */
  private async writePage(
    slot: Slot,
    repo: RepositoryRecord,
    page: { readonly rateLimit: RateLimit | null; readonly serverMs: number } | null,
    current: () => boolean,
  ): Promise<boolean> {
    const base = slot.stored ?? emptyStoredRecord(slot.factory.id);
    const grown = replaceRepository(base, repo);
    const rateLimit = page?.rateLimit ?? null;
    if (page === null || rateLimit === null || !rateLimitLow(rateLimit)) {
      return await this.write(slot, grown, true, current);
    }
    return await this.pause(slot, grown, rateLimit.resetMs - page.serverMs, current);
  }

  /**
   * Pauses the factory and its machine for `waitMs` (GitHub's reset seen from GitHub's clock,
   * so this computer's clock does not matter), or until the next try when that is not known.
   */
  private async pause(
    slot: Slot,
    record: StoredRecord,
    waitMs: number | null,
    current: () => boolean,
  ): Promise<boolean> {
    const known = waitMs !== null && waitMs > 0 ? waitMs : RECORD_RETRY_MS;
    const untilMs = this.now() + known;
    slot.notes = { ...slot.notes, pausedUntilMs: untilMs };
    this.machinePauses.set(machineKey(slot.factory.machine), untilMs);
    return await this.write(slot, { ...record, pausedUntilMs: untilMs }, false, current);
  }

  /** An exhausted budget pauses. A failed page keeps what was read and waits to retry. */
  private async refused(
    slot: Slot,
    page: Extract<RecordPage, { kind: 'rate-limited' | 'malformed' | 'failed' }>,
    current: () => boolean,
  ): Promise<Outcome> {
    if (page.kind === 'rate-limited') {
      const record = slot.stored ?? emptyStoredRecord(slot.factory.id);
      await this.pause(slot, record, page.retryInMs, current);
      return 'stop';
    }
    slot.notes = { ...slot.notes, failure: 'read-failed' };
    slot.nextMs = this.now() + RECORD_RETRY_MS;
    if (slot.stored !== null) await this.write(slot, slot.stored, false, current);
    return 'stop';
  }

  /**
   * Writes only while `current()`, and only over the file this window last saw. When another
   * window changed it first, its copy is taken and this run ends.
   */
  private async write(
    slot: Slot,
    record: StoredRecord,
    keepLease: boolean,
    current: () => boolean,
  ): Promise<boolean> {
    if (!current()) return false;
    const nowMs = this.now();
    const next = fitRecord(
      {
        ...record,
        writtenMs: Math.max(nowMs, (slot.stored?.writtenMs ?? 0) + 1),
        lease: keepLease ? { owner: this.owner, untilMs: nowMs + RECORD_LEASE_MS } : null,
      },
      this.options.maxBytes ?? MAX_RECORD_BYTES,
    );
    const result = await this.options.io.save(next, slot.text);
    if (result.saved) {
      slot.stored = next;
      slot.text = result.text;
      return true;
    }
    if (result.reason === 'checking') return false;
    slot.nextMs = this.now() + RECORD_RETRY_MS;
    if (result.reason === 'changed') {
      const loaded = await this.options.io.load(slot.factory.id);
      if (loaded.kind === 'newer') leaveNewer(slot);
      else if (!adopt(slot, loaded, true)) slot.notes = { ...NO_NOTES, failure: 'unreadable-file' };
      return false;
    }
    // Keep what was read in memory; the file stays as it was.
    slot.stored = next;
    slot.notes = { ...slot.notes, failure: 'not-saved' };
    return false;
  }
}

/**
 * Takes a loaded file into the slot. Before a run the newer copy wins; after a refused write
 * the file wins. Returns false when the file is unreadable and could not be set aside.
 */
function adopt(
  slot: Slot,
  loaded: Exclude<LoadedRecordFile, { kind: 'newer' }>,
  fileWins: boolean,
): boolean {
  if (loaded.kind === 'unreadable') {
    if (!loaded.preserved || loaded.text === null) return false;
    slot.text = loaded.text;
    if (fileWins) slot.stored = null;
    return true;
  }
  if (loaded.kind === 'missing') {
    slot.text = null;
    if (fileWins) slot.stored = null;
    return true;
  }
  slot.text = loaded.text;
  slot.stored = fileWins ? loaded.record : newerRecord(slot.stored, loaded.record);
  return true;
}

function leaveNewer(slot: Slot): true {
  slot.newer = true;
  slot.stored = null;
  slot.notes = { ...NO_NOTES, failure: 'newer-version' };
  return true;
}

function keysOf(names: readonly string[]): string {
  return names.map(repositoryKey).join('\n');
}

function machineKey(machine: string | null): string {
  return machine ?? '';
}

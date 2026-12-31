import type { Context } from 'gpui-kit';
import { loadSummary } from '../io/cache.ts';
import { discoverBoards, type FoundBoard } from '../io/discover-boards.ts';
import type { FactoryLoaderHost } from '../io/factory-loader.ts';
import {
  changeRegister,
  preferredReader,
  type Register,
  type RegisterChange,
  type Registration,
  readRegister,
} from '../io/factory-register.ts';
import { fetchBoardPages } from '../io/github.ts';
import { isWindowVisible } from '../io/herdr.ts';
import { parseBoardUrl } from '../model/board-url.ts';
import { parseBoardPages } from '../model/factory/parse.ts';
import type { LiveFactories } from './live-factories.ts';
import { loaderHost } from './snapshot-store.ts';

export class FactorySettings {
  readonly lastRead = new Map<string, Awaited<ReturnType<typeof loadSummary>>>();
  register: Register | null = null;
  machine: string | null = null;
  found: FoundBoard[] = [];
  undo: { entry: Registration; index: number } | null = null;
  editing: string | null = null;
  draft = '';
  busy = false;
  message = '';
  menu: string | null = null;
  discoveryWarning = '';
  private active = false;
  private serial = 0;
  private readonly live: LiveFactories;
  private readonly sync: (s: string, submitted?: boolean) => void;
  constructor(live: LiveFactories, sync: (s: string, submitted?: boolean) => void) {
    this.live = live;
    this.sync = sync;
  }

  get registerState() {
    return this.live.registerState;
  }
  get registerNotice() {
    return this.live.notice;
  }
  readAgain(cx: Context) {
    if (this.active) this.load(loaderHost(cx));
    else {
      this.live.refresh(loaderHost(cx), true);
      cx.notify();
    }
  }

  get allPaused() {
    return this.live.allPaused;
  }
  guideCount: number | null = null;
  private guideRequest = 0;
  private showingGuide = false;
  visitGuide(active: boolean, host: FactoryLoaderHost) {
    if (active === this.showingGuide) return;
    this.showingGuide = active;
    this.guideCount = null;
    const serial = ++this.guideRequest;
    if (active)
      host.spawn(async (task) => {
        try {
          const register = await readRegister();
          if (serial === this.guideRequest) {
            this.guideCount = register.entries.length;
            task.notify();
          }
        } catch {
          /* Leave the registration link usable when the file is unavailable. */
        }
      });
  }

  visit(active: boolean, host: FactoryLoaderHost) {
    if (active === this.active) return;
    this.active = active;
    this.serial++;
    this.busy = false;
    this.register = null;
    this.lastRead.clear();
    this.menu = null;
    this.discoveryWarning = '';
    this.found = [];
    this.undo = null;
    this.message = '';
    this.machine = null;
    this.editing = null;
    this.draft = '';
    this.sync('');
    if (active) this.load(host);
  }

  load(host: FactoryLoaderHost) {
    this.run(host, 'Reading registered factories…', async (current) => {
      let register: Register;
      try {
        register = await readRegister();
      } catch {
        if (current()) {
          this.register = null;
          this.live.registerFailed();
          this.message = '';
        }
        return;
      }
      if (!current()) return;
      if (!this.register) this.machine = preferredReader(register.entries);
      this.register = register;
      this.live.update(register.entries);
      this.menu = null;
      this.discoveryWarning = '';
      this.found = [];
      this.lastRead.clear();
      for (const entry of register.entries) {
        const saved = await loadSummary(entry.url, entry.machine, { registrationId: entry.id });
        if (!current()) return;
        if (saved) this.lastRead.set(entry.id, saved);
      }
      this.message = '';
    });
  }

  select(machine: string | null, cx: Context) {
    this.machine = machine;
    this.menu = null;
    this.discoveryWarning = '';
    this.found = [];
    this.message = '';
    cx.notify();
  }

  find(cx: Context) {
    this.run(loaderHost(cx), 'Looking for boards…', async (current) => {
      const { boards: found, warnings } = await discoverBoards(this.machine, current);
      if (!current()) return;
      const known = new Set(this.register?.entries.map((e) => e.url.toLowerCase()));
      this.found = found.filter((b) => !known.has(b.url.toLowerCase()));
      this.discoveryWarning = warnings.join(' ');
      this.message = this.found.length
        ? 'Choose boards to register.'
        : 'No other open boards found.';
    });
  }

  edit(entry: Registration | null, cx: Context) {
    this.menu = null;
    this.discoveryWarning = '';
    this.editing = entry?.id ?? null;
    this.draft = entry?.name ?? '';
    this.sync(this.draft);
    this.message = '';
    cx.notify();
  }

  submit(cx: Context) {
    if (this.editing) {
      this.save({ kind: 'rename', id: this.editing, name: this.draft }, cx);
      return;
    }
    const board = parseBoardUrl(this.draft);
    if (!board) {
      this.message = 'Enter a valid GitHub org or user project URL';
      cx.notify();
      return;
    }
    const machine = this.machine;
    this.run(loaderHost(cx), 'Checking project…', async (current) => {
      const pages = await fetchBoardPages(board, {
        machine,
        current,
        summary: true,
        deadlineMs: Date.now() + 30000,
      });
      if (!current()) return;
      const name = parseBoardPages(pages)
        .boardTitle.replace(/[\p{Cc}]/gu, ' ')
        .trim()
        .slice(0, 128);
      await this.apply({ kind: 'add', name, config: { url: board.url, machine } }, current);
      const entry = this.register?.entries.find((e) => e.url === board.url);
      if (entry && current()) await this.live.checked(entry.id, pages);
    });
  }

  check(entry: Registration, cx: Context) {
    this.run(loaderHost(cx), 'Checking board…', async (current) => {
      const target = parseBoardUrl(entry.url);
      if (!target) return;
      const pages = await fetchBoardPages(target, {
        machine: entry.machine,
        summary: true,
        current,
        deadlineMs: Date.now() + 30000,
      });
      if (!current()) return;
      await this.live.checked(entry.id, pages);
      if (!current()) return;
      this.message = `${entry.name} is readable.`;
    });
  }

  save(change: RegisterChange, cx: Context) {
    this.run(loaderHost(cx), 'Saving…', (current) => this.apply(change, current));
  }

  private async apply(change: RegisterChange, current: () => boolean) {
    const before = this.register;
    if (!(before && current())) return;
    const index =
      change.kind === 'remove' ? before.entries.findIndex((e) => e.id === change.id) : -1;
    const removed = before.entries[index];
    const prior = removed ? this.live.factories?.find((f) => f.id === removed.id) : undefined;
    const register = await changeRegister(before, change);
    if (!current()) return;
    this.register = register;
    this.live.update(register.entries);
    if (change.kind === 'machine') this.lastRead.delete(change.id);
    if (prior?.summary && prior.refreshedAtMs)
      this.lastRead.set(prior.id, { time: prior.refreshedAtMs, counts: prior.summary });
    if (removed) this.undo = { entry: removed, index };
    if (change.kind === 'restore') this.undo = null;
    this.found = this.found.filter(
      (b) => !register.entries.some((e) => e.url.toLowerCase() === b.url.toLowerCase()),
    );
    this.message = removed ? 'Factory removed.' : 'Saved in this Herdr home.';
    if (change.kind === 'add' || change.kind === 'rename' || this.editing === removed?.id) {
      this.editing = null;
      this.draft = '';
      this.sync('', true);
    }
  }

  private run(
    host: FactoryLoaderHost,
    label: string,
    action: (current: () => boolean) => Promise<void>,
  ) {
    if (!this.active || this.busy) return;
    this.busy = true;
    this.menu = null;
    this.discoveryWarning = '';
    this.message = label;
    const serial = this.serial;
    const current = () => serial === this.serial && this.active && isWindowVisible();
    host.spawn(async (task) => {
      try {
        await action(current);
      } catch (error) {
        if (serial === this.serial)
          this.message =
            error instanceof Error &&
            /^(Enter a factory|That board|Check the GitHub|Cannot read the board list)/.test(
              error.message,
            )
              ? error.message
              : 'Could not complete this step. Check access or reload the list.';
      } finally {
        if (serial === this.serial) {
          this.busy = false;
          task.notify();
        }
      }
    });
    host.notify();
  }
}

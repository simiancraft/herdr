import type { Context } from 'gpui-kit';
import type { FactoryLoaderHost } from '../io/async-host.ts';
import { loadSummary } from '../io/cache.ts';
import { discoverBoards, type FoundBoard, type PendingSetupRepo } from '../io/discover-boards.ts';
import {
  changeRegister,
  preferredReader,
  type Register,
  type RegisterChange,
  type Registration,
} from '../io/factory-register.ts';
import { fetchBoardPages } from '../io/github.ts';
import { isWindowVisible } from '../io/herdr.ts';
import { parseBoardUrl, parseRepositoryAddress } from '../model/board-url.ts';
import { parseBoardPages } from '../model/factory/parse.ts';
import { chooseProvisionedFactoryName, type RepositoryEntry } from '../model/provisioning.ts';
import type { LiveFactories } from './live-factories.ts';
import { type ConfirmButton, RepoProvisioning } from './repo-provisioning.ts';
import { loaderHost } from './snapshot-store.ts';

export class FactorySettings {
  readonly lastRead = new Map<string, Awaited<ReturnType<typeof loadSummary>>>();
  readonly provisioning = new RepoProvisioning();
  register: Register | null = null;
  machine: string | null = null;
  found: FoundBoard[] = [];
  pendingRepos: PendingSetupRepo[] = [];
  undo: { entry: Registration; index: number } | null = null;
  editing: string | null = null;
  draft = '';
  busy = false;
  /** What runs while `busy`; `message` can say something else by then. */
  work = '';
  message = '';
  menu: string | null = null;
  discoveryWarning = '';
  private active = false;
  private alive = true;
  private serial = 0;
  private pendingConfirmedPlan: ReturnType<RepoProvisioning['takePendingConfirm']> = null;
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
          const register = await this.live.readLocal();
          if (serial === this.guideRequest) {
            this.guideCount = register.entries.length;
            task.notify();
          }
        } catch {
          /* Leave the registration link usable when the file is unavailable. */
        }
      });
  }

  close() {
    this.alive = false;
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
    this.pendingRepos = [];
    this.pendingConfirmedPlan = null;
    // What a check or a setup found out meanwhile is still there on the way back.
    if (!active) this.provisioning.reset();
    this.undo = null;
    this.message = '';
    this.machine = null;
    this.editing = null;
    this.draft = '';
    this.sync('');
    if (active) this.load(host, true);
  }

  load(host: FactoryLoaderHost, isEntering = false) {
    this.run(host, 'Reading registered factories…', async (current) => {
      let register: Register;
      try {
        register = await this.live.readLocal();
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
      this.pendingRepos = [];
      this.lastRead.clear();
      try {
        await this.provisioning.loadLocal(isEntering);
      } catch {
        /* Keep factory list usable if repositories.json cannot be read. */
      }
      if (!current()) return;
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
    this.pendingRepos = [];
    this.message = '';
    cx.notify();
  }

  find(cx: Context) {
    this.run(loaderHost(cx), 'Looking for boards…', async (current) => {
      const { boards: found, pendingRepos, warnings } = await discoverBoards(this.machine, current);
      if (!current()) return;
      const knownBoards = new Set(this.register?.entries.map((e) => e.url.toLowerCase()));
      const knownRepos = new Set(this.provisioning.entries.map((e) => e.repository.toLowerCase()));
      this.found = found.filter((b) => !knownBoards.has(b.url.toLowerCase()));
      this.pendingRepos = pendingRepos.filter((r) => !knownRepos.has(r.repository.toLowerCase()));
      this.discoveryWarning = warnings.join(' ');
      this.message = this.found.length
        ? 'Choose boards to register.'
        : this.pendingRepos.length
          ? 'No other open boards found. Repositories without a board are listed below.'
          : 'No other open boards found.';
    });
  }

  addPendingRepository(
    repo: PendingSetupRepo,
    machineLabel: string,
    spaceFolders: readonly string[],
    cx: Context,
  ) {
    const machine = this.machine;
    this.run(loaderHost(cx), 'Adding repository…', async (current) => {
      await this.provisioning.addRepository({
        rawRepository: repo.repository,
        machine,
        machineLabel,
        spaceFolders,
        hasConfigOnDefaultBranch: true,
      });
      if (!current()) return;
      this.pendingRepos = this.pendingRepos.filter(
        (r) => r.repository.toLowerCase() !== repo.repository.toLowerCase(),
      );
      this.message = `Added ${repo.repository}. Press Set up board when ready.`;
    });
  }

  prepareRepositorySetup(
    entry: RepositoryEntry,
    machineLabel: string,
    spaceFolders: readonly string[],
    cx: Context,
  ) {
    this.run(loaderHost(cx), `Checking ${entry.repository}…`, async (current, task) => {
      const { preparing } = this.provisioning;
      preparing.add(entry.id);
      try {
        await this.provisioning.prepareSetup({
          entry,
          machineLabel,
          spaceFolders,
          isShown: () => this.active,
        });
      } finally {
        preparing.delete(entry.id);
        // `run` draws the end only for someone who has stayed.
        if (this.active) task.notify();
      }
      if (current()) this.message = '';
    });
  }

  /** Enter or Space; it answers only for the ring that the last drawing shows. */
  pressConfirmRing(shown: ConfirmButton | null, cx: Context) {
    const { confirm } = this.provisioning;
    if (shown === null || shown !== confirm?.ring || !this.provisioning.takesAnswer()) return;
    if (shown === 'confirm') this.provisioning.noteCreate();
    else this.cancelRepositorySetup(cx);
  }

  /** While something else runs, Create board cannot be pressed, and the ring stays on Cancel. */
  moveConfirmRing() {
    if (!this.busy) this.provisioning.moveRing();
  }

  queueConfirmedSetup() {
    const plan = this.provisioning.takePendingConfirm();
    if (!plan) return;
    this.pendingConfirmedPlan = plan;
    // Nothing else may begin before the setup does.
    this.begin('Setting up board…');
  }

  flushPendingConfirm(cx: Context) {
    const plan = this.pendingConfirmedPlan;
    if (!plan) return;
    this.pendingConfirmedPlan = null;
    this.busy = false;
    this.confirmRepositorySetup(cx, plan);
  }

  confirmRepositorySetup(
    cx: Context,
    explicitPlan?: ReturnType<RepoProvisioning['takePendingConfirm']>,
  ) {
    const plan = explicitPlan ?? this.provisioning.takePendingConfirm();
    if (!plan) return;
    const host = loaderHost(cx);
    this.runPersistent(host, 'Setting up board…', async (alive, task) => {
      const ok = await this.provisioning.runConfirmed({
        plan,
        current: alive,
        host: task,
        registerBoard: (board) => this.registerProvisionedBoard(board, alive),
      });
      if (!alive()) return;
      if (this.active) this.message = ok ? 'Board added as a factory.' : '';
    });
  }

  cancelRepositorySetup(cx?: Context) {
    this.provisioning.confirm = null;
    cx?.notify();
  }

  finishRepositorySetup(
    entry: RepositoryEntry,
    machineLabel: string,
    spaceFolders: readonly string[],
    cx: Context,
  ) {
    const host = loaderHost(cx);
    this.runPersistent(host, 'Finishing board setup…', async (alive, task) => {
      const ok = await this.provisioning.finishSetup({
        entry,
        machineLabel,
        spaceFolders,
        current: alive,
        host: task,
        registerBoard: (board) => this.registerProvisionedBoard(board, alive),
      });
      if (!alive()) return;
      if (this.active) this.message = ok ? 'Board added as a factory.' : '';
    });
  }

  addExistingRepositoryBoard(entry: RepositoryEntry, cx: Context) {
    this.run(loaderHost(cx), 'Adding board…', async (current, task) => {
      const ok = await this.provisioning.addExistingBoard({
        entry,
        current,
        notify: () => task.notify(),
        registerBoard: (board) => this.registerProvisionedBoard(board, current),
      });
      if (!current()) return;
      this.message = ok ? 'Board added as a factory.' : '';
    });
  }

  checkRepositoryAfterTimeout(entry: RepositoryEntry, cx: Context) {
    this.run(loaderHost(cx), 'Checking boards on GitHub…', async (current, task) => {
      const status = await this.provisioning.checkBoardsAfterTimeout({
        entry,
        current,
        notify: () => task.notify(),
      });
      if (!current()) return;
      this.message =
        status === 'found'
          ? 'Found the board on GitHub. Review the card to finish setup or add it.'
          : status === 'waiting'
            ? ''
            : 'No open board found for this repository. You can run Set up board again.';
    });
  }

  chooseRepositoryFolder(id: string, folder: string, cx: Context) {
    this.run(loaderHost(cx), 'Saving folder…', async () => {
      await this.provisioning.chooseFolder(id, folder);
      this.message = '';
    });
  }

  chooseSkillFolder(id: string, machine: string | null, skillPath: string, cx: Context) {
    this.run(loaderHost(cx), 'Saving skill folder…', async () => {
      await this.provisioning.chooseSkillDir(id, machine, skillPath);
      this.message = '';
    });
  }

  openRemotePathEditor(id: string, kind: 'checkout' | 'skill', initialValue: string, cx: Context) {
    const prov = this.provisioning;
    if (prov.editingPathByRepo.get(id) === kind) {
      prov.editingPathByRepo.delete(id);
    } else {
      prov.editingPathByRepo.set(id, kind);
      if (kind === 'checkout' && !prov.checkoutDraftByRepo.has(id)) {
        prov.checkoutDraftByRepo.set(id, initialValue);
      }
      if (kind === 'skill' && !prov.skillDraftByRepo.has(id)) {
        prov.skillDraftByRepo.set(id, initialValue);
      }
    }
    cx.notify();
  }

  setRemotePathDraft(id: string, kind: 'checkout' | 'skill', value: string) {
    if (kind === 'checkout') this.provisioning.checkoutDraftByRepo.set(id, value);
    else this.provisioning.skillDraftByRepo.set(id, value);
  }

  saveRemoteCheckoutPath(entry: RepositoryEntry, machineLabel: string, cx: Context) {
    const draft = this.provisioning.checkoutDraftByRepo.get(entry.id) ?? entry.folder ?? '';
    this.run(loaderHost(cx), `Checking folder on ${machineLabel}…`, async (current) => {
      const ok = await this.provisioning.setRemoteCheckoutPath(entry, draft, machineLabel);
      if (!current()) return;
      this.message = ok ? `Saved checkout folder on ${machineLabel}.` : '';
    });
  }

  saveRemoteSkillPath(entry: RepositoryEntry, machineLabel: string, cx: Context) {
    const draft = this.provisioning.skillDraftByRepo.get(entry.id) ?? '';
    this.run(loaderHost(cx), `Checking skill folder on ${machineLabel}…`, async (current) => {
      const ok = await this.provisioning.setRemoteSkillPath(entry, draft, machineLabel);
      if (!current()) return;
      this.message = ok ? `Saved skill folder on ${machineLabel}.` : '';
    });
  }

  pickRepositoryFolder(entry: RepositoryEntry, cx: Context) {
    this.run(loaderHost(cx), 'Choosing checkout folder…', async () => {
      await this.provisioning.pickCheckoutFolder(entry);
      this.message = '';
    });
  }

  pickSkillFolder(entry: RepositoryEntry, cx: Context) {
    this.run(loaderHost(cx), 'Choosing skill folder…', async () => {
      await this.provisioning.pickSkillFolder(entry);
      this.message = '';
    });
  }

  removeRepository(id: string, cx: Context) {
    this.run(loaderHost(cx), 'Removing repository…', async () => {
      await this.provisioning.removeRepository(id);
      this.message = 'Repository removed.';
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

  submit(
    cx: Context,
    spaceFolders: readonly string[] = [],
    machineLabel = this.machine ?? 'This machine',
  ) {
    if (this.editing) {
      this.save({ kind: 'rename', id: this.editing, name: this.draft }, cx);
      return;
    }
    const board = parseBoardUrl(this.draft);
    if (!board) {
      const repo = parseRepositoryAddress(this.draft);
      if (!repo) {
        this.message = 'Enter a GitHub project URL or repository (owner/repo)';
        cx.notify();
        return;
      }
      const machine = this.machine;
      this.run(loaderHost(cx), 'Adding repository…', async (current) => {
        await this.provisioning.addRepository({
          rawRepository: repo.repository,
          machine,
          machineLabel,
          spaceFolders,
        });
        if (!current()) return;
        this.draft = '';
        this.sync('', true);
        this.pendingRepos = this.pendingRepos.filter(
          (r) => r.repository.toLowerCase() !== repo.repository.toLowerCase(),
        );
        this.message = `Added ${repo.repository}. Press Set up board when ready.`;
      });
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
    this.run(loaderHost(cx), 'Saving…', async (current) => {
      await this.apply(change, current);
    });
  }

  private async registerProvisionedBoard(
    board: {
      readonly name: string;
      readonly repository: string;
      readonly boardTitle: string;
      readonly operator?: string | null | undefined;
      readonly url: string;
      readonly machine: string | null;
    },
    alive: () => boolean,
  ): Promise<boolean> {
    if (!alive()) return false;
    try {
      const before = this.register ?? (await this.live.readLocal());
      if (!alive()) return false;
      const name = chooseProvisionedFactoryName({
        repository: board.repository,
        boardTitle: board.boardTitle,
        operator: board.operator,
        existingNames: before.entries.map((e) => e.name),
      });
      const register = await changeRegister(before, {
        kind: 'add',
        name,
        config: { url: board.url, machine: board.machine },
      });
      if (!alive()) return false;
      if (this.active) this.register = register;
      this.live.update(register.entries);
      this.found = this.found.filter(
        (b) => !register.entries.some((e) => e.url.toLowerCase() === b.url.toLowerCase()),
      );
      return true;
    } catch {
      return false;
    }
  }

  private async apply(change: RegisterChange, current: () => boolean): Promise<boolean> {
    const before = this.register;
    if (!(before && current())) return false;
    const index =
      change.kind === 'remove' ? before.entries.findIndex((e) => e.id === change.id) : -1;
    const removed = before.entries[index];
    const prior = removed ? this.live.factories?.find((f) => f.id === removed.id) : undefined;
    const register = await changeRegister(before, change);
    if (!current()) return false;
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
    return true;
  }

  private begin(work: string) {
    this.busy = true;
    this.work = work;
    this.menu = null;
    this.discoveryWarning = '';
    this.message = work;
    this.provisioning.resetRing();
  }

  /**
   * Runs a confirmed setup action to completion as long as this mod instance still lives,
   * independent of window visibility or leaving Settings.
   */
  private runPersistent(
    host: FactoryLoaderHost,
    label: string,
    action: (alive: () => boolean, task: FactoryLoaderHost) => Promise<void>,
  ) {
    if (!this.alive || this.busy) return;
    this.begin(label);
    const serial = this.serial;
    const alive = () => this.alive;
    host.spawn(async (task) => {
      try {
        await action(alive, task);
      } catch (error) {
        if (this.alive && this.active && serial === this.serial)
          this.message =
            error instanceof Error &&
            /^(Enter a factory|Enter a valid|That board|That repository|Board setup is already|Check the GitHub|Cannot read the board list)/.test(
              error.message,
            )
              ? error.message
              : 'Could not complete this step. Check access or reload the list.';
      } finally {
        if (serial === this.serial) this.busy = false;
        if (this.alive) task.notify();
      }
    });
    host.notify();
  }

  private run(
    host: FactoryLoaderHost,
    label: string,
    action: (current: () => boolean, task: FactoryLoaderHost) => Promise<void>,
  ) {
    if (!this.active || this.busy) return;
    this.begin(label);
    const serial = this.serial;
    const current = () => serial === this.serial && this.active && isWindowVisible();
    host.spawn(async (task) => {
      try {
        await action(current, task);
      } catch (error) {
        if (serial === this.serial)
          this.message =
            error instanceof Error &&
            /^(Enter a factory|Enter a valid|That board|That repository|Board setup is already|Check the GitHub|Cannot read the board list)/.test(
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

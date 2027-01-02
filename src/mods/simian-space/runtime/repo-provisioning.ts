/**
 * Runtime provisioning controller for added repositories awaiting board creation: the one owner
 * of a setup's state, which runs the steps in `board-setup/` in order. Enforces dry-run + explicit
 * confirmation, single-flight CAS locks across tabs/windows, and phase persistence before each step.
 */

import type { Context } from 'gpui-kit';
import type { Drawing } from '../../../lib/simian-herdr-ui/adapter/cut-render.ts';
import { createKitHost, type KitHost } from '../../../lib/simian-herdr-ui/adapter/host.ts';
import type { FactoryLoaderHost } from '../io/async-host.ts';
import { runBoardDryRun } from '../io/board-setup/dry-run.ts';
import {
  findMatchingCheckouts,
  verifyRemoteCheckoutPath,
} from '../io/board-setup/find-checkout.ts';
import { verifySkillDirPath } from '../io/board-setup/find-skill.ts';
import { pickLocalFolder } from '../io/board-setup/pick-folder.ts';
import type { CacheDeps } from '../io/cache.ts';
import type { ExecFn } from '../io/github.ts';
import {
  changeRepositoryRegister,
  getSkillDirForMachine,
  type RepositoryRegister,
  type RepositoryRegisterChange,
  readRepositoryRegister,
  repositoryNamedBy,
} from '../io/repository-register.ts';
import { parseRepositoryAddress } from '../model/board-url.ts';
import {
  type CheckoutCandidate,
  describeProvisionStop,
  isProvisionLockActive,
  type ParsedBoardScriptOutput,
  type ProvisionStopNotice,
  type RepositoryEntry,
} from '../model/provisioning.ts';
import { addBoard, type RegisterBoard } from './board-setup/add-board.ts';
import { checkForCreatedBoard } from './board-setup/check-boards.ts';
import { createBoard, describeUnfinishedCreate } from './board-setup/create-board.ts';
import { locateCheckout } from './board-setup/find-checkout.ts';
import { locateSkill } from './board-setup/find-skill.ts';
import {
  findExactExpectedBoard,
  type LocatedBoard,
  readOpenBoard,
} from './board-setup/read-board.ts';
import { type KnownBoard, type LanesSetupParams, setUpLanes } from './board-setup/set-up-lanes.ts';

export type ProvisionActiveStep = 'board' | 'lanes' | 'added';

export interface ProvisionConfirmState {
  readonly entryId: string;
  readonly repository: string;
  readonly machine: string | null;
  readonly machineLabel: string;
  readonly folder: string;
  readonly skillDir: string;
  readonly dryRun: ParsedBoardScriptOutput;
  /** The button that Enter and Space press. */
  readonly ring: ConfirmButton;
  /** When Enter or Space pressed the button that creates the board. */
  readonly createAtMs: number | null;
}

export type ConfirmButton = 'cancel' | 'confirm';
const NO_BUTTONS: Readonly<Record<ConfirmButton, boolean>> = { cancel: false, confirm: false };

export interface ProvisioningDeps {
  readonly exec?: ExecFn | undefined;
  readonly pickFolder?: ((prompt: string) => Promise<string | null>) | undefined;
  readonly cache?: CacheDeps | undefined;
  readonly now?: (() => number) | undefined;
  readonly sleep?: ((ms: number) => Promise<void>) | undefined;
  readonly pointerRetryDelaysMs?: readonly number[] | undefined;
}

const ACTIVE_PROVISIONS = new Set<string>();
/** The second half of a double press that opened the confirmation ends within this time. */
const DOUBLE_PRESS_MS = 500;
/** A key that went down while the keys were elsewhere, too shortly to be seen, repeats within this time. */
const HELD_KEY_REPEATS_MS = 150;
/** Four 3 s pauses (five dry-run attempts over ~15 s) while waiting for GitHub project list lag. */
const DEFAULT_POINTER_RETRY_DELAYS_MS: readonly number[] = [3_000, 3_000, 3_000, 3_000];

const REGISTER_PATH = 'data/simian-space/repositories.json';
const MAX_NAMED_PARTS = 3;

/** Manages repository entries, dry-run confirmation, and single-flight board setup. */
export class RepoProvisioning {
  readonly pathHost = createKitHost();
  /**
   * Shows the ring of the confirmation and never hands out the keys: they stay with the page, and
   * a button that had them would take them along when the confirmation closes.
   */
  readonly dialogHost: KitHost = {
    ...createKitHost(),
    scheduleFocusSync: () => undefined,
    focusPressedPart: () => undefined,
  };
  register: RepositoryRegister | null = null;
  confirm: ProvisionConfirmState | null = null;
  copiedKey = '';
  lastWarning: ProvisionStopNotice | null = null;
  /** True when the last read of `repositories.json` gave nothing at all. */
  private isFileUnreadable = false;
  readonly stepByRepo = new Map<string, ProvisionActiveStep>();
  /** Repositories whose card waits for a read of GitHub (Check boards or a board read-back). */
  readonly checkingByRepo = new Set<string>();
  /** Repositories whose check before the confirmation still runs, also after the screen was left. */
  readonly preparing = new Set<string>();
  readonly stopByRepo = new Map<string, ProvisionStopNotice>();
  readonly checkoutChoicesByRepo = new Map<string, readonly CheckoutCandidate[]>();
  readonly skillChoicesByRepo = new Map<string, readonly string[]>();
  readonly checkoutDraftByRepo = new Map<string, string>();
  readonly skillDraftByRepo = new Map<string, string>();
  readonly editingPathByRepo = new Map<string, 'checkout' | 'skill'>();
  /** The last render of the confirmation; Herdr shows nothing of one that it cuts. */
  private confirmDrawing: Drawing | null = null;
  private confirmShownAtMs = 0;
  /** Counts the checks; only the newest one may open the confirmation. */
  private lastCheck = 0;
  /** The buttons that took an answer when the mouse went down in this confirmation. */
  private pressTakenBy = NO_BUTTONS;
  private readonly deps: ProvisioningDeps;

  constructor(deps: ProvisioningDeps = {}) {
    this.deps = deps;
  }

  get entries(): readonly RepositoryEntry[] {
    return this.register?.entries ?? [];
  }

  /** What `repositories.json` holds that could not be read, in words for the screen. */
  get fileWarning(): string | null {
    const fix = 'Correct the file in this Herdr home, then press Reload list.';
    if (this.isFileUnreadable) {
      const shown = this.register
        ? 'The repositories below are from the last time it could be read.'
        : 'No repositories are shown.';
      return `Could not read ${REGISTER_PATH}. ${shown} The file is unchanged. ${fix}`;
    }
    const parts = this.register?.unreadable ?? [];
    if (!parts.length) return null;
    const names = parts.slice(0, MAX_NAMED_PARTS).map(({ list, index, raw, reason }) => {
      const name = list === 'entries' ? repositoryNamedBy(raw) : null;
      const place = `${list === 'entries' ? 'repository' : 'skill folder'} ${index + 1}`;
      return `${name ?? place} (${reason})`;
    });
    if (parts.length > names.length) names.push(`${parts.length - names.length} more`);
    return `Could not read everything in ${REGISTER_PATH}: ${names.join('; ')}. Saving keeps these parts as they are. ${fix}`;
  }

  isRunningLocally(id: string): boolean {
    return ACTIVE_PROVISIONS.has(id);
  }

  isCheckingGitHub(id: string): boolean {
    return this.checkingByRepo.has(id);
  }

  reset(): void {
    this.register = null;
    this.confirm = null;
    this.copiedKey = '';
    this.lastWarning = null;
    this.isFileUnreadable = false;
    this.stepByRepo.clear();
    this.stopByRepo.clear();
    this.checkoutChoicesByRepo.clear();
    this.skillChoicesByRepo.clear();
    this.checkoutDraftByRepo.clear();
    this.skillDraftByRepo.clear();
    this.editingPathByRepo.clear();
  }

  /** `keepsStops` is for entering the screen: a check that ended meanwhile found why it cannot go on. */
  async loadLocal(keepsStops = false): Promise<RepositoryRegister> {
    let reg: RepositoryRegister;
    try {
      reg = await readRepositoryRegister(this.deps.cache);
    } catch (error) {
      this.isFileUnreadable = true;
      throw error;
    }
    this.isFileUnreadable = false;
    this.register = reg;
    for (const entry of reg.entries) {
      if (entry.folder && !keepsStops) {
        this.clearCheckoutStop(entry.id);
      }
    }
    return reg;
  }

  async addRepository(params: {
    readonly rawRepository: string;
    readonly machine: string | null;
    readonly machineLabel: string;
    readonly spaceFolders: readonly string[];
    readonly hasConfigOnDefaultBranch?: boolean | undefined;
  }): Promise<RepositoryEntry> {
    const { machineLabel } = params;
    const target = parseRepositoryAddress(params.rawRepository);
    if (!target) throw new Error('Enter a valid GitHub repository (owner/repo or URL).');
    const prior = this.register ?? (await this.loadLocal());
    const match = await findMatchingCheckouts(
      target.repository,
      params.machine,
      params.spaceFolders,
      this.deps.exec,
    );
    const next = await changeRepositoryRegister(
      prior,
      {
        kind: 'add',
        repository: target.repository,
        machine: params.machine,
        folder: match.chosen,
        hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
      },
      this.deps.cache,
    );
    this.register = next;
    const added = next.entries.find(
      (e) => e.repository.toLowerCase() === target.repository.toLowerCase(),
    );
    if (!added) throw new Error('Repository entry not saved.');
    if (match.noUnixShell) {
      this.stopByRepo.set(added.id, describeProvisionStop('no-unix-shell'));
    } else if (match.machineUnavailable) {
      this.stopByRepo.set(added.id, describeProvisionStop('machine-unavailable', { machineLabel }));
    } else if (match.timedOut) {
      this.stopByRepo.set(added.id, describeProvisionStop('checkout-search-timeout'));
    } else if (match.choices.length > 1) {
      this.checkoutChoicesByRepo.set(added.id, match.choices);
      this.stopByRepo.set(
        added.id,
        describeProvisionStop('multiple-checkouts', { repository: added.repository, machineLabel }),
      );
    }
    return added;
  }

  async chooseFolder(id: string, folder: string): Promise<void> {
    const prior = this.register ?? (await this.loadLocal());
    this.register = await changeRepositoryRegister(
      prior,
      { kind: 'set-folder', id, folder },
      this.deps.cache,
    );
    this.clearCheckoutStop(id);
  }

  private clearCheckoutStop(id: string): void {
    this.checkoutChoicesByRepo.delete(id);
    const prevStop = this.stopByRepo.get(id);
    if (
      prevStop?.kind === 'no-checkout' ||
      prevStop?.kind === 'checkout-search-timeout' ||
      prevStop?.kind === 'multiple-checkouts' ||
      prevStop?.kind === 'invalid-remote-path' ||
      prevStop?.kind === 'checkout-behind' ||
      prevStop?.kind === 'no-config'
    ) {
      this.stopByRepo.delete(id);
    }
  }

  private async updateRegister(change: RepositoryRegisterChange): Promise<RepositoryRegister> {
    const base = this.register ?? (await this.loadLocal());
    const next = await changeRepositoryRegister(base, change, this.deps.cache);
    this.register = next;
    return next;
  }

  async chooseSkillDir(id: string, machine: string | null, skillPath: string): Promise<void> {
    const prior = this.register ?? (await this.loadLocal());
    this.register = await changeRepositoryRegister(
      prior,
      { kind: 'set-skill-dir', machine, path: skillPath },
      this.deps.cache,
    );
    this.skillChoicesByRepo.delete(id);
    if (this.editingPathByRepo.get(id) === 'skill') this.editingPathByRepo.delete(id);
    const prevStop = this.stopByRepo.get(id);
    if (
      prevStop?.kind === 'no-skill' ||
      prevStop?.kind === 'multiple-skills' ||
      prevStop?.kind === 'invalid-remote-path'
    ) {
      this.stopByRepo.delete(id);
    }
  }

  async setRemoteCheckoutPath(
    entry: RepositoryEntry,
    rawPath: string,
    machineLabel: string,
  ): Promise<boolean> {
    const verified = await verifyRemoteCheckoutPath(
      rawPath,
      entry.repository,
      entry.machine,
      this.deps.exec,
    );
    if (!verified.ok) {
      this.stopByRepo.set(
        entry.id,
        describeProvisionStop(verified.stopKind, {
          repository: entry.repository,
          machineLabel,
          detail: verified.detail,
        }),
      );
      return false;
    }
    await this.chooseFolder(entry.id, verified.folder);
    this.checkoutDraftByRepo.set(entry.id, verified.folder);
    if (this.editingPathByRepo.get(entry.id) === 'checkout') {
      this.editingPathByRepo.delete(entry.id);
    }
    return true;
  }

  async setRemoteSkillPath(
    entry: RepositoryEntry,
    rawPath: string,
    machineLabel: string,
  ): Promise<boolean> {
    const verified = await verifySkillDirPath(rawPath, entry.machine, this.deps.exec);
    if (!verified.ok) {
      this.stopByRepo.set(
        entry.id,
        describeProvisionStop(verified.stopKind, {
          repository: entry.repository,
          machineLabel,
          detail: verified.detail,
        }),
      );
      return false;
    }
    await this.chooseSkillDir(entry.id, entry.machine, verified.path);
    this.skillDraftByRepo.set(entry.id, verified.path);
    return true;
  }

  async pickCheckoutFolder(entry: RepositoryEntry): Promise<boolean> {
    const picker = this.deps.pickFolder ?? pickLocalFolder;
    const picked = await picker(`Choose local checkout for ${entry.repository}`);
    if (!picked) return false;
    await this.chooseFolder(entry.id, picked);
    return true;
  }

  async pickSkillFolder(entry: RepositoryEntry): Promise<boolean> {
    const picker = this.deps.pickFolder ?? pickLocalFolder;
    const picked = await picker('Choose burn-down-github-issues skill folder');
    if (!picked) return false;
    await this.chooseSkillDir(entry.id, entry.machine, picked);
    return true;
  }

  async removeRepository(id: string): Promise<void> {
    const prior = this.register ?? (await this.loadLocal());
    this.register = await changeRepositoryRegister(prior, { kind: 'remove', id }, this.deps.cache);
    this.stopByRepo.delete(id);
    this.stepByRepo.delete(id);
    this.checkoutChoicesByRepo.delete(id);
    this.skillChoicesByRepo.delete(id);
    this.checkoutDraftByRepo.delete(id);
    this.skillDraftByRepo.delete(id);
    this.editingPathByRepo.delete(id);
    if (this.confirm?.entryId === id) this.confirm = null;
  }

  /**
   * Runs `board.ts --dry-run` (strictly read-only) and opens the confirm dialog on success.
   * Writes nothing to GitHub or the checkout. Nobody is asked when the cards are not shown by then,
   * when a later check has begun, or when the repository has changed meanwhile.
   */
  async prepareSetup(params: {
    readonly entry: RepositoryEntry;
    readonly machineLabel: string;
    readonly spaceFolders: readonly string[];
    readonly isShown?: () => boolean;
  }): Promise<boolean> {
    const { entry, machineLabel, spaceFolders, isShown } = params;
    this.lastCheck += 1;
    const check = this.lastCheck;
    const nowMs = (this.deps.now ?? Date.now)();
    this.stopByRepo.delete(entry.id);
    this.lastWarning = null;

    if (entry.phase === 'creating') {
      this.stopByRepo.set(entry.id, describeUnfinishedCreate(entry, nowMs));
      return false;
    }
    if (isProvisionLockActive(entry, nowMs) || ACTIVE_PROVISIONS.has(entry.id)) {
      return false;
    }

    let folder = entry.folder;
    if (!folder) {
      const checkout = await locateCheckout({
        repository: entry.repository,
        machine: entry.machine,
        machineLabel,
        spaceFolders,
        run: this.deps.exec,
      });
      if (!checkout.ok) {
        if (checkout.choices) this.checkoutChoicesByRepo.set(entry.id, checkout.choices);
        this.stopByRepo.set(entry.id, checkout.stop);
        return false;
      }
      folder = checkout.folder;
      await this.chooseFolder(entry.id, folder);
    }

    const rememberedSkill = getSkillDirForMachine(this.register, entry.machine);
    const skill = await locateSkill({
      machine: entry.machine,
      machineLabel,
      rememberedPath: rememberedSkill,
      spaceFolders,
      checkoutFolder: folder,
      run: this.deps.exec,
    });
    if (!skill.ok) {
      if (skill.choices) this.skillChoicesByRepo.set(entry.id, skill.choices);
      this.stopByRepo.set(entry.id, skill.stop);
      return false;
    }
    this.skillChoicesByRepo.delete(entry.id);
    if (skill.path !== rememberedSkill && this.register) {
      this.register = await changeRepositoryRegister(
        this.register,
        { kind: 'set-skill-dir', machine: entry.machine, path: skill.path },
        this.deps.cache,
      );
    }

    const dry = await runBoardDryRun({
      machine: entry.machine,
      folder,
      skillDir: skill.path,
      repository: entry.repository,
      hasConfigOnDefaultBranch: entry.hasConfigOnDefaultBranch === true,
      run: this.deps.exec,
    });
    if (!dry.ok) {
      this.stopByRepo.set(
        entry.id,
        describeProvisionStop(dry.stopKind, {
          repository: entry.repository,
          machineLabel,
          detail: dry.detail,
        }),
      );
      return false;
    }

    const { entries } = this.register ?? (await this.loadLocal(true));
    const now = entries.find(({ id }) => id === entry.id);
    if (now?.phase !== entry.phase || now.folder !== folder) return false;
    if (check !== this.lastCheck || isShown?.() === false) return false;

    this.confirm = {
      entryId: entry.id,
      repository: entry.repository,
      machine: entry.machine,
      machineLabel,
      folder,
      skillDir: skill.path,
      dryRun: dry.dryRun,
      ring: 'cancel',
      createAtMs: null,
    };
    this.confirmDrawing = { isFinished: false };
    return true;
  }

  noteConfirmDrawing(drawing: Drawing | null): void {
    if (this.confirmDrawing?.isFinished === false) {
      this.confirmShownAtMs = (this.deps.now ?? Date.now)();
      this.pressTakenBy = NO_BUTTONS;
    }
    this.confirmDrawing = drawing;
  }

  /** True once the confirmation has been on the screen for longer than a double press takes. */
  takesAnswer(): boolean {
    if (this.confirm === null || this.confirmDrawing?.isFinished === false) return false;
    return (this.deps.now ?? Date.now)() - this.confirmShownAtMs >= DOUBLE_PRESS_MS;
  }

  /** `isWaiting`: something else runs, so that only Cancel can be pressed. */
  notePress(isWaiting: boolean): void {
    const cancel = this.takesAnswer();
    this.pressTakenBy = { cancel, confirm: cancel && !isWaiting };
  }

  /** A mouse press answers with its release, and must have begun when it could answer already. */
  takesPress(button: ConfirmButton): boolean {
    return this.pressTakenBy[button] && this.takesAnswer();
  }

  /** The ring goes back to Cancel when the keys leave: whoever comes back decides anew. */
  resetRing(): boolean {
    if (this.confirm === null || this.confirm.ring === 'cancel') return false;
    this.confirm = { ...this.confirm, ring: 'cancel', createAtMs: null };
    return true;
  }

  /** The board waits for a moment in which no key goes down, so that no held key creates one. */
  noteCreate(): void {
    if (this.confirm === null) return;
    this.confirm = { ...this.confirm, createAtMs: (this.deps.now ?? Date.now)() };
  }

  dropCreate(): void {
    if (this.confirm !== null) this.confirm = { ...this.confirm, createAtMs: null };
  }

  isCreateDue(): boolean {
    const pressedAtMs = this.confirm?.createAtMs ?? Number.POSITIVE_INFINITY;
    return (this.deps.now ?? Date.now)() - pressedAtMs >= HELD_KEY_REPEATS_MS;
  }

  /** There are two buttons, so both ways lead to the other one. */
  moveRing(): void {
    if (this.confirm === null || !this.takesAnswer()) return;
    const ring = this.confirm.ring === 'cancel' ? 'confirm' : 'cancel';
    this.confirm = { ...this.confirm, ring, createAtMs: null };
  }

  takePendingConfirm(): ProvisionConfirmState | null {
    const plan = this.confirm;
    this.confirm = null;
    return plan;
  }

  cancelConfirm(cx: Context): void {
    this.confirm = null;
    cx.notify();
  }

  /**
   * Executes confirmed board setup once (guarded by in-process Set + CAS lock in `repositories.json`).
   * Writes phase BEFORE each step and verifies `items.totalCount === 0` before running `lanes.ts`.
   */
  async runConfirmed(params: {
    readonly plan?: ProvisionConfirmState | null | undefined;
    readonly current: () => boolean;
    readonly host: FactoryLoaderHost;
    readonly registerBoard: RegisterBoard;
  }): Promise<boolean> {
    const plan = params.plan ?? this.confirm;
    if (!plan) return false;
    if (ACTIVE_PROVISIONS.has(plan.entryId)) return false;
    this.confirm = null;
    ACTIVE_PROVISIONS.add(plan.entryId);

    const nowMs = (this.deps.now ?? Date.now)();
    try {
      const latest = await this.loadLocal();
      const entry = latest.entries.find((e) => e.id === plan.entryId);
      if (!entry || isProvisionLockActive(entry, nowMs)) return false;

      // Board already exists: never run board.ts or lanes.ts; read back and register only.
      if (plan.dryRun.exists !== null) {
        this.stepByRepo.set(entry.id, 'added');
        params.host.notify();
        const { url } = plan.dryRun.exists;
        const found = await this.whileChecking(
          entry.id,
          () => params.host.notify(),
          () => readOpenBoard(url, entry.machine, params.current, this.deps.exec),
        );
        if (!found) {
          this.stopByRepo.set(
            entry.id,
            describeProvisionStop('unknown', {
              detail: 'Could not read the existing board back from GitHub.',
            }),
          );
          return false;
        }
        const unsaved = await addBoard({
          repository: entry.repository,
          machine: entry.machine,
          found,
          operator: plan.dryRun.operator || undefined,
          registerBoard: params.registerBoard,
        });
        if (unsaved) {
          this.stopByRepo.set(entry.id, unsaved);
          return false;
        }
        await this.removeRepository(entry.id);
        return true;
      }

      // Phase 1: persist `creating` + exact dry-run title and owner BEFORE running `board.ts`.
      await this.updateRegister({
        kind: 'acquire-lock',
        id: entry.id,
        phase: 'creating',
        nowMs,
        expectedBoardTitle: plan.dryRun.title,
        expectedBoardOwner: plan.dryRun.owner,
      });
      this.stepByRepo.set(entry.id, 'board');
      params.host.notify();

      const created = await createBoard({
        machine: entry.machine,
        machineLabel: plan.machineLabel,
        folder: plan.folder,
        skillDir: plan.skillDir,
        repository: entry.repository,
        hasConfigOnDefaultBranch: entry.hasConfigOnDefaultBranch === true,
        run: this.deps.exec,
      });
      if (!created.ok) {
        // Phase `creating` and its lock stay as they are: only Check boards may release them.
        this.stopByRepo.set(entry.id, created.stop);
        return false;
      }

      const boardUrl = created.output.created?.url ?? created.output.exists?.url ?? null;
      const boardTitle = created.output.title;
      const linkWarning = created.output.notLinkedReason;

      // Phase 2: persist `lanes-missing` IMMEDIATELY after `board.ts` succeeds.
      await this.updateRegister({
        kind: 'advance-phase',
        id: entry.id,
        phase: 'lanes-missing',
        nowMs: (this.deps.now ?? Date.now)(),
        boardUrl,
        boardTitle,
        expectedBoardTitle: plan.dryRun.title,
        expectedBoardOwner: plan.dryRun.owner,
        linkWarning,
      });

      return await this.runLanesAndRegister({
        entryId: entry.id,
        repository: entry.repository,
        machine: entry.machine,
        machineLabel: plan.machineLabel,
        folder: plan.folder,
        skillDir: plan.skillDir,
        hasConfigOnDefaultBranch: entry.hasConfigOnDefaultBranch === true,
        boardUrl,
        boardTitle,
        expectedBoardTitle: plan.dryRun.title,
        expectedBoardOwner: plan.dryRun.owner,
        linkWarning,
        current: params.current,
        host: params.host,
        registerBoard: params.registerBoard,
      });
    } finally {
      this.stepByRepo.delete(plan.entryId);
      ACTIVE_PROVISIONS.delete(plan.entryId);
      params.host.notify();
    }
  }

  /** Resumes `lanes-missing` safely: checks `items.totalCount === 0` before running `lanes.ts`. */
  async finishSetup(params: {
    readonly entry: RepositoryEntry;
    readonly machineLabel: string;
    readonly spaceFolders: readonly string[];
    readonly current: () => boolean;
    readonly host: FactoryLoaderHost;
    readonly registerBoard: RegisterBoard;
  }): Promise<boolean> {
    const { entry, machineLabel } = params;
    if (ACTIVE_PROVISIONS.has(entry.id)) return false;
    const nowMs = (this.deps.now ?? Date.now)();
    if (isProvisionLockActive(entry, nowMs)) return false;
    ACTIVE_PROVISIONS.add(entry.id);
    this.stopByRepo.delete(entry.id);

    try {
      const latest = await this.loadLocal();
      const fresh = latest.entries.find((e) => e.id === entry.id);
      if (!fresh?.folder) {
        this.stopByRepo.set(
          entry.id,
          describeProvisionStop('no-checkout', { repository: entry.repository, machineLabel }),
        );
        return false;
      }
      const skill = await locateSkill({
        machine: fresh.machine,
        machineLabel,
        rememberedPath: getSkillDirForMachine(latest, fresh.machine),
        spaceFolders: params.spaceFolders,
        checkoutFolder: fresh.folder,
        run: this.deps.exec,
      });
      if (!skill.ok) {
        if (skill.choices) this.skillChoicesByRepo.set(fresh.id, skill.choices);
        this.stopByRepo.set(entry.id, skill.stop);
        return false;
      }

      this.register = await changeRepositoryRegister(
        latest,
        { kind: 'acquire-lock', id: fresh.id, phase: 'lanes-missing', nowMs },
        this.deps.cache,
      );

      return await this.runLanesAndRegister({
        entryId: fresh.id,
        repository: fresh.repository,
        machine: fresh.machine,
        machineLabel,
        folder: fresh.folder,
        skillDir: skill.path,
        hasConfigOnDefaultBranch: fresh.hasConfigOnDefaultBranch === true,
        boardUrl: fresh.boardUrl ?? null,
        boardTitle: fresh.boardTitle ?? fresh.expectedBoardTitle ?? null,
        expectedBoardTitle: fresh.expectedBoardTitle ?? fresh.boardTitle ?? null,
        expectedBoardOwner: fresh.expectedBoardOwner ?? null,
        linkWarning: fresh.linkWarning ?? null,
        current: params.current,
        host: params.host,
        registerBoard: params.registerBoard,
      });
    } finally {
      this.stepByRepo.delete(entry.id);
      ACTIVE_PROVISIONS.delete(entry.id);
      params.host.notify();
    }
  }

  /** Registers an already-created board without running `lanes.ts` (for boards with cards). */
  async addExistingBoard(params: {
    readonly entry: RepositoryEntry;
    readonly current: () => boolean;
    readonly notify?: (() => void) | undefined;
    readonly registerBoard: RegisterBoard;
  }): Promise<boolean> {
    const { entry } = params;
    const boardUrl = entry.boardUrl ?? null;
    const found: LocatedBoard | null = boardUrl
      ? await this.whileChecking(entry.id, params.notify, () =>
          readOpenBoard(boardUrl, entry.machine, params.current, this.deps.exec),
        )
      : await this.whileChecking(entry.id, params.notify, async () => {
          try {
            return await findExactExpectedBoard(
              entry.machine,
              entry.expectedBoardTitle ?? entry.boardTitle ?? null,
              entry.expectedBoardOwner ?? null,
              params.current,
              this.deps.exec,
            );
          } catch {
            return null;
          }
        });
    if (!found) {
      this.stopByRepo.set(
        entry.id,
        describeProvisionStop('unknown', {
          detail: 'Could not read the board from GitHub.',
        }),
      );
      return false;
    }
    const unsaved = await addBoard({
      repository: entry.repository,
      machine: entry.machine,
      found,
      registerBoard: params.registerBoard,
    });
    if (unsaved) {
      this.stopByRepo.set(entry.id, unsaved);
      return false;
    }
    if (entry.linkWarning) {
      this.lastWarning = describeProvisionStop('unlinked-warning', {
        repository: entry.repository,
        detail: entry.linkWarning,
      });
    }
    await this.removeRepository(entry.id);
    return true;
  }

  /**
   * Checks GitHub after a timeout, failed real run, or broken `creating` lock before allowing any retry.
   * Matches ONLY the exact board title and owner recorded from `--dry-run`.
   * While the lock is still valid, `found` counts immediately, while `absent` waits until expiry.
   * A failed or incomplete read throws and leaves the entry and its lock as they were.
   */
  checkBoardsAfterTimeout(params: {
    readonly entry: RepositoryEntry;
    readonly current: () => boolean;
    readonly notify?: (() => void) | undefined;
  }): Promise<'found' | 'absent' | 'waiting'> {
    return this.whileChecking(params.entry.id, params.notify, () =>
      this.checkBoardsNow(params.entry, params.current),
    );
  }

  private async checkBoardsNow(
    entry: RepositoryEntry,
    current: () => boolean,
  ): Promise<'found' | 'absent' | 'waiting'> {
    const latest = await this.loadLocal();
    const fresh = latest.entries.find((e) => e.id === entry.id) ?? entry;
    const { status, change, stop } = await checkForCreatedBoard({
      entry: fresh,
      current,
      now: this.deps.now ?? Date.now,
      run: this.deps.exec,
    });
    if (change) {
      this.register = await changeRepositoryRegister(latest, change, this.deps.cache);
    }
    if (stop) this.stopByRepo.set(fresh.id, stop);
    else this.stopByRepo.delete(fresh.id);
    return status;
  }

  copyCommand(key: string, command: string, cx: Context): void {
    cx.write_to_clipboard(command);
    this.copiedKey = key;
    cx.notify();
  }

  private async runLanesAndRegister(
    params: LanesSetupParams & {
      readonly entryId: string;
      readonly linkWarning: string | null;
      readonly host: FactoryLoaderHost;
      readonly registerBoard: RegisterBoard;
    },
  ): Promise<boolean> {
    const { entryId } = params;
    this.stepByRepo.set(entryId, 'lanes');
    params.host.notify();
    const notify = () => params.host.notify();

    const lanes = await setUpLanes(params, {
      run: this.deps.exec,
      whileChecking: (work) => this.whileChecking(entryId, notify, work),
      sleep: this.deps.sleep ?? params.host.sleep ?? (() => Promise.resolve()),
      retryDelaysMs: this.deps.pointerRetryDelaysMs ?? DEFAULT_POINTER_RETRY_DELAYS_MS,
    });
    if (!lanes.ok) return await this.stopWithLanesMissing(entryId, lanes.stop, lanes.known);

    // Step 3: read the board back by its address (own read, not script text), register, remove repo.
    this.stepByRepo.set(entryId, 'added');
    params.host.notify();
    const targetBoard = await this.whileChecking(entryId, notify, () =>
      readOpenBoard(lanes.known.boardUrl, params.machine, params.current, this.deps.exec),
    );
    if (!targetBoard) {
      const stop = describeProvisionStop('unknown', {
        detail: 'Lanes were written, but the board could not be read back from GitHub.',
      });
      return await this.stopWithLanesMissing(entryId, stop, lanes.known);
    }

    const unsaved = await addBoard({
      repository: params.repository,
      machine: params.machine,
      found: targetBoard,
      registerBoard: params.registerBoard,
    });
    if (unsaved) {
      return await this.stopWithLanesMissing(entryId, unsaved, {
        boardUrl: targetBoard.url,
        boardTitle: targetBoard.name,
      });
    }
    await this.removeRepository(entryId);

    if (params.linkWarning) {
      this.lastWarning = describeProvisionStop('unlinked-warning', {
        repository: params.repository,
        detail: params.linkWarning,
      });
    }
    return true;
  }

  /** Frees the lock, keeps what is known of the board, and only then shows `stop` on the card. */
  private async stopWithLanesMissing(
    id: string,
    stop: ProvisionStopNotice,
    known: KnownBoard | null,
  ): Promise<false> {
    await this.updateRegister({ kind: 'release-lock', id, phase: 'lanes-missing', ...known });
    this.stopByRepo.set(id, stop);
    return false;
  }

  /** Marks the repository's card as waiting for GitHub while `work` runs. */
  private async whileChecking<T>(
    id: string,
    notify: (() => void) | undefined,
    work: () => Promise<T>,
  ): Promise<T> {
    this.checkingByRepo.add(id);
    notify?.();
    try {
      return await work();
    } finally {
      this.checkingByRepo.delete(id);
      notify?.();
    }
  }
}

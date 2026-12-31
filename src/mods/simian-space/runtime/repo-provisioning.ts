/**
 * Runtime provisioning controller for added repositories awaiting board creation.
 * Enforces dry-run + explicit confirmation, single-flight CAS locks across tabs/windows,
 * phase persistence before each step, and independent card-count checks before `lanes.ts`.
 */

import type { Context } from 'gpui-kit';
import { createKitHost } from '../../../lib/simian-herdr-ui/adapter/host.ts';
import type { FactoryLoaderHost } from '../io/async-host.ts';
import type { CacheDeps } from '../io/cache.ts';
import { discoverBoards } from '../io/discover-boards.ts';
import type { ExecFn } from '../io/github.ts';
import {
  type BoardReadBack,
  findMatchingCheckouts,
  findOwnerBoardsByTitle,
  findSkillDir,
  pickLocalFolder,
  readBoard,
  runBoardCreate,
  runBoardDryRun,
  runLanesSetup,
  verifyRemoteCheckoutPath,
  verifySkillDirPath,
} from '../io/provision-board.ts';
import {
  changeRepositoryRegister,
  getSkillDirForMachine,
  type RepositoryRegister,
  type RepositoryRegisterChange,
  readRepositoryRegister,
} from '../io/repository-register.ts';
import { parseRepositoryAddress } from '../model/board-url.ts';
import {
  type CheckoutCandidate,
  chooseProvisionedFactoryName,
  describeProvisionStop,
  formatLockWait,
  isProvisionLockActive,
  isProvisionLockBroken,
  type ParsedBoardScriptOutput,
  PROVISION_LOCK_TTL_MS,
  type ProvisionStopNotice,
  type RepositoryEntry,
} from '../model/provisioning.ts';

export type ProvisionActiveStep = 'board' | 'lanes' | 'added';

export interface ProvisionConfirmState {
  readonly entryId: string;
  readonly repository: string;
  readonly machine: string | null;
  readonly machineLabel: string;
  readonly folder: string;
  readonly skillDir: string;
  readonly dryRun: ParsedBoardScriptOutput;
}

export interface ProvisioningDeps {
  readonly exec?: ExecFn | undefined;
  readonly pickFolder?: ((prompt: string) => Promise<string | null>) | undefined;
  readonly cache?: CacheDeps | undefined;
  readonly now?: (() => number) | undefined;
  readonly sleep?: ((ms: number) => Promise<void>) | undefined;
  readonly pointerRetryDelaysMs?: readonly number[] | undefined;
}

/** A board found on GitHub: its cleaned title and its address. */
interface LocatedBoard {
  readonly name: string;
  readonly url: string;
}

const ACTIVE_PROVISIONS = new Set<string>();
/** Four 3 s pauses (five dry-run attempts over ~15 s) while waiting for GitHub project list lag. */
const DEFAULT_POINTER_RETRY_DELAYS_MS: readonly number[] = [3_000, 3_000, 3_000, 3_000];

/** Manages repository entries, dry-run confirmation, and single-flight board setup. */
export class RepoProvisioning {
  readonly dialogHost = createKitHost();
  register: RepositoryRegister | null = null;
  confirm: ProvisionConfirmState | null = null;
  copiedKey = '';
  lastWarning: ProvisionStopNotice | null = null;
  readonly stepByRepo = new Map<string, ProvisionActiveStep>();
  /** Repositories whose card waits for a read of GitHub (Check boards or a board read-back). */
  readonly checkingByRepo = new Set<string>();
  readonly stopByRepo = new Map<string, ProvisionStopNotice>();
  readonly checkoutChoicesByRepo = new Map<string, readonly CheckoutCandidate[]>();
  readonly skillChoicesByRepo = new Map<string, readonly string[]>();
  readonly checkoutDraftByRepo = new Map<string, string>();
  readonly skillDraftByRepo = new Map<string, string>();
  readonly editingPathByRepo = new Map<string, 'checkout' | 'skill'>();
  private readonly deps: ProvisioningDeps;

  constructor(deps: ProvisioningDeps = {}) {
    this.deps = deps;
  }

  get entries(): readonly RepositoryEntry[] {
    return this.register?.entries ?? [];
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
    this.stepByRepo.clear();
    this.stopByRepo.clear();
    this.checkoutChoicesByRepo.clear();
    this.skillChoicesByRepo.clear();
    this.checkoutDraftByRepo.clear();
    this.skillDraftByRepo.clear();
    this.editingPathByRepo.clear();
  }

  async loadLocal(): Promise<RepositoryRegister> {
    const reg = await readRepositoryRegister(this.deps.cache);
    this.register = reg;
    for (const entry of reg.entries) {
      if (entry.folder) {
        this.clearCheckoutStop(entry.id);
      }
    }
    return reg;
  }

  async addRepository(params: {
    readonly rawRepository: string;
    readonly machine: string | null;
    readonly spaceFolders: readonly string[];
    readonly hasConfigOnDefaultBranch?: boolean | undefined;
  }): Promise<RepositoryEntry> {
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
    } else if (match.timedOut) {
      this.stopByRepo.set(added.id, describeProvisionStop('checkout-search-timeout'));
    } else if (match.choices.length > 1) {
      this.checkoutChoicesByRepo.set(added.id, match.choices);
      this.stopByRepo.set(
        added.id,
        describeProvisionStop('multiple-checkouts', { repository: added.repository }),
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
   * Writes nothing to GitHub or the checkout.
   */
  async prepareSetup(params: {
    readonly entry: RepositoryEntry;
    readonly machineLabel: string;
    readonly spaceFolders: readonly string[];
  }): Promise<boolean> {
    const { entry, machineLabel, spaceFolders } = params;
    const nowMs = (this.deps.now ?? Date.now)();
    this.stopByRepo.delete(entry.id);
    this.lastWarning = null;

    if (entry.phase === 'creating') {
      if (isProvisionLockActive(entry, nowMs)) {
        const waitMs = PROVISION_LOCK_TTL_MS - (nowMs - (entry.lockedAtMs ?? nowMs));
        this.stopByRepo.set(
          entry.id,
          describeProvisionStop('lock-active', { waitText: formatLockWait(waitMs) }),
        );
      } else if (isProvisionLockBroken(entry, nowMs)) {
        this.stopByRepo.set(entry.id, describeProvisionStop('timeout'));
      } else {
        this.stopByRepo.set(entry.id, describeProvisionStop('create-uncertain'));
      }
      return false;
    }
    if (isProvisionLockActive(entry, nowMs) || ACTIVE_PROVISIONS.has(entry.id)) {
      return false;
    }

    let folder = entry.folder;
    if (!folder) {
      const match = await findMatchingCheckouts(
        entry.repository,
        entry.machine,
        spaceFolders,
        this.deps.exec,
      );
      if (match.noUnixShell) {
        this.stopByRepo.set(entry.id, describeProvisionStop('no-unix-shell'));
        return false;
      }
      if (match.machineUnavailable) {
        this.stopByRepo.set(
          entry.id,
          describeProvisionStop('machine-unavailable', { machineLabel }),
        );
        return false;
      }
      if (match.timedOut) {
        this.stopByRepo.set(entry.id, describeProvisionStop('checkout-search-timeout'));
        return false;
      }
      if (match.choices.length > 1) {
        this.checkoutChoicesByRepo.set(entry.id, match.choices);
        this.stopByRepo.set(
          entry.id,
          describeProvisionStop('multiple-checkouts', {
            repository: entry.repository,
            machineLabel,
          }),
        );
        return false;
      }
      if (!match.chosen) {
        this.stopByRepo.set(
          entry.id,
          describeProvisionStop('no-checkout', { repository: entry.repository, machineLabel }),
        );
        return false;
      }
      folder = match.chosen;
      await this.chooseFolder(entry.id, folder);
    }

    const rememberedSkill = getSkillDirForMachine(this.register, entry.machine);
    const skillProbe = await findSkillDir(entry.machine, rememberedSkill, this.deps.exec, {
      spaceFolders,
      checkoutFolder: folder,
    });
    if (skillProbe.noUnixShell) {
      this.stopByRepo.set(entry.id, describeProvisionStop('no-unix-shell'));
      return false;
    }
    if (skillProbe.machineUnavailable) {
      this.stopByRepo.set(entry.id, describeProvisionStop('machine-unavailable', { machineLabel }));
      return false;
    }
    if (skillProbe.choices.length > 1) {
      this.skillChoicesByRepo.set(entry.id, skillProbe.choices);
      this.stopByRepo.set(entry.id, describeProvisionStop('multiple-skills', { machineLabel }));
      return false;
    }
    if (!skillProbe.path) {
      this.stopByRepo.set(entry.id, describeProvisionStop('no-skill', { machineLabel }));
      return false;
    }
    this.skillChoicesByRepo.delete(entry.id);
    if (skillProbe.path !== rememberedSkill && this.register) {
      this.register = await changeRepositoryRegister(
        this.register,
        { kind: 'set-skill-dir', machine: entry.machine, path: skillProbe.path },
        this.deps.cache,
      );
    }

    const dry = await runBoardDryRun({
      machine: entry.machine,
      folder,
      skillDir: skillProbe.path,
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

    this.confirm = {
      entryId: entry.id,
      repository: entry.repository,
      machine: entry.machine,
      machineLabel,
      folder,
      skillDir: skillProbe.path,
      dryRun: dry.dryRun,
    };
    this.dialogHost.focusPart('registration-provision-dialog-cancel:root');
    return true;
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
    readonly registerBoard: (board: {
      readonly name: string;
      readonly repository: string;
      readonly boardTitle: string;
      readonly operator?: string | null | undefined;
      readonly url: string;
      readonly machine: string | null;
    }) => Promise<boolean>;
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
        const found = await this.readOpenBoard(
          entry.id,
          plan.dryRun.exists.url,
          entry.machine,
          params.current,
          () => params.host.notify(),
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
        const saved = await params.registerBoard({
          name: chooseProvisionedFactoryName({
            repository: entry.repository,
            boardTitle: found.name,
            operator: plan.dryRun.operator || undefined,
            existingNames: [],
          }),
          repository: entry.repository,
          boardTitle: found.name,
          operator: plan.dryRun.operator || undefined,
          url: found.url,
          machine: entry.machine,
        });
        if (!saved) {
          this.stopByRepo.set(
            entry.id,
            describeProvisionStop('unknown', {
              detail:
                'Could not save the factory to the register. Your repository entry was kept so you can try again.',
            }),
          );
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

      const created = await runBoardCreate({
        machine: entry.machine,
        folder: plan.folder,
        skillDir: plan.skillDir,
        repository: entry.repository,
        hasConfigOnDefaultBranch: entry.hasConfigOnDefaultBranch === true,
        run: this.deps.exec,
      });
      if (!created.ok) {
        // After a real `board.ts` run, ANY failure leaves board existence unknown and the
        // remote script may still be running (e.g. connection dropped). Keep BOTH phase
        // `creating` AND `lockedAtMs` intact so Check boards waits for expiry when absent.
        const stop =
          created.stopKind === 'timeout'
            ? describeProvisionStop('timeout', {
                repository: entry.repository,
                machineLabel: plan.machineLabel,
                detail: created.detail,
              })
            : describeProvisionStop('create-uncertain', {
                repository: entry.repository,
                machineLabel: plan.machineLabel,
                detail: created.detail,
              });
        this.stopByRepo.set(entry.id, stop);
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
    readonly registerBoard: (board: {
      readonly name: string;
      readonly repository: string;
      readonly boardTitle: string;
      readonly operator?: string | null | undefined;
      readonly url: string;
      readonly machine: string | null;
    }) => Promise<boolean>;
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
      const skillProbe = await findSkillDir(
        fresh.machine,
        getSkillDirForMachine(latest, fresh.machine),
        this.deps.exec,
        { spaceFolders: params.spaceFolders, checkoutFolder: fresh.folder },
      );
      if (skillProbe.noUnixShell) {
        this.stopByRepo.set(entry.id, describeProvisionStop('no-unix-shell'));
        return false;
      }
      if (skillProbe.machineUnavailable) {
        this.stopByRepo.set(
          entry.id,
          describeProvisionStop('machine-unavailable', { machineLabel }),
        );
        return false;
      }
      if (skillProbe.choices.length > 1) {
        this.skillChoicesByRepo.set(fresh.id, skillProbe.choices);
        this.stopByRepo.set(entry.id, describeProvisionStop('multiple-skills', { machineLabel }));
        return false;
      }
      if (!skillProbe.path) {
        this.stopByRepo.set(entry.id, describeProvisionStop('no-skill', { machineLabel }));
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
        skillDir: skillProbe.path,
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
    readonly registerBoard: (board: {
      readonly name: string;
      readonly repository: string;
      readonly boardTitle: string;
      readonly operator?: string | null | undefined;
      readonly url: string;
      readonly machine: string | null;
    }) => Promise<boolean>;
  }): Promise<boolean> {
    const { entry } = params;
    const boardUrl = entry.boardUrl ?? null;
    const found: LocatedBoard | null = boardUrl
      ? await this.readOpenBoard(entry.id, boardUrl, entry.machine, params.current, params.notify)
      : await this.whileChecking(entry.id, params.notify, async () => {
          try {
            return await this.findExactExpectedBoard(
              entry.machine,
              entry.expectedBoardTitle ?? entry.boardTitle ?? null,
              entry.expectedBoardOwner ?? null,
              params.current,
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
    const saved = await params.registerBoard({
      name: chooseProvisionedFactoryName({
        repository: entry.repository,
        boardTitle: found.name,
        existingNames: [],
      }),
      repository: entry.repository,
      boardTitle: found.name,
      url: found.url,
      machine: entry.machine,
    });
    if (!saved) {
      this.stopByRepo.set(
        entry.id,
        describeProvisionStop('unknown', {
          detail:
            'Could not save the factory to the register. Your repository entry was kept so you can try again.',
        }),
      );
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
    const expectedTitle = fresh.expectedBoardTitle ?? fresh.boardTitle ?? null;
    const expectedOwner = fresh.expectedBoardOwner ?? null;
    const found = await this.findExactExpectedBoard(
      fresh.machine,
      expectedTitle,
      expectedOwner,
      current,
    );
    if (found) {
      this.register = await changeRepositoryRegister(
        latest,
        {
          kind: 'release-lock',
          id: fresh.id,
          phase: 'lanes-missing',
          boardUrl: found.url,
          boardTitle: found.name,
        },
        this.deps.cache,
      );
      this.stopByRepo.set(fresh.id, describeProvisionStop('lanes-missing'));
      return 'found';
    }

    const nowMs = (this.deps.now ?? Date.now)();
    if (isProvisionLockActive(fresh, nowMs)) {
      const waitMs = Math.max(1_000, PROVISION_LOCK_TTL_MS - (nowMs - (fresh.lockedAtMs ?? nowMs)));
      this.stopByRepo.set(
        fresh.id,
        describeProvisionStop('lock-active', { waitText: formatLockWait(waitMs) }),
      );
      return 'waiting';
    }

    this.register = await changeRepositoryRegister(
      latest,
      {
        kind: 'release-lock',
        id: fresh.id,
        phase: 'added',
        expectedBoardTitle: null,
        expectedBoardOwner: null,
      },
      this.deps.cache,
    );
    this.stopByRepo.delete(fresh.id);
    return 'absent';
  }

  copyCommand(key: string, command: string, cx: Context): void {
    cx.write_to_clipboard(command);
    this.copiedKey = key;
    cx.notify();
  }

  private async runLanesAndRegister(params: {
    readonly entryId: string;
    readonly repository: string;
    readonly machine: string | null;
    readonly machineLabel: string;
    readonly folder: string;
    readonly skillDir: string;
    readonly hasConfigOnDefaultBranch: boolean;
    readonly boardUrl: string | null;
    readonly boardTitle: string | null;
    readonly expectedBoardTitle: string | null;
    readonly expectedBoardOwner: string | null;
    readonly linkWarning: string | null;
    readonly current: () => boolean;
    readonly host: FactoryLoaderHost;
    readonly registerBoard: (board: {
      readonly name: string;
      readonly repository: string;
      readonly boardTitle: string;
      readonly operator?: string | null | undefined;
      readonly url: string;
      readonly machine: string | null;
    }) => Promise<boolean>;
  }): Promise<boolean> {
    this.stepByRepo.set(params.entryId, 'lanes');
    params.host.notify();
    const notify = () => params.host.notify();

    // Without a known address, look for the exact expected title at the expected owner only.
    let knownUrl = params.boardUrl;
    let knownTitle = params.boardTitle;
    if (!knownUrl) {
      const located = await this.whileChecking(params.entryId, notify, async () => {
        try {
          return await this.findExactExpectedBoard(
            params.machine,
            params.expectedBoardTitle ?? params.boardTitle,
            params.expectedBoardOwner,
            params.current,
          );
        } catch {
          return null;
        }
      });
      if (located) {
        knownUrl = located.url;
        knownTitle = located.name;
      }
    }
    if (!knownUrl) {
      await this.updateRegister({
        kind: 'release-lock',
        id: params.entryId,
        phase: 'lanes-missing',
      });
      this.stopByRepo.set(params.entryId, describeProvisionStop('lanes-missing'));
      return false;
    }

    // Own read of the board before running lanes.ts: only items.totalCount === 0 allows it.
    const counted = await this.readOpenBoard(
      params.entryId,
      knownUrl,
      params.machine,
      params.current,
      notify,
    );
    if (!counted) {
      await this.updateRegister({
        kind: 'release-lock',
        id: params.entryId,
        phase: 'lanes-missing',
        boardUrl: knownUrl,
        boardTitle: knownTitle,
      });
      this.stopByRepo.set(params.entryId, describeProvisionStop('lanes-missing'));
      return false;
    }
    const urlForCount = counted.url;
    const titleForCount = counted.name;

    if (counted.itemCount > 0) {
      await this.updateRegister({
        kind: 'release-lock',
        id: params.entryId,
        phase: 'lanes-missing',
        boardUrl: urlForCount,
        boardTitle: titleForCount,
      });
      this.stopByRepo.set(
        params.entryId,
        describeProvisionStop('board-has-cards', { cardCount: counted.itemCount }),
      );
      return false;
    }

    // Before re-running `board.ts` to refresh `runs/board.json`, run `board.ts --dry-run`
    // first so we NEVER create a second board when GitHub's project list lags behind create.
    // Retry a few times over ~15 s if the board is not listed yet, then stop cleanly.
    const retryDelays = this.deps.pointerRetryDelaysMs ?? DEFAULT_POINTER_RETRY_DELAYS_MS;
    const sleep = this.deps.sleep ?? params.host.sleep ?? (() => Promise.resolve());
    let dryConfirmedExists = false;
    for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
      if (!params.current()) break;
      const dryCheck = await runBoardDryRun({
        machine: params.machine,
        folder: params.folder,
        skillDir: params.skillDir,
        repository: params.repository,
        hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
        run: this.deps.exec,
      });
      if (!dryCheck.ok) {
        await this.updateRegister({
          kind: 'release-lock',
          id: params.entryId,
          phase: 'lanes-missing',
          boardUrl: urlForCount,
          boardTitle: titleForCount,
        });
        this.stopByRepo.set(
          params.entryId,
          describeProvisionStop(dryCheck.stopKind, {
            repository: params.repository,
            machineLabel: params.machineLabel,
            detail: dryCheck.detail,
          }),
        );
        return false;
      }
      if (dryCheck.dryRun.exists !== null) {
        if (dryCheck.dryRun.exists.url.toLowerCase() !== urlForCount.toLowerCase()) {
          await this.updateRegister({
            kind: 'release-lock',
            id: params.entryId,
            phase: 'lanes-missing',
            boardUrl: urlForCount,
            boardTitle: titleForCount,
          });
          this.stopByRepo.set(
            params.entryId,
            describeProvisionStop('pointer-mismatch', {
              detail: `board.ts --dry-run saw ${dryCheck.dryRun.exists.url} instead of the empty board ${urlForCount}, so lanes were not rewritten.`,
            }),
          );
          return false;
        }
        dryConfirmedExists = true;
        break;
      }
      const waitMs = retryDelays[attempt];
      if (waitMs !== undefined) {
        await sleep(waitMs);
      }
    }

    if (!dryConfirmedExists) {
      await this.updateRegister({
        kind: 'release-lock',
        id: params.entryId,
        phase: 'lanes-missing',
        boardUrl: urlForCount,
        boardTitle: titleForCount,
      });
      this.stopByRepo.set(params.entryId, describeProvisionStop('board-not-listed-yet'));
      return false;
    }

    // Dry run confirmed `exists` with the exact counted address: now run `board.ts` once
    // to refresh `runs/board.json` and verify its returned address still equals `urlForCount`.
    const pointerSync = await runBoardCreate({
      machine: params.machine,
      folder: params.folder,
      skillDir: params.skillDir,
      repository: params.repository,
      hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
      run: this.deps.exec,
    });
    const pointerUrl = pointerSync.ok
      ? (pointerSync.output.exists?.url ?? pointerSync.output.created?.url ?? null)
      : null;
    if (!(pointerSync.ok && pointerUrl) || pointerUrl.toLowerCase() !== urlForCount.toLowerCase()) {
      await this.updateRegister({
        kind: 'release-lock',
        id: params.entryId,
        phase: 'lanes-missing',
        boardUrl: urlForCount,
        boardTitle: titleForCount,
      });
      this.stopByRepo.set(
        params.entryId,
        describeProvisionStop('pointer-mismatch', {
          detail: pointerSync.ok
            ? `board.ts pointed to ${pointerUrl ?? 'an unknown board'} instead of the empty board ${urlForCount}, so lanes were not rewritten.`
            : (pointerSync.detail ??
              'Could not verify runs/board.json with board.ts before writing lanes.'),
        }),
      );
      return false;
    }

    const lanes = await runLanesSetup({
      machine: params.machine,
      folder: params.folder,
      skillDir: params.skillDir,
      run: this.deps.exec,
    });
    if (!lanes.ok) {
      await this.updateRegister({
        kind: 'release-lock',
        id: params.entryId,
        phase: 'lanes-missing',
        boardUrl: urlForCount,
        boardTitle: titleForCount,
      });
      this.stopByRepo.set(
        params.entryId,
        describeProvisionStop(lanes.stopKind, {
          repository: params.repository,
          machineLabel: params.machineLabel,
          detail: lanes.detail,
        }),
      );
      return false;
    }

    // Step 3: read the board back by its address (own read, not script text), register, remove repo.
    this.stepByRepo.set(params.entryId, 'added');
    params.host.notify();
    const targetBoard = await this.readOpenBoard(
      params.entryId,
      urlForCount,
      params.machine,
      params.current,
      notify,
    );
    if (!targetBoard) {
      await this.updateRegister({
        kind: 'release-lock',
        id: params.entryId,
        phase: 'lanes-missing',
        boardUrl: urlForCount,
        boardTitle: titleForCount,
      });
      this.stopByRepo.set(
        params.entryId,
        describeProvisionStop('unknown', {
          detail: 'Lanes were written, but the board could not be read back from GitHub.',
        }),
      );
      return false;
    }

    const saved = await params.registerBoard({
      name: chooseProvisionedFactoryName({
        repository: params.repository,
        boardTitle: targetBoard.name,
        existingNames: [],
      }),
      repository: params.repository,
      boardTitle: targetBoard.name,
      url: targetBoard.url,
      machine: params.machine,
    });
    if (!saved) {
      await this.updateRegister({
        kind: 'release-lock',
        id: params.entryId,
        phase: 'lanes-missing',
        boardUrl: targetBoard.url,
        boardTitle: targetBoard.name,
      });
      this.stopByRepo.set(
        params.entryId,
        describeProvisionStop('unknown', {
          detail:
            'Could not save the factory to the register. Your repository entry was kept so you can try again.',
        }),
      );
      return false;
    }
    await this.removeRepository(params.entryId);

    if (params.linkWarning) {
      this.lastWarning = describeProvisionStop('unlinked-warning', {
        repository: params.repository,
        detail: params.linkWarning,
      });
    }
    return true;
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

  /**
   * Reads a board whose address is known in one query. Returns null when the read failed,
   * was incomplete, `current()` turned false, or the board is closed.
   */
  private readOpenBoard(
    id: string,
    url: string,
    machine: string | null,
    current: () => boolean,
    notify: (() => void) | undefined,
  ): Promise<BoardReadBack | null> {
    return this.whileChecking(id, notify, async () => {
      try {
        const board = await readBoard(url, machine, current, this.deps.exec);
        return board.closed ? null : board;
      } catch {
        return null;
      }
    });
  }

  /**
   * Looks for the open board with the exact expected title (case-insensitive) at the expected
   * owner, reading only that owner's boards matching the title. Older entries without a
   * recorded title or owner fall back to the full discovery. Returns null only after GitHub
   * was read completely; a failed or incomplete read throws.
   */
  private async findExactExpectedBoard(
    machine: string | null,
    expectedTitle: string | null,
    expectedOwner: string | null,
    current: () => boolean,
  ): Promise<LocatedBoard | null> {
    if (expectedTitle && expectedOwner) {
      const matches = await findOwnerBoardsByTitle(
        expectedOwner,
        expectedTitle,
        machine,
        current,
        this.deps.exec,
      );
      return matches[0] ?? null;
    }
    const { boards, warnings } = await discoverBoards(machine, current, this.deps.exec);
    if (!current() || warnings.length > 0) throw new Error('Incomplete board list.');
    if (!expectedTitle) return null;
    const titleLower = expectedTitle.trim().toLowerCase();
    return boards.find((b) => b.name.toLowerCase() === titleLower) ?? null;
  }
}

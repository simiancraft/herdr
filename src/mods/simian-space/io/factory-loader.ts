/**
 * Asynchronous board-loading state machine for Simian Space.
 * Owns board configuration drafts, cached reopen, single-flight refresh, generation
 * guards, stale-on-failure preservation, and cache-write notices with injected IO so
 * the full contract runs deterministically under `bun test` without importing `herdr`.
 */

import type { BoardTarget } from '../model/board-url.ts';
import { parseBoardUrl } from '../model/board-url.ts';
import type { FactoryLoadState } from '../model/factory/load.ts';
import {
  activeLoadedFactory,
  beginFactoryLoad,
  canStartManualFactoryRefresh,
  completeFactoryLoad,
  failFactoryLoad,
  shouldAutoRefreshFactory,
} from '../model/factory/load.ts';
import type { Factory } from '../model/types.ts';
import type { BoardConfig, CachedFactory, LoadedBoardConfig, SaveCacheResult } from './cache.ts';

interface CancellableTask {
  cancel(): void;
}

export interface FactoryLoaderHost {
  spawn: (run: (host: FactoryLoaderHost) => Promise<void>) => CancellableTask;
  notify: () => void;
}

export interface FactoryLoaderDeps {
  fetchPages: (target: BoardTarget, options: { machine: string | null }) => Promise<unknown[]>;
  loadConfig: () => Promise<BoardConfig | null>;
  loadConfigDetailed?: () => Promise<LoadedBoardConfig>;
  saveConfig: (config: BoardConfig) => Promise<SaveCacheResult> | Promise<void>;
  loadCache: (url: string, machine: string | null) => Promise<CachedFactory | null>;
  saveCache: (entry: CachedFactory) => Promise<SaveCacheResult>;
  formatCacheNotice: (result: SaveCacheResult) => string | null;
  formatConfigSaveNotice?: (result: SaveCacheResult) => string | null;
  formatUnreadableConfigNotice?: () => string;
  buildSnapshot: (pages: readonly unknown[], fetchedAtMs: number) => Factory;
  now: () => number;
  isChecking: () => boolean;
  isVisible: () => boolean;
  isDemoMode: () => boolean;
  onSyncUrlDraft?: (url: string) => void;
  onSnapshotFetchedAt?: (fetchedAtMs: number) => void;
}

interface FactoryLoaderSnapshot {
  readonly boardConfig: BoardConfig | null;
  readonly loadState: FactoryLoadState;
  readonly activeFactory: Factory | null;
  readonly configNotice: string | null;
  readonly cacheNotice: string | null;
  readonly editingConfig: boolean;
  readonly urlDraft: string;
  readonly machineDraft: string | null;
  readonly savingOrLoading: boolean;
}

export class FactoryLoader {
  private readonly deps: FactoryLoaderDeps;
  private boardConfig: BoardConfig | null = null;
  private loadState: FactoryLoadState = { kind: 'never-loaded' };
  private configNotice: string | null = null;
  private cacheNotice: string | null = null;
  private editingConfig = false;
  private urlDraft = '';
  private machineDraft: string | null = null;
  private refreshInFlight = false;
  private lastAttemptAtMs: number | null = null;
  private refreshGeneration = 0;
  private configSaveGeneration = 0;
  private initGeneration = 0;
  private initTask: CancellableTask | null = null;
  private refreshTask: CancellableTask | null = null;
  private configSaveTask: CancellableTask | null = null;

  constructor(deps: FactoryLoaderDeps) {
    this.deps = deps;
  }

  snapshot(): FactoryLoaderSnapshot {
    return {
      boardConfig: this.boardConfig,
      loadState: this.loadState,
      activeFactory: activeLoadedFactory(this.loadState),
      configNotice: this.configNotice,
      cacheNotice: this.cacheNotice,
      editingConfig: this.editingConfig,
      urlDraft: this.urlDraft,
      machineDraft: this.machineDraft,
      savingOrLoading: this.refreshInFlight || this.loadState.kind === 'loading',
    };
  }

  startInit(host: FactoryLoaderHost): void {
    if (this.deps.isChecking()) return;

    const initGen = ++this.initGeneration;
    const saveGenAtStart = this.configSaveGeneration;
    this.initTask = host.spawn(async (asyncHost) => {
      try {
        const loaded: LoadedBoardConfig = this.deps.loadConfigDetailed
          ? await this.deps.loadConfigDetailed()
          : { config: await this.deps.loadConfig(), unreadable: false };
        if (initGen !== this.initGeneration || saveGenAtStart !== this.configSaveGeneration) {
          return;
        }
        if (loaded.unreadable) {
          this.configNotice =
            this.deps.formatUnreadableConfigNotice?.() ??
            'Cannot read data/simian-space/board-config.json in your Herdr home. Move it aside, then save your settings again.';
          asyncHost.notify();
        }
        const config = loaded.config;
        if (config === null) return;
        this.boardConfig = config;
        this.urlDraft = config.url;
        this.machineDraft = config.machine;
        this.deps.onSyncUrlDraft?.(config.url);

        const cached = await this.deps.loadCache(config.url, config.machine);
        if (initGen !== this.initGeneration || saveGenAtStart !== this.configSaveGeneration) {
          return;
        }
        if (cached !== null) {
          this.loadState = completeFactoryLoad(
            { ...cached.factory, fromCache: true },
            cached.fetchedAtMs,
          );
          asyncHost.notify();
        }
        if (!this.deps.isDemoMode()) {
          this.startRefresh(asyncHost);
        }
      } finally {
        if (initGen === this.initGeneration) {
          this.initTask = null;
        }
      }
    });
  }

  startRefresh(host: FactoryLoaderHost): void {
    const config = this.boardConfig;
    if (
      config === null ||
      !canStartManualFactoryRefresh({
        hasConfig: true,
        demoMode: this.deps.isDemoMode(),
        isChecking: this.deps.isChecking(),
        inFlight: this.refreshInFlight,
      })
    ) {
      return;
    }

    const target = parseBoardUrl(config.url);
    if (target === null) {
      this.loadState = failFactoryLoad(
        this.loadState,
        'Saved board URL is not a valid GitHub org or user project URL.',
      );
      host.notify();
      return;
    }

    this.refreshInFlight = true;
    this.lastAttemptAtMs = this.deps.now();
    this.loadState = beginFactoryLoad(this.loadState);
    const generation = ++this.refreshGeneration;
    host.notify();

    this.refreshTask = host.spawn(async (asyncHost) => {
      try {
        const pages = await this.deps.fetchPages(target, { machine: config.machine });
        if (generation !== this.refreshGeneration) return;
        const fetchedAtMs = this.deps.now();
        const factory = this.deps.buildSnapshot(pages, fetchedAtMs);
        this.loadState = completeFactoryLoad(factory, fetchedAtMs);
        this.deps.onSnapshotFetchedAt?.(fetchedAtMs);
        const saveResult = await this.deps.saveCache({
          url: target.url,
          machine: config.machine,
          fetchedAtMs,
          factory,
        });
        if (generation === this.refreshGeneration) {
          this.cacheNotice = this.deps.formatCacheNotice(saveResult);
        }
      } catch (error) {
        if (generation !== this.refreshGeneration) return;
        const message = error instanceof Error ? error.message : String(error);
        this.loadState = failFactoryLoad(this.loadState, message);
      } finally {
        if (generation === this.refreshGeneration) {
          this.refreshInFlight = false;
          this.refreshTask = null;
          asyncHost.notify();
        }
      }
    });
  }

  maybeAutoRefresh(host: FactoryLoaderHost, nowMs: number): boolean {
    if (
      !shouldAutoRefreshFactory({
        hasConfig: this.boardConfig !== null,
        demoMode: this.deps.isDemoMode(),
        isChecking: this.deps.isChecking(),
        isVisible: this.deps.isVisible(),
        inFlight: this.refreshInFlight,
        lastAttemptAtMs: this.lastAttemptAtMs,
        nowMs,
      })
    ) {
      return false;
    }
    this.startRefresh(host);
    return true;
  }

  openConfig(): void {
    this.editingConfig = true;
    this.urlDraft = this.boardConfig?.url ?? this.urlDraft;
    this.machineDraft = this.boardConfig?.machine ?? null;
    this.deps.onSyncUrlDraft?.(this.urlDraft);
  }

  setUrlDraft(nextUrl: string): boolean {
    if (nextUrl === this.urlDraft) return false;
    this.urlDraft = nextUrl;
    return true;
  }

  setMachineDraft(machine: string | null): boolean {
    if (machine === this.machineDraft) return false;
    this.machineDraft = machine;
    return true;
  }

  cancelConfig(): boolean {
    if (this.boardConfig === null) return false;
    this.editingConfig = false;
    this.urlDraft = this.boardConfig.url;
    this.machineDraft = this.boardConfig.machine;
    this.deps.onSyncUrlDraft?.(this.boardConfig.url);
    return true;
  }

  saveConfig(host: FactoryLoaderHost): boolean {
    const parsed = parseBoardUrl(this.urlDraft);
    if (parsed === null || this.deps.isChecking()) return false;

    const nextConfig: BoardConfig = {
      url: parsed.url,
      machine: this.machineDraft,
    };
    const urlChanged = this.boardConfig?.url !== nextConfig.url;
    const machineChanged = this.boardConfig?.machine !== nextConfig.machine;
    const targetChanged = urlChanged || machineChanged;

    this.boardConfig = nextConfig;
    this.urlDraft = nextConfig.url;
    this.deps.onSyncUrlDraft?.(nextConfig.url);
    this.editingConfig = false;

    if (this.initTask !== null) {
      this.initTask.cancel();
      this.initTask = null;
    }
    this.initGeneration += 1;
    if (this.configSaveTask !== null) {
      this.configSaveTask.cancel();
      this.configSaveTask = null;
    }
    if (targetChanged) {
      if (this.refreshTask !== null) {
        this.refreshTask.cancel();
        this.refreshTask = null;
      }
      this.refreshInFlight = false;
      this.refreshGeneration += 1;
      this.loadState = { kind: 'never-loaded' };
      this.cacheNotice = null;
    }
    const saveGen = ++this.configSaveGeneration;
    host.notify();

    this.configSaveTask = host.spawn(async (asyncHost) => {
      try {
        try {
          const saveResult = await this.deps.saveConfig(nextConfig);
          if (saveGen === this.configSaveGeneration) {
            if (saveResult !== undefined) {
              this.configNotice =
                this.deps.formatConfigSaveNotice?.(saveResult) ??
                (saveResult.saved || saveResult.reason === 'checking'
                  ? null
                  : saveResult.reason === 'unreadable-prior'
                    ? 'Settings apply only to this session. Move data/simian-space/board-config.json aside in your Herdr home, then save again.'
                    : 'Could not save board settings this time. Changes apply only to this session.');
            } else {
              this.configNotice = null;
            }
            asyncHost.notify();
          }
        } catch (error) {
          if (saveGen === this.configSaveGeneration) {
            const fallbackResult: SaveCacheResult = {
              saved: false,
              reason: 'write-failed',
              message: error instanceof Error ? error.message : String(error),
            };
            this.configNotice =
              this.deps.formatConfigSaveNotice?.(fallbackResult) ??
              'Could not save board settings this time. Changes apply only to this session.';
            asyncHost.notify();
          }
        }
        if (saveGen !== this.configSaveGeneration) return;
        if (targetChanged) {
          const cached = await this.deps.loadCache(nextConfig.url, nextConfig.machine);
          if (saveGen !== this.configSaveGeneration) return;
          if (
            cached !== null &&
            this.boardConfig?.url === nextConfig.url &&
            this.boardConfig?.machine === nextConfig.machine
          ) {
            this.loadState = completeFactoryLoad(
              { ...cached.factory, fromCache: true },
              cached.fetchedAtMs,
            );
            asyncHost.notify();
          }
        }
        this.startRefresh(asyncHost);
      } finally {
        if (saveGen === this.configSaveGeneration) {
          this.configSaveTask = null;
        }
      }
    });
    return true;
  }

  close(): void {
    this.refreshGeneration += 1;
    this.configSaveGeneration += 1;
    this.initGeneration += 1;
    this.refreshInFlight = false;
    if (this.initTask !== null) {
      this.initTask.cancel();
      this.initTask = null;
    }
    if (this.refreshTask !== null) {
      this.refreshTask.cancel();
      this.refreshTask = null;
    }
    if (this.configSaveTask !== null) {
      this.configSaveTask.cancel();
      this.configSaveTask = null;
    }
  }
}

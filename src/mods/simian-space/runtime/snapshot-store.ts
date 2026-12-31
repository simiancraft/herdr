import type { AsyncContext, Context } from 'gpui-kit';
import { AgentAwayPoller } from '../io/agent-away.ts';
import { AgentUsagePoller } from '../io/agent-usage.ts';
import {
  formatCacheNotice,
  formatConfigSaveNotice,
  formatUnreadableConfigNotice,
  loadBoardConfig,
  loadBoardConfigDetailed,
  loadCachedFactory,
  saveBoardConfig,
  saveCachedFactory,
} from '../io/cache.ts';
import type { FactoryLoaderHost } from '../io/factory-loader.ts';
import { FactoryLoader } from '../io/factory-loader.ts';
import { fetchBoardPages } from '../io/github.ts';
import {
  createHerdrAgentAwayDeps,
  createHerdrAgentUsageDeps,
  isChecking,
  isWindowVisible,
  readHerdrInput,
} from '../io/herdr.ts';
import { BURNDOWN_BLUEPRINT } from '../model/blueprint.data.ts';
import { buildDemoSnapshot } from '../model/demo.ts';
import { buildFactorySnapshot } from '../model/factory/snapshot.ts';
import type { FamilySummary } from '../model/family.ts';
import { computeFamily } from '../model/family.ts';
import { sameLiveInput } from '../model/live/equal.ts';
import { buildLiveSnapshot } from '../model/live/snapshot.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import { indexSnapshot } from '../model/select/snapshot-index.ts';
import type { Factory, LiveInput, SimianSpaceSnapshot } from '../model/types.ts';

/** Adapts a GPUI context to the host interface expected by `FactoryLoader`. */
export function loaderHost(cx: Context | AsyncContext): FactoryLoaderHost {
  return {
    spawn: (run) => cx.spawn((asyncCx) => run(loaderHost(asyncCx))),
    notify: () => cx.notify(),
  };
}

/** Constructs the live FactoryLoader wired to Simian Space I/O and blueprint parsing. */
export function createSimianFactoryLoader(callbacks: {
  isDemoMode: () => boolean;
  onSyncUrlDraft: (url: string) => void;
  onSnapshotFetchedAt: (fetchedAtMs: number) => void;
}): FactoryLoader {
  return new FactoryLoader({
    fetchPages: (target, options) => fetchBoardPages(target, options),
    loadConfig: () => loadBoardConfig(),
    loadConfigDetailed: () => loadBoardConfigDetailed(),
    saveConfig: (config) => saveBoardConfig(config),
    loadCache: (url, machine) => loadCachedFactory(url, machine),
    saveCache: (entry) => saveCachedFactory(entry),
    formatCacheNotice,
    formatConfigSaveNotice,
    formatUnreadableConfigNotice,
    buildSnapshot: (pages, fetchedAtMs) =>
      buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, fetchedAtMs),
    now: () => Date.now(),
    isChecking: () => isChecking(),
    isVisible: () => isWindowVisible(),
    isDemoMode: callbacks.isDemoMode,
    onSyncUrlDraft: callbacks.onSyncUrlDraft,
    onSnapshotFetchedAt: callbacks.onSnapshotFetchedAt,
  });
}

/** Constructs the opt-in live agent usage poller wired to Herdr I/O. */
export function createSimianAgentUsagePoller(callbacks: {
  isDemoMode: () => boolean;
}): AgentUsagePoller {
  return new AgentUsagePoller(createHerdrAgentUsageDeps(callbacks));
}

/** Constructs the opt-in 24-hour retroactive session reader wired to Herdr I/O. */
export function createSimianAgentAwayPoller(callbacks: {
  isDemoMode: () => boolean;
  agentUsage: AgentUsagePoller;
  onSavedDays?: (savedDays: number) => void;
}): AgentAwayPoller {
  return new AgentAwayPoller(
    createHerdrAgentAwayDeps({
      isDemoMode: callbacks.isDemoMode,
      getKnownEnabled: () => callbacks.agentUsage.knownEnabled(),
      getKnownCreatedMs: (address) => callbacks.agentUsage.knownCreatedMs(address),
      onRecoveredTalks: (talks, coverageByAddress) =>
        callbacks.agentUsage.ingestRecoveredTalks(talks, coverageByAddress),
      ...(callbacks.onSavedDays !== undefined ? { onSavedDays: callbacks.onSavedDays } : {}),
    }),
  );
}

interface CachedFamilyEntry {
  factory: Factory;
  familyKey: string;
  summary: FamilySummary;
}

/**
 * Memoizes live and demo snapshots, their indexes, the render clock, and the
 * active factory family summary across renders.
 */
export class SnapshotStore {
  nowMs = Date.now();
  cachedLiveInput: LiveInput | null = null;
  private registered: Factory[] | null = null;
  cachedLiveFactory: Factory | null = null;
  cachedUsageRevision = -1;
  cachedUsageMode: 'off' | 'on' = 'on';
  cachedRateBucket = -1;
  cachedLiveSnapshot: SimianSpaceSnapshot | null = null;
  cachedLiveIndex: SnapshotIndex | null = null;
  cachedDemoSnapshot: SimianSpaceSnapshot | null = null;
  cachedDemoIndex: SnapshotIndex | null = null;
  cachedFamily: CachedFamilyEntry | null = null;

  currentData(
    demoMode: boolean,
    liveFactory: Factory | null,
    registered: Factory[] | null = null,
    agentUsage?: AgentUsagePoller,
    factoryRegister?: SimianSpaceSnapshot['factoryRegister'],
  ): { snapshot: SimianSpaceSnapshot; index: SnapshotIndex } {
    if (demoMode) {
      if (this.cachedDemoSnapshot !== null && this.cachedDemoIndex !== null) {
        return { snapshot: this.cachedDemoSnapshot, index: this.cachedDemoIndex };
      }
      const nextDemo = buildDemoSnapshot(this.nowMs);
      const nextIndex = indexSnapshot(nextDemo);
      this.cachedDemoSnapshot = nextDemo;
      this.cachedDemoIndex = nextIndex;
      return { snapshot: nextDemo, index: nextIndex };
    }

    const input = readHerdrInput();
    const usageRev = agentUsage?.revision() ?? 0;
    const usageMode: 'off' | 'on' =
      agentUsage !== undefined ? (agentUsage.isEnabled() ? 'on' : 'off') : 'on';
    const rateBucket = usageMode === 'on' ? Math.floor(this.nowMs / 15_000) : 0;
    if (
      this.cachedLiveInput !== null &&
      this.cachedLiveSnapshot !== null &&
      this.cachedLiveIndex !== null &&
      this.cachedLiveFactory === liveFactory &&
      this.registered === registered &&
      this.cachedLiveSnapshot.factoryRegister === factoryRegister &&
      this.cachedUsageRevision === usageRev &&
      this.cachedUsageMode === usageMode &&
      this.cachedRateBucket === rateBucket &&
      sameLiveInput(this.cachedLiveInput, input)
    ) {
      return { snapshot: this.cachedLiveSnapshot, index: this.cachedLiveIndex };
    }

    this.nowMs = Date.now();
    const overlays = agentUsage?.overlaysAt(this.nowMs);
    const talks = agentUsage?.talksAt(this.nowMs);
    const talkCoverage = agentUsage?.talkCoverageAt();
    const baseLive = buildLiveSnapshot(input, this.nowMs, overlays, usageMode, talks, talkCoverage);
    const nextLive: SimianSpaceSnapshot = registered
      ? { ...baseLive, registered: true, factories: registered }
      : liveFactory !== null
        ? { ...baseLive, factories: [liveFactory] }
        : baseLive;
    if (factoryRegister !== undefined) nextLive.factoryRegister = factoryRegister;
    const nextIndex = indexSnapshot(nextLive);
    this.cachedLiveInput = input;
    this.cachedLiveFactory = liveFactory;
    this.registered = registered;
    this.cachedUsageRevision = usageRev;
    this.cachedUsageMode = usageMode;
    this.cachedRateBucket = usageMode === 'on' ? Math.floor(this.nowMs / 15_000) : 0;
    this.cachedLiveSnapshot = nextLive;
    this.cachedLiveIndex = nextIndex;
    return { snapshot: nextLive, index: nextIndex };
  }

  resolveFamily(factory: Factory | null, familyKey: string | null): FamilySummary | null {
    if (familyKey === null) {
      this.cachedFamily = null;
      return null;
    }
    if (factory === null) return null;
    if (
      this.cachedFamily !== null &&
      this.cachedFamily.factory === factory &&
      this.cachedFamily.familyKey === familyKey
    ) {
      return this.cachedFamily.summary;
    }
    const summary = computeFamily(factory, familyKey);
    this.cachedFamily = { factory, familyKey, summary };
    return summary;
  }
}

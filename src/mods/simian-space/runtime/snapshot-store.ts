import type { AsyncContext, Context } from 'gpui-kit';
import type { FactoryLoaderHost } from '../io/async-host.ts';
import {
  createHerdrAgentAwayDeps,
  createHerdrAgentTrailDeps,
  createHerdrAgentUsageDeps,
  createHerdrMachineIdDeps,
  readHerdrInput,
} from '../io/herdr.ts';
import { MachineIdReader } from '../io/machine-ids.ts';
import { AgentAwayPoller } from '../io/session-records/away-poller.ts';
import { AgentTrailPoller } from '../io/session-records/trail-poller.ts';
import { AgentUsagePoller } from '../io/session-records/usage-poller.ts';
import { buildDemoSnapshot } from '../model/demo.ts';
import type { FamilySummary } from '../model/family.ts';
import { computeFamily } from '../model/family.ts';
import { sameLiveInput } from '../model/live/equal.ts';
import { type MachineIds, NO_MACHINE_IDS, withSendersHere } from '../model/live/machine-ids.ts';
import { buildLiveSnapshot } from '../model/live/snapshot.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import { indexSnapshot } from '../model/select/snapshot-index.ts';
import type { Factory, LiveInput, SimianSpaceSnapshot } from '../model/types.ts';

/** Adapts a GPUI context to the background task host interface. */
export function loaderHost(cx: Context | AsyncContext): FactoryLoaderHost {
  return {
    spawn: (run) => cx.spawn((asyncCx) => run(loaderHost(asyncCx))),
    notify: () => cx.notify(),
    sleep: (ms) =>
      'sleep' in cx && typeof cx.sleep === 'function' ? cx.sleep(ms) : Promise.resolve(),
  };
}

/** Constructs the opt-in live agent usage poller wired to Herdr I/O. */
export function createSimianAgentUsagePoller(callbacks: {
  isDemoMode: () => boolean;
}): AgentUsagePoller {
  return new AgentUsagePoller(createHerdrAgentUsageDeps(callbacks));
}

/** Constructs the reader of agents' past, behind the same switch as the usage poller. */
export function createSimianAgentTrailPoller(callbacks: {
  isDemoMode: () => boolean;
  agentUsage: AgentUsagePoller;
  repositories: () => readonly string[];
}): AgentTrailPoller {
  return new AgentTrailPoller(
    createHerdrAgentTrailDeps({
      isDemoMode: callbacks.isDemoMode,
      repositories: callbacks.repositories,
      enabled: () => callbacks.agentUsage.knownEnabled(),
      confirmEnabled: () => callbacks.agentUsage.confirmEnabled(),
    }),
  );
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
      confirmEnabled: () => callbacks.agentUsage.confirmEnabled(),
      getKnownCreatedMs: (address) => callbacks.agentUsage.knownCreatedMs(address),
      onRecoveredTalks: (talks, coverageByAddress) =>
        callbacks.agentUsage.ingestRecoveredTalks(talks, coverageByAddress),
      ...(callbacks.onSavedDays !== undefined ? { onSavedDays: callbacks.onSavedDays } : {}),
    }),
  );
}

/** Constructs the reader of the IDs that messages from other machines are signed with. */
export function createSimianMachineIdReader(): MachineIdReader {
  return new MachineIdReader(createHerdrMachineIdDeps());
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
  private machineIds: MachineIds = NO_MACHINE_IDS;
  cachedUsageRevision = -1;
  cachedUsageMode: 'off' | 'on' = 'on';
  cachedRateBucket = -1;
  cachedLiveSnapshot: SimianSpaceSnapshot | null = null;
  cachedLiveIndex: SnapshotIndex | null = null;
  cachedDemoSnapshot: SimianSpaceSnapshot | null = null;
  cachedDemoIndex: SnapshotIndex | null = null;
  cachedFamily: CachedFamilyEntry | null = null;

  private frameInput: LiveInput | null | undefined;
  private readAt = -Infinity;

  /** Only moving maps and chart readings reuse input across frames. Reserve time for the next tick. */
  frame<T>(moving: boolean, draw: () => T): T {
    const age = Date.now() - this.readAt;
    this.frameInput = moving && age >= 0 && age < 150 ? this.cachedLiveInput : null;
    try {
      return draw();
    } finally {
      this.frameInput = undefined;
    }
  }

  currentData(
    demoMode: boolean,
    registered: Factory[] | null = null,
    agentUsage?: AgentUsagePoller,
    factoryRegister?: SimianSpaceSnapshot['factoryRegister'],
    machineIds: MachineIds = NO_MACHINE_IDS,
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

    const input = this.frameInput ?? readHerdrInput();
    if (this.frameInput === null) {
      this.readAt = Date.now();
      this.frameInput = input;
    }
    const usageRev = agentUsage?.revision() ?? 0;
    const usageMode: 'off' | 'on' =
      agentUsage !== undefined ? (agentUsage.isEnabled() ? 'on' : 'off') : 'on';
    const rateBucket = usageMode === 'on' ? Math.floor(this.nowMs / 15_000) : 0;
    if (
      this.cachedLiveInput !== null &&
      this.cachedLiveSnapshot !== null &&
      this.cachedLiveIndex !== null &&
      this.registered === registered &&
      this.machineIds === machineIds &&
      this.cachedLiveSnapshot.factoryRegister === factoryRegister &&
      this.cachedUsageRevision === usageRev &&
      this.cachedUsageMode === usageMode &&
      this.cachedRateBucket === rateBucket &&
      (input === this.cachedLiveInput || sameLiveInput(this.cachedLiveInput, input))
    ) {
      return { snapshot: this.cachedLiveSnapshot, index: this.cachedLiveIndex };
    }

    this.nowMs = Date.now();
    const overlays = agentUsage?.overlaysAt(this.nowMs);
    const recorded = agentUsage?.talksAt(this.nowMs);
    const talks = recorded && withSendersHere(recorded, machineIds);
    const talkCoverage = agentUsage?.talkCoverageAt();
    const baseLive = buildLiveSnapshot(input, this.nowMs, overlays, usageMode, talks, talkCoverage);
    const nextLive: SimianSpaceSnapshot = registered
      ? { ...baseLive, registered: true, factories: registered }
      : baseLive;
    if (factoryRegister !== undefined) nextLive.factoryRegister = factoryRegister;
    const nextIndex = indexSnapshot(nextLive);
    this.cachedLiveInput = input;
    this.registered = registered;
    this.machineIds = machineIds;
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

/** Coordinates 30-second per-machine polling of live agent session records while visible and on. */
import type { AgentUsageStatusInput } from '../../model/format/usage.ts';
import type { HistoryDayRecord, HistoryTalk } from '../../model/history/types.ts';
import { machineIdOf } from '../../model/live/draft.ts';
import type { LiveBodyUsageOverlay, LiveInput, TalkReceiverCoverage } from '../../model/types.ts';
import type { FactoryLoaderHost } from '../async-host.ts';
import {
  collectLiveAgentTargets,
  type LiveAgentTarget,
  loadAgentUsageEnabled,
  resolveDueMachinePidBuckets,
  saveAgentUsageEnabled,
  type UsageExecResult,
} from './config.ts';
import { SessionTalkWindow } from './talk-window.ts';
import {
  buildBodyUsageOverlays,
  type ParsedPidUsageRecord,
  parseAgentUsageStdout,
} from './usage-parse.ts';
import { AGENT_USAGE_SH_SCRIPT } from './usage-script.ts';

export const AGENT_USAGE_POLL_INTERVAL_MS = 30_000;

export interface AgentUsagePollerDeps {
  readonly appHome: () => string;
  readonly isChecking: () => boolean;
  readonly isVisible: () => boolean;
  readonly isDemoMode: () => boolean;
  readonly localPlatform: () => 'linux' | 'macos' | 'windows' | null;
  readonly readTextFile: (path: string) => Promise<string | null>;
  readonly writeTextFile?: (path: string, text: string, expected: string | null) => Promise<null>;
  readonly hc: (args: string[]) => Promise<UsageExecResult>;
  readonly exec: (
    command: string,
    args?: string[],
    options?: { cwd?: string; on?: string | null; timeout?: number },
  ) => Promise<UsageExecResult>;
  readonly now: () => number;
  readonly pollIntervalMs?: number;
  readonly loadRecentHistory?: (
    nowMs: number,
    days: number,
  ) => Promise<readonly HistoryDayRecord[]>;
  readonly mergeAndSaveHistoryDay?: (
    delta: HistoryDayRecord,
  ) => Promise<{ readonly saved: boolean }>;
}

export class AgentUsagePoller {
  private readonly deps: AgentUsagePollerDeps;
  private readonly pollIntervalMs: number;
  private readonly createdMsByAddress = new Map<string, number>();
  private readonly recordByAddress = new Map<string, ParsedPidUsageRecord>();
  private readonly talkWindow = new SessionTalkWindow();
  private readonly lastPollAtByMachineKey = new Map<string, number>();
  private readonly windowsMachineIds = new Set<string>();
  private enabled = false;
  private sessionOverride: boolean | null = null;
  private saveFailed = false;
  private hasPolledWhenEnabled = false;
  private pendingNotify = false;
  private activeWork: Promise<void> | null = null;
  private toggleGen = 0;
  private inFlight = false;
  private closed = false;
  private rev = 0;
  private lastConfigCheckMs = 0;

  constructor(deps: AgentUsagePollerDeps) {
    this.deps = deps;
    this.pollIntervalMs = deps.pollIntervalMs ?? AGENT_USAGE_POLL_INTERVAL_MS;
  }

  revision(): number {
    return this.rev;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** Returns the known switch value once loaded or overridden, or `null` before initial load. */
  knownEnabled(): boolean | null {
    if (this.sessionOverride !== null) return this.sessionOverride;
    return this.lastConfigCheckMs > 0 ? this.enabled : null;
  }

  /** The switch as it stands on disk now, or this window's own choice while that is not saved. */
  async confirmEnabled(): Promise<boolean> {
    return this.sessionOverride ?? (await loadAgentUsageEnabled(this.deps));
  }

  /** Returns cached terminal `created_ms` if already fetched from `hc get`. */
  knownCreatedMs(address: string): number | null {
    return this.createdMsByAddress.get(address) ?? null;
  }

  statusSnapshot(): AgentUsageStatusInput {
    return {
      enabled: this.enabled,
      hasPolledWhenEnabled: this.hasPolledWhenEnabled,
      polling: this.inFlight,
      saveFailed: this.saveFailed,
      windowsMachineIds: this.windowsMachineIds,
    };
  }

  hasSaveFailure(): boolean {
    return this.saveFailed;
  }

  consumePendingNotify(): boolean {
    if (!this.pendingNotify) return false;
    this.pendingNotify = false;
    return true;
  }

  waitForIdle(): Promise<void> {
    return this.activeWork ?? Promise.resolve();
  }

  /** Flips the switch in memory, saves `agent-usage.json`, and polls immediately when turned on. */
  setEnabled(next: boolean, input: LiveInput, host?: FactoryLoaderHost): void {
    if (this.closed) return;
    this.toggleGen += 1;
    const gen = this.toggleGen;
    const clearedFailure = this.saveFailed;
    const changed =
      this.enabled !== next ||
      (!next && (this.recordByAddress.size > 0 || this.talkWindow.hasData())) ||
      clearedFailure;
    this.enabled = next;
    this.sessionOverride = next;
    this.saveFailed = false;
    this.lastPollAtByMachineKey.clear();
    this.lastConfigCheckMs = this.deps.now();
    if (!next) {
      this.recordByAddress.clear();
      this.talkWindow.clear();
      this.hasPolledWhenEnabled = false;
    }
    if (changed) {
      this.rev += 1;
    }

    const execute = async (asyncHost?: FactoryLoaderHost): Promise<void> => {
      const saved = await saveAgentUsageEnabled(next, this.deps);
      if (this.closed || this.toggleGen !== gen) return;
      if (saved) {
        this.sessionOverride = null;
        if (this.saveFailed) {
          this.saveFailed = false;
          this.rev += 1;
          if (asyncHost !== undefined) asyncHost.notify();
          else this.pendingNotify = true;
        }
      } else if (!this.deps.isChecking()) {
        this.sessionOverride = next;
        if (!this.saveFailed) {
          this.saveFailed = true;
          this.rev += 1;
          if (asyncHost !== undefined) asyncHost.notify();
          else this.pendingNotify = true;
        }
      }
      if (
        this.closed ||
        this.toggleGen !== gen ||
        !this.enabled ||
        this.deps.isChecking() ||
        this.deps.isDemoMode()
      ) {
        return;
      }
      await this.pollDueTargets(collectLiveAgentTargets(input), gen, asyncHost);
    };

    if (host !== undefined) {
      this.inFlight = true;
      host.spawn(async (asyncHost) => {
        const work = execute(asyncHost).finally(() => {
          if (this.toggleGen === gen) {
            this.inFlight = false;
          }
          if (this.activeWork === work) {
            this.activeWork = null;
          }
        });
        this.activeWork = work;
        await work;
      });
      return;
    }

    this.inFlight = true;
    const work = execute(undefined)
      .then(() => {
        if (!this.closed && this.toggleGen === gen) {
          this.pendingNotify = true;
        }
      })
      .finally(() => {
        if (this.toggleGen === gen) {
          this.inFlight = false;
        }
        if (this.activeWork === work) {
          this.activeWork = null;
        }
      });
    this.activeWork = work;
  }

  /** Retries persisting the active in-window switch choice after an earlier write failure. */
  retrySave(host?: FactoryLoaderHost): void {
    if (this.closed || !this.saveFailed) return;
    const targetChoice = this.sessionOverride ?? this.enabled;
    const gen = this.toggleGen;

    const attempt = async (asyncHost?: FactoryLoaderHost): Promise<void> => {
      const saved = await saveAgentUsageEnabled(targetChoice, this.deps);
      if (this.closed || this.toggleGen !== gen) return;
      if (saved) {
        this.sessionOverride = null;
        if (this.saveFailed) {
          this.saveFailed = false;
          this.rev += 1;
          if (asyncHost !== undefined) asyncHost.notify();
          else this.pendingNotify = true;
        }
      }
    };

    if (host !== undefined) {
      host.spawn(async (asyncHost) => {
        const work = attempt(asyncHost).finally(() => {
          if (this.activeWork === work) {
            this.activeWork = null;
          }
        });
        this.activeWork = work;
        await work;
      });
      return;
    }

    const work = attempt(undefined)
      .then(() => {
        if (!this.closed && this.toggleGen === gen) {
          this.pendingNotify = true;
        }
      })
      .finally(() => {
        if (this.activeWork === work) {
          this.activeWork = null;
        }
      });
    this.activeWork = work;
  }

  /** Builds the current per-address overlay map for `buildLiveSnapshot` at `nowMs`. */
  overlaysAt(nowMs: number): ReadonlyMap<string, LiveBodyUsageOverlay> | undefined {
    return buildBodyUsageOverlays(
      this.recordByAddress,
      this.createdMsByAddress,
      this.enabled,
      nowMs,
    );
  }

  /** Merges 24-hour talks and per-receiver read coverage recovered by `AgentAwayPoller`. */
  ingestRecoveredTalks(
    talks: readonly HistoryTalk[],
    coverageByAddress: ReadonlyMap<string, TalkReceiverCoverage>,
  ): void {
    if (this.closed || !this.enabled) return;
    if (this.talkWindow.ingestRecoveredTalks(talks, coverageByAddress, this.deps.now())) {
      this.rev += 1;
    }
  }

  /** Returns per-receiver 24-hour session read coverage for `buildLiveSnapshot`. */
  talkCoverageAt(): ReadonlyMap<string, TalkReceiverCoverage> | undefined {
    return this.talkWindow.talkCoverageAt(this.enabled);
  }

  /** Returns observed 24-hour inter-agent talks for `buildLiveSnapshot` at `nowMs`. */
  talksAt(nowMs: number): readonly HistoryTalk[] | undefined {
    return this.talkWindow.talksAt(this.enabled, nowMs);
  }

  /** Starts a poll when visible, live, not checking, and at least 30 seconds have elapsed. */
  maybePoll(input: LiveInput, host: FactoryLoaderHost): boolean {
    if (
      this.closed ||
      this.inFlight ||
      this.deps.isChecking() ||
      this.deps.isDemoMode() ||
      !this.deps.isVisible()
    ) {
      return false;
    }

    const targets = collectLiveAgentTargets(input);
    const nowMs = this.deps.now();
    const hasDueMachine =
      !this.enabled || targets.length === 0
        ? !this.hasPolledConfigRecently(nowMs)
        : targets.some((t) => this.isMachineDue(t.machineKey, nowMs));
    if (!hasDueMachine) {
      return false;
    }

    const gen = this.toggleGen;
    this.inFlight = true;
    host.spawn(async (asyncHost) => {
      const work = this.runPollPass(targets, gen, asyncHost).finally(() => {
        if (this.toggleGen === gen) {
          this.inFlight = false;
        }
        if (this.activeWork === work) {
          this.activeWork = null;
        }
      });
      this.activeWork = work;
      await work;
    });
    return true;
  }

  close(): void {
    this.closed = true;
  }

  private hasPolledConfigRecently(nowMs: number): boolean {
    return this.lastConfigCheckMs > 0 && nowMs - this.lastConfigCheckMs < this.pollIntervalMs;
  }

  private isMachineDue(machineKey: string | null, nowMs: number): boolean {
    const key = machineIdOf(machineKey);
    const last = this.lastPollAtByMachineKey.get(key);
    return last === undefined || nowMs - last >= this.pollIntervalMs;
  }

  private async runPollPass(
    targets: readonly LiveAgentTarget[],
    gen: number,
    host: FactoryLoaderHost,
  ): Promise<void> {
    const checkAt = this.deps.now();
    this.lastConfigCheckMs = checkAt;
    const diskEnabled =
      this.sessionOverride !== null ? this.sessionOverride : await loadAgentUsageEnabled(this.deps);
    if (this.closed || this.toggleGen !== gen) return;
    const nextEnabled = this.sessionOverride !== null ? this.sessionOverride : diskEnabled;

    let changed = false;
    if (!nextEnabled) {
      if (
        this.enabled ||
        this.recordByAddress.size > 0 ||
        this.talkWindow.hasData() ||
        this.hasPolledWhenEnabled
      ) {
        this.enabled = false;
        this.hasPolledWhenEnabled = false;
        this.recordByAddress.clear();
        this.talkWindow.clear();
        this.lastPollAtByMachineKey.clear();
        changed = true;
      }
      if (changed) {
        this.rev += 1;
        host.notify();
      }
      return;
    }

    if (!this.enabled) {
      this.enabled = true;
      changed = true;
    }

    const dueTargets = targets.filter((t) => this.isMachineDue(t.machineKey, checkAt));
    await this.pollDueTargets(dueTargets, gen, host, changed);
  }

  private async pollDueTargets(
    dueTargets: readonly LiveAgentTarget[],
    gen: number,
    host?: FactoryLoaderHost,
    initialChanged = false,
  ): Promise<void> {
    let changed = initialChanged;
    if (this.talkWindow.needsHistoryLoad() && this.deps.loadRecentHistory !== undefined) {
      this.talkWindow.markHistoryLoaded();
      try {
        const nowForLoad = this.deps.now();
        const recentDays = await this.deps.loadRecentHistory(nowForLoad, 2);
        if (this.closed || this.toggleGen !== gen) return;
        if (this.talkWindow.ingestHistoryDays(recentDays, nowForLoad)) {
          changed = true;
        }
      } catch {
        // Unreadable or absent history files leave talks cache empty.
        if (this.closed || this.toggleGen !== gen) return;
      }
    }

    if (this.closed || this.toggleGen !== gen) return;
    if (dueTargets.length === 0) {
      if (!this.hasPolledWhenEnabled) {
        this.hasPolledWhenEnabled = true;
        changed = true;
      }
      if (!this.closed && this.toggleGen === gen && changed) {
        this.rev += 1;
        if (host !== undefined) host.notify();
        else this.pendingNotify = true;
      }
      return;
    }

    const resolved = await resolveDueMachinePidBuckets(
      dueTargets,
      this.createdMsByAddress,
      this.deps.hc,
      () => this.closed || this.toggleGen !== gen,
    );
    if (resolved.cancelled) return;
    if (resolved.changed) changed = true;
    const { pidsByMachine } = resolved;

    const pollStamp = this.deps.now();
    for (const [bKey, bucket] of pidsByMachine) {
      if (this.closed || this.toggleGen !== gen) return;
      this.lastPollAtByMachineKey.set(bKey, pollStamp);

      const polledAddresses = dueTargets
        .filter((t) => machineIdOf(t.machineKey) === bKey)
        .map((t) => t.address);

      const localWindows = bucket.machineKey === null && this.deps.localPlatform() === 'windows';
      if (localWindows) {
        this.windowsMachineIds.add(bKey);
      }
      if (localWindows || bucket.addressesByPid.size === 0) {
        for (const addr of polledAddresses) {
          if (this.recordByAddress.delete(addr)) {
            changed = true;
          }
        }
        continue;
      }

      const pidArgs = [...bucket.addressesByPid.keys()].map((pid) => String(pid));
      let parsedByPid = new Map<number, ParsedPidUsageRecord>();
      try {
        const res = await this.deps.exec('sh', ['-c', AGENT_USAGE_SH_SCRIPT, ...pidArgs], {
          on: bucket.machineKey,
        });
        if (this.closed || this.toggleGen !== gen) return;
        this.windowsMachineIds.delete(bKey);
        if (res.code === 0 && res.stdout.length > 0) {
          parsedByPid = parseAgentUsageStdout(res.stdout);
        }
      } catch {
        // Remote or local Windows / unavailable sh -> not reported.
        if (this.closed || this.toggleGen !== gen) return;
        this.windowsMachineIds.add(bKey);
      }

      const bucketChanged = await this.talkWindow.applyPolledBucket(
        bucket.addressesByPid,
        parsedByPid,
        polledAddresses,
        this.recordByAddress,
        this.createdMsByAddress,
        pollStamp,
        this.deps.mergeAndSaveHistoryDay,
        this.deps.isChecking(),
        () => this.closed || this.toggleGen !== gen,
      );
      if (this.closed || this.toggleGen !== gen) return;
      if (bucketChanged) {
        changed = true;
      }
    }

    if (this.closed || this.toggleGen !== gen) return;
    if (!this.hasPolledWhenEnabled) {
      this.hasPolledWhenEnabled = true;
      changed = true;
    }

    if (!this.closed && this.toggleGen === gen && changed) {
      this.rev += 1;
      if (host !== undefined) host.notify();
      else this.pendingNotify = true;
    }
  }
}

/**
 * Coordinates 24-hour retroactive session-record reads under the opt-in switch:
 * - Runs once when the window becomes visible after more than 15 minutes (including
 *   initial open while enabled or switching on).
 * - Enforces a strict 15-minute minimum interval between passes.
 * - Never runs during continuous active use every 30 seconds.
 */

import {
  createEmptyDayRecord,
  filterAfterwardsAgainstObserved,
} from '../../model/history/record.ts';
import type {
  HistoryAfterwardsRecord,
  HistoryAgentChange,
  HistoryCoverageSpan,
  HistoryDayRecord,
  HistoryTalk,
} from '../../model/history/types.ts';
import { machineIdOf, machineKeyFromAddress } from '../../model/live/draft.ts';
import { isLiveTerminalState } from '../../model/live/parse.ts';
import type { LiveInput, TalkReceiverCoverage } from '../../model/types.ts';
import type { FactoryLoaderHost } from '../async-host.ts';
import {
  type AwayLivePidBinding,
  buildAwayMachineProjection,
  parseAgentAwayStdout,
} from './away-parse.ts';
import { AGENT_AWAY_DEADLINE_MS, AGENT_AWAY_SH_SCRIPT } from './away-script.ts';
import {
  type HcTerminalMeta,
  loadAgentUsageEnabled,
  parseHcGetTerminalMeta,
  type UsageExecResult,
} from './config.ts';

export const AGENT_AWAY_IDLE_THRESHOLD_MS = 15 * 60_000;
export const AGENT_AWAY_MIN_INTERVAL_MS = 15 * 60_000;

interface AwayMachineExecInput {
  readonly machineKey: string | null;
  readonly liveByPid: ReadonlyMap<number, AwayLivePidBinding>;
}

interface RunAgentAwayDeps {
  readonly exec: (
    command: string,
    args?: string[],
    options?: { cwd?: string; on?: string | null; timeout?: number },
  ) => Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }>;
  readonly localPlatform: () => 'linux' | 'macos' | 'windows' | null;
  readonly now: () => number;
  readonly loadRecentHistory: (nowMs: number, days: number) => Promise<readonly HistoryDayRecord[]>;
  readonly mergeAndSaveHistoryDay: (
    delta: HistoryDayRecord,
  ) => Promise<{ readonly saved: boolean }>;
  readonly onRecoveredTalks?: (
    talks: readonly HistoryTalk[],
    coverageByAddress: ReadonlyMap<string, TalkReceiverCoverage>,
  ) => void;
}

export interface AgentAwayPollerDeps extends RunAgentAwayDeps {
  readonly appHome: () => string;
  readonly isChecking: () => boolean;
  readonly isVisible: () => boolean;
  readonly isDemoMode: () => boolean;
  readonly readTextFile: (path: string) => Promise<string | null>;
  readonly hc: (args: string[]) => Promise<UsageExecResult>;
  readonly getKnownEnabled?: () => boolean | null;
  /** Asked before every pass: another window may have turned the switch off. */
  readonly confirmEnabled?: () => Promise<boolean>;
  readonly getKnownCreatedMs?: (address: string) => number | null;
  readonly onSavedDays?: (savedDays: number) => void;
}

export class AgentAwayPoller {
  private readonly deps: AgentAwayPollerDeps;
  private readonly createdMsByAddress = new Map<string, number>();
  private lastVisibleAtMs: number | null = null;
  private lastRunAtMs: number | null = null;
  private dueFromVisibility = true;
  private dueFromSwitchOn = false;
  private hasCheckedInitialConfig = false;
  private lastObservedEnabled = false;
  private inFlight = false;
  private activeWork: Promise<void> | null = null;
  private closed = false;
  private gen = 0;

  constructor(deps: AgentAwayPollerDeps) {
    this.deps = deps;
  }

  waitForIdle(): Promise<void> {
    return this.activeWork ?? Promise.resolve();
  }

  /**
   * Observes current window visibility on periodic ticks so absences longer than
   * 15 minutes arm a single retroactive read when the window returns.
   */
  noteVisibility(visible: boolean, nowMs = this.deps.now()): void {
    if (this.closed || this.deps.isChecking() || this.deps.isDemoMode()) return;
    if (!visible) return;
    if (
      this.lastVisibleAtMs !== null &&
      nowMs - this.lastVisibleAtMs > AGENT_AWAY_IDLE_THRESHOLD_MS
    ) {
      this.dueFromVisibility = true;
    }
    this.lastVisibleAtMs = nowMs;
  }

  /** Arms a single retroactive read (subject to the 15-minute cap) when switched on. */
  onUsageSwitchedOn(input: LiveInput, host?: FactoryLoaderHost): void {
    if (this.closed) return;
    this.lastObservedEnabled = true;
    this.hasCheckedInitialConfig = true;
    this.dueFromSwitchOn = true;
    if (host !== undefined) {
      this.maybePoll(input, host);
    }
  }

  /** Resets observed-enabled tracking when the user switches token and session reading off. */
  onUsageSwitchedOff(): void {
    if (this.closed) return;
    this.gen += 1;
    this.lastObservedEnabled = false;
    this.hasCheckedInitialConfig = true;
    this.dueFromSwitchOn = false;
    this.dueFromVisibility = false;
  }

  /**
   * Checks whether a retroactive 24-hour read is due on return from >15 minutes away
   * (or initial open / switch-on) and spawns it at most once every 15 minutes.
   */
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

    const nowMs = this.deps.now();
    this.noteVisibility(true, nowMs);

    const knownEnabled = this.deps.getKnownEnabled?.() ?? null;
    if (knownEnabled !== null) {
      this.hasCheckedInitialConfig = true;
      if (knownEnabled && !this.lastObservedEnabled) {
        this.dueFromSwitchOn = true;
      }
      this.lastObservedEnabled = knownEnabled;
      if (!knownEnabled) {
        this.dueFromVisibility = false;
        this.dueFromSwitchOn = false;
        return false;
      }
    }

    const needsInitialConfigLoad = knownEnabled === null && !this.hasCheckedInitialConfig;
    if (!(this.dueFromVisibility || this.dueFromSwitchOn || needsInitialConfigLoad)) {
      return false;
    }

    if (
      !needsInitialConfigLoad &&
      this.lastRunAtMs !== null &&
      nowMs - this.lastRunAtMs < AGENT_AWAY_MIN_INTERVAL_MS
    ) {
      // Suppressed by the 15-minute ceiling; clear trigger so it never fires mid-use on a 30s tick.
      this.dueFromVisibility = false;
      this.dueFromSwitchOn = false;
      return false;
    }

    const passGen = this.gen;
    this.inFlight = true;
    host.spawn(async (asyncHost) => {
      const work = this.executePass(input, passGen, asyncHost).finally(() => {
        if (this.gen === passGen) {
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
    this.gen += 1;
  }

  private async executePass(
    input: LiveInput,
    passGen: number,
    host: FactoryLoaderHost,
  ): Promise<void> {
    const knownEnabled = this.deps.getKnownEnabled?.() ?? null;
    let enabled = knownEnabled ?? (await loadAgentUsageEnabled(this.deps));
    if (enabled && this.deps.confirmEnabled !== undefined) {
      enabled = await this.deps.confirmEnabled();
    }
    if (this.closed || this.gen !== passGen) return;

    this.hasCheckedInitialConfig = true;
    if (enabled && !this.lastObservedEnabled) {
      this.dueFromSwitchOn = true;
    }
    this.lastObservedEnabled = enabled;

    if (!enabled) {
      this.dueFromVisibility = false;
      this.dueFromSwitchOn = false;
      return;
    }

    const nowMs = this.deps.now();
    const shouldRun = this.dueFromVisibility || this.dueFromSwitchOn;
    this.dueFromVisibility = false;
    this.dueFromSwitchOn = false;
    if (!shouldRun) return;
    if (this.lastRunAtMs !== null && nowMs - this.lastRunAtMs < AGENT_AWAY_MIN_INTERVAL_MS) {
      return;
    }

    this.lastRunAtMs = nowMs;
    const machines = await this.resolveMachinesAndPids(input, passGen);
    if (this.closed || this.gen !== passGen || machines.length === 0) return;

    const savedDays = await runAgentAwayPass(
      machines,
      this.deps,
      () => this.closed || this.gen !== passGen,
    );
    if (this.closed || this.gen !== passGen) return;
    if (savedDays > 0) {
      this.deps.onSavedDays?.(savedDays);
      host.notify();
    }
  }

  private async resolveMachinesAndPids(
    input: LiveInput,
    passGen: number,
  ): Promise<readonly AwayMachineExecInput[]> {
    const unavailableMachines = new Set<string | null>();
    const readyMachineByKey = new Map<string, string | null>();

    if (input.machines.length === 0) {
      readyMachineByKey.set(machineIdOf(null), null);
    } else {
      for (const m of input.machines) {
        if (m.layout === 'unavailable' || m.layout === 'loading') {
          unavailableMachines.add(m.name);
        } else {
          readyMachineByKey.set(machineIdOf(m.name), m.name);
        }
      }
    }

    const agentAddresses = new Set<string>(input.agents.map((a) => a.address));
    const seenAddresses = new Set<string>();
    const liveTargets: Array<{
      readonly address: string;
      readonly machineKey: string | null;
      readonly createdMs: number | null;
      readonly foregroundPid: number | null;
    }> = [];

    for (const term of input.terminals) {
      if (seenAddresses.has(term.address)) continue;
      seenAddresses.add(term.address);
      if (term.state === 'finished') continue;
      const isAgent = isLiveTerminalState(term.state)
        ? term.status !== null
        : agentAddresses.has(term.address);
      if (!isAgent) continue;
      const machineKey = machineKeyFromAddress(term.address);
      if (unavailableMachines.has(machineKey)) continue;
      readyMachineByKey.set(machineIdOf(machineKey), machineKey);
      liveTargets.push({
        address: term.address,
        machineKey,
        createdMs: term.createdMs ?? null,
        foregroundPid: term.foregroundPid ?? term.pid ?? null,
      });
    }

    for (const agent of input.agents) {
      if (seenAddresses.has(agent.address)) continue;
      seenAddresses.add(agent.address);
      const machineKey = machineKeyFromAddress(agent.address);
      if (unavailableMachines.has(machineKey)) continue;
      readyMachineByKey.set(machineIdOf(machineKey), machineKey);
      liveTargets.push({
        address: agent.address,
        machineKey,
        createdMs: null,
        foregroundPid: null,
      });
    }

    const pidsByMachineId = new Map<string, Map<number, AwayLivePidBinding>>();
    for (const bKey of readyMachineByKey.keys()) {
      pidsByMachineId.set(bKey, new Map());
    }

    for (const target of liveTargets) {
      if (this.closed || this.gen !== passGen) return [];
      const localWindows = target.machineKey === null && this.deps.localPlatform() === 'windows';
      if (localWindows) continue;

      let createdMs =
        target.createdMs ??
        this.deps.getKnownCreatedMs?.(target.address) ??
        this.createdMsByAddress.get(target.address) ??
        null;
      let fgPid = target.foregroundPid;

      if (createdMs === null || fgPid === null) {
        try {
          const res = await this.deps.hc(['get', target.address, '--json']);
          if (res.code === 0 && res.stdout.trim().length > 0) {
            const meta: HcTerminalMeta = parseHcGetTerminalMeta(res.stdout);
            if (createdMs === null && meta.createdMs !== null) {
              createdMs = meta.createdMs;
            }
            if (fgPid === null && meta.foregroundPid !== null) {
              fgPid = meta.foregroundPid;
            }
          }
        } catch {
          // Unreachable terminal remains unmatched; its disk record can still recover as ended.
        }
      }
      if (this.closed || this.gen !== passGen) return [];

      if (createdMs !== null) {
        this.createdMsByAddress.set(target.address, createdMs);
      }

      if (fgPid !== null) {
        const bKey = machineIdOf(target.machineKey);
        const pidMap = pidsByMachineId.get(bKey);
        if (pidMap !== undefined && !pidMap.has(fgPid)) {
          pidMap.set(fgPid, { address: target.address, createdMs });
        }
      }
    }

    const out: AwayMachineExecInput[] = [];
    for (const [bKey, machineKey] of readyMachineByKey.entries()) {
      if (machineKey === null && this.deps.localPlatform() === 'windows') continue;
      out.push({
        machineKey,
        liveByPid: pidsByMachineId.get(bKey) ?? new Map(),
      });
    }
    return out;
  }
}

async function runAgentAwayPass(
  machines: readonly AwayMachineExecInput[],
  deps: RunAgentAwayDeps,
  isCancelled?: () => boolean,
): Promise<number> {
  const allDeltas: HistoryDayRecord[] = [];
  const recoveredTalks: HistoryTalk[] = [];
  const coverageByAddress = new Map<string, TalkReceiverCoverage>();

  for (const target of machines) {
    if (isCancelled?.()) return 0;
    if (target.machineKey === null && deps.localPlatform() === 'windows') {
      continue;
    }
    const pidArgs = [...target.liveByPid.keys()].map((pid) => String(pid));
    let stdout = '';
    try {
      const res = await deps.exec('sh', ['-c', AGENT_AWAY_SH_SCRIPT, ...pidArgs], {
        on: target.machineKey,
        timeout: AGENT_AWAY_DEADLINE_MS,
      });
      if (res.code === 0 && res.stdout.length > 0) {
        stdout = res.stdout;
      }
    } catch {
      // Windows or unreachable machine -> skip cleanly.
      continue;
    }
    if (isCancelled?.()) return 0;
    if (stdout.length === 0) continue;

    const parsed = parseAgentAwayStdout(stdout);
    if (parsed.length === 0) continue;
    const projected = buildAwayMachineProjection(target.machineKey, parsed, target.liveByPid);
    allDeltas.push(...projected.deltas);
    recoveredTalks.push(...projected.talks);
    for (const [addr, cov] of projected.coverageByAddress.entries()) {
      coverageByAddress.set(addr, cov);
    }
  }

  if (isCancelled?.()) return 0;
  if (recoveredTalks.length > 0 || coverageByAddress.size > 0) {
    deps.onRecoveredTalks?.(recoveredTalks, coverageByAddress);
  }
  if (allDeltas.length === 0) {
    return coverageByAddress.size > 0 ? 1 : 0;
  }

  const nowMs = deps.now();
  const recentObserved = await deps.loadRecentHistory(nowMs, 3);
  if (isCancelled?.()) return 0;

  const crossDaySpans: HistoryCoverageSpan[] = [];
  const crossDayChanges: HistoryAgentChange[] = [];
  for (const rec of recentObserved) {
    crossDaySpans.push(...rec.spans);
    crossDayChanges.push(...rec.changes);
  }

  const combinedAfterwardsByDate = new Map<string, HistoryAfterwardsRecord[]>();
  const combinedTalksByDate = new Map<string, HistoryTalk[]>();
  for (const delta of allDeltas) {
    const filtered = filterAfterwardsAgainstObserved(
      delta.readAfterwards ?? [],
      crossDaySpans,
      crossDayChanges,
    );
    if (filtered.length > 0) {
      const list = combinedAfterwardsByDate.get(delta.date);
      if (list !== undefined) list.push(...filtered);
      else combinedAfterwardsByDate.set(delta.date, [...filtered]);
    }
    const dayTalks = delta.talks ?? [];
    if (dayTalks.length > 0) {
      const tList = combinedTalksByDate.get(delta.date);
      if (tList !== undefined) tList.push(...dayTalks);
      else combinedTalksByDate.set(delta.date, [...dayTalks]);
    }
  }

  const datesToSave = [
    ...new Set<string>([...combinedAfterwardsByDate.keys(), ...combinedTalksByDate.keys()]),
  ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  let savedDays = 0;
  for (const date of datesToSave) {
    if (isCancelled?.()) break;
    const readAfterwards = combinedAfterwardsByDate.get(date);
    const talks = combinedTalksByDate.get(date);
    if (
      (readAfterwards === undefined || readAfterwards.length === 0) &&
      (talks === undefined || talks.length === 0)
    ) {
      continue;
    }
    const res = await deps.mergeAndSaveHistoryDay({
      ...createEmptyDayRecord(date),
      ...(readAfterwards !== undefined && readAfterwards.length > 0 ? { readAfterwards } : {}),
      ...(talks !== undefined && talks.length > 0 ? { talks } : {}),
    });
    if (res.saved) {
      savedDays += 1;
    }
  }
  return savedDays > 0 ? savedDays : coverageByAddress.size > 0 ? 1 : 0;
}

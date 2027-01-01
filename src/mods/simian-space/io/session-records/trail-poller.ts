/**
 * Reads the past of the agents a view names, while it names them: one process at a time per
 * machine, at most eight agents per run, each agent at most every five minutes. Everything
 * stays in memory.
 */

import { machineIdOf, machineKeyFromAddress } from '../../model/live/draft.ts';
import { type AgentTrail, type AgentTrailState, trailContext } from '../../model/session/trail.ts';
import type { LiveInput } from '../../model/types.ts';
import type { FactoryLoaderHost } from '../async-host.ts';
import {
  collectLiveAgentTargets,
  type LiveAgentTarget,
  resolveDueMachinePidBuckets,
  type UsageExecResult,
} from './config.ts';
import { newSalt, repositoriesArgument } from './repository-digests.ts';
import { buildAgentTrail, mergeTrailFiles, type TrailFiles } from './trail-build.ts';
import { type ParsedTrailFile, type ParsedTrailRun, parseTrailParts } from './trail-parse.ts';
import {
  AGENT_TRAIL_BUDGET_MS,
  AGENT_TRAIL_MAX_AGENTS,
  AGENT_TRAIL_SH_SCRIPT,
} from './trail-script.ts';

export const AGENT_TRAIL_INTERVAL_MS = 300_000;
// Room for the run's own budget, the start of Python, and a remote connection.
const EXEC_TIMEOUT_MS = AGENT_TRAIL_BUDGET_MS + 12_000;
/** How soon an agent's pull requests are judged again once the list of repositories changed. */
export const AGENT_TRAIL_LIST_CHANGED_MS = 30_000;
/** Keeps the list well below what one argument may hold. */
const MAX_REPOSITORIES = 500;
/** How soon to look again when none of the due agents could be read now. */
const LOOK_AGAIN_MS = 2_000;
const OFF: AgentTrailState = { kind: 'off' };
const WAITING: AgentTrailState = { kind: 'waiting' };
const NOT_REPORTED: AgentTrailState = { kind: 'not-reported' };

export interface AgentTrailPollerDeps {
  /** The "Read session records" switch, or null before it was first read. */
  readonly enabled: () => boolean | null;
  /** The switch as it stands now, on disk too: another window may have turned it off. */
  readonly confirmEnabled: () => Promise<boolean>;
  readonly isChecking: () => boolean;
  readonly isVisible: () => boolean;
  readonly isDemoMode: () => boolean;
  /** The repositories of the factories (`owner/name`); the same array while they are the same. */
  readonly repositories: () => readonly string[];
  readonly localPlatform: () => 'linux' | 'macos' | 'windows' | null;
  readonly hc: (args: string[]) => Promise<UsageExecResult>;
  readonly exec: (
    command: string,
    args?: string[],
    options?: { on?: string | null; timeout?: number },
  ) => Promise<UsageExecResult>;
  readonly now: () => number;
}

interface AgentMemory {
  readonly pid: number | null;
  readonly files: TrailFiles;
  readonly state: AgentTrailState;
  /** The list its pull requests were judged against. */
  readonly repositories?: readonly string[];
}

/** One list of repositories and what the script is told of it. */
interface KnownRepositories {
  readonly of: readonly string[];
  readonly sent: readonly string[];
  /** None while there is no repository to ask for. */
  readonly args: readonly string[];
}

export class AgentTrailPoller {
  private readonly deps: AgentTrailPollerDeps;
  private wanted: ReadonlySet<string> = new Set();
  private readonly memory = new Map<string, AgentMemory>();
  private readonly triedAt = new Map<string, number>();
  private readonly busy = new Set<string>();
  private readonly createdMs = new Map<string, number>();
  /** Another one in every window, so that no two of them send the same digests. */
  private readonly salt = newSalt();
  private known: KnownRepositories | null = null;
  private generation = 0;
  private lookAgainMs = 0;
  private closed = false;

  constructor(deps: AgentTrailPollerDeps) {
    this.deps = deps;
  }

  /** Names the agents on screen; an empty list stops further reading. */
  want(addresses: readonly string[]): void {
    this.wanted = new Set(addresses);
    this.lookAgainMs = 0;
  }

  /** The same object until a run changes it. */
  trail(address: string): AgentTrailState {
    const enabled = this.deps.enabled();
    if (enabled !== true) return enabled === false ? OFF : WAITING;
    return this.memory.get(address)?.state ?? WAITING;
  }

  /** Forgets everything and drops runs under way; the switch was flipped. */
  reset(): void {
    this.generation += 1;
    this.memory.clear();
    this.triedAt.clear();
    this.lookAgainMs = 0;
  }

  /** Starts the runs that are due. `input` is read only when one is. */
  maybeRead(input: () => LiveInput, host: FactoryLoaderHost): void {
    if (this.closed || this.deps.isChecking() || this.deps.isDemoMode()) return;
    if (this.deps.enabled() !== true) {
      if (this.memory.size > 0 || this.triedAt.size > 0) this.reset();
      return;
    }
    if (!this.deps.isVisible()) return;
    const nowMs = this.deps.now();
    if (nowMs < this.lookAgainMs) return;
    const due = [...this.wanted].filter((address) => this.isDue(address, nowMs));
    if (due.length === 0) return;

    const live = input();
    const targets = new Map(collectLiveAgentTargets(live).map((t) => [t.address, t]));
    this.forgetGone(targets);
    const loading = new Set(
      live.machines.flatMap(({ name, layout }) => (layout === 'loading' ? [name] : [])),
    );
    let lost = false;
    const byMachine = new Map<string, LiveAgentTarget[]>();
    for (const address of due) {
      const target = targets.get(address);
      if (target === undefined) {
        // It ended, or its machine is away: nothing will be read, so nobody has to wait for it.
        const state = this.trail(address);
        if (state.kind !== 'not-reported' && !loading.has(machineKeyFromAddress(address))) {
          lost = this.put(address, { kind: 'failed', last: lastTrail(state) }) || lost;
        }
        continue;
      }
      const key = machineIdOf(target.machineKey);
      if (this.busy.has(key)) continue;
      const list = byMachine.get(key);
      if (list === undefined) byMachine.set(key, [target]);
      else list.push(target);
    }

    if (lost) host.notify();
    if (byMachine.size === 0) this.lookAgainMs = nowMs + LOOK_AGAIN_MS;
    for (const [key, list] of byMachine) {
      // The longest unread first, so more than eight agents take turns.
      list.sort((a, b) => this.lastTry(a.address) - this.lastTry(b.address));
      const batch = list.slice(0, AGENT_TRAIL_MAX_AGENTS);
      for (const target of batch) this.triedAt.set(target.address, nowMs);
      this.busy.add(key);
      const generation = this.generation;
      host.spawn(async (asyncHost) => {
        try {
          if (await this.read(batch, generation, asyncHost)) asyncHost.notify();
        } finally {
          // Held through a reset, so a machine never runs two at once.
          this.busy.delete(key);
          this.lookAgainMs = 0;
        }
      });
    }
  }

  close(): void {
    this.closed = true;
  }

  /** Whether a run may start at this moment. */
  private mayStart(): boolean {
    return this.deps.isVisible() && !this.deps.isDemoMode();
  }

  /** Drops what is kept of agents that ended and that no view names. */
  private forgetGone(targets: ReadonlyMap<string, LiveAgentTarget>): void {
    for (const kept of [this.memory, this.triedAt, this.createdMs]) {
      for (const address of kept.keys()) {
        if (!(this.wanted.has(address) || targets.has(address))) kept.delete(address);
      }
    }
  }

  private lastTry(address: string): number {
    return this.triedAt.get(address) ?? Number.NEGATIVE_INFINITY;
  }

  private isDue(address: string, nowMs: number): boolean {
    const waitedMs = nowMs - this.lastTry(address);
    if (waitedMs < AGENT_TRAIL_LIST_CHANGED_MS) return false;
    return waitedMs >= AGENT_TRAIL_INTERVAL_MS || this.listChanged(address);
  }

  /** Whether the agent has pull requests that were judged against another list than today's. */
  private listChanged(address: string): boolean {
    const memory = this.memory.get(address);
    if (memory?.state.kind !== 'ready' || memory.repositories === this.deps.repositories()) {
      return false;
    }
    const found = memory.state.trail.pullRequests;
    return found !== null && found.links.length + found.elsewhere > 0;
  }

  private stale(generation: number): boolean {
    return this.closed || this.generation !== generation || this.deps.enabled() !== true;
  }

  /** One run on one machine. True when a state changed. */
  private async read(
    batch: readonly LiveAgentTarget[],
    generation: number,
    host: FactoryLoaderHost,
  ): Promise<boolean> {
    const resolved = await resolveDueMachinePidBuckets(batch, this.createdMs, this.deps.hc, () =>
      this.stale(generation),
    );
    if (resolved.cancelled || this.stale(generation)) return false;
    const on = await this.deps.confirmEnabled();
    if (this.stale(generation)) return false;
    if (!on) {
      // The tries stay noted, so the switch is not asked again and again until it is known here.
      this.memory.clear();
      return true;
    }
    let changed = false;
    for (const bucket of resolved.pidsByMachine.values()) {
      const windows = bucket.machineKey === null && this.deps.localPlatform() === 'windows';
      const pidByAddress = new Map<string, number>();
      for (const [pid, addresses] of bucket.addressesByPid) {
        for (const address of addresses) pidByAddress.set(address, pid);
      }
      const reading: [string, number][] = [];
      for (const { address, machineKey } of batch) {
        if (machineKey !== bucket.machineKey) continue;
        const pid = pidByAddress.get(address);
        if (windows || pid === undefined) {
          changed = this.put(address, NOT_REPORTED) || changed;
        } else if (this.wanted.has(address) && this.mayStart()) {
          // A new process in the terminal is a new past.
          if (this.memory.get(address)?.pid !== pid) {
            this.memory.set(address, { pid, files: new Map(), state: WAITING });
          }
          reading.push([address, pid]);
        } else {
          this.triedAt.delete(address);
        }
      }
      if (reading.length === 0) continue;

      let run: ParsedTrailRun | null = null;
      let noShell = false;
      const startedMs = this.deps.now();
      // Kept for this run's own answer: the list may be another one by the time it comes.
      const { of: repositories, sent, args: list } = this.knownRepositories();
      try {
        const args = [...this.argumentsOf(reading), ...list];
        const result = await this.deps.exec('sh', ['-c', AGENT_TRAIL_SH_SCRIPT, 'sh', ...args], {
          on: bucket.machineKey,
          timeout: EXEC_TIMEOUT_MS,
        });
        if (result.code === 0) run = await parseSlowly(result.stdout, sent, host);
      } catch {
        // No `sh` there, as on Windows, unless the time ran out: that says nothing of the agent.
        noShell = this.deps.now() - startedMs < EXEC_TIMEOUT_MS;
      }
      if (this.stale(generation)) return false;
      for (const [address, pid] of reading) {
        // Dropped when no longer asked for; read again once it is.
        if (!this.wanted.has(address)) this.triedAt.delete(address);
        else changed = this.apply(address, pid, run, noShell, repositories) || changed;
      }
    }
    return changed;
  }

  /** The digests are made once per list, not once per run. */
  private knownRepositories(): KnownRepositories {
    const of = this.deps.repositories();
    if (this.known?.of !== of) {
      const sent = of.slice(0, MAX_REPOSITORIES);
      const args = sent.length > 0 ? [repositoriesArgument(this.salt, sent)] : [];
      this.known = { of, sent, args };
    }
    return this.known;
  }

  /** One argument per process, with what is known of its files. */
  private argumentsOf(reading: readonly (readonly [string, number])[]): string[] {
    const byPid = new Map<number, string>();
    for (const [address, pid] of reading) {
      const files = [...(this.memory.get(address)?.files.values() ?? [])];
      const argument = trailArgument(pid, files);
      const other = byPid.get(pid);
      // Two terminals of one process that know different things: read it anew for both.
      byPid.set(pid, other === undefined || other === argument ? argument : String(pid));
    }
    return [...byPid.values()];
  }

  private apply(
    address: string,
    pid: number,
    run: ParsedTrailRun | null,
    noShell: boolean,
    repositories: readonly string[],
  ): boolean {
    const memory = this.memory.get(address);
    if (memory === undefined) return false;
    const last = lastTrail(memory.state);
    const incoming = run?.files.get(pid);
    if (run === null || incoming === undefined) {
      // Not reached within the run's time: ask again at the next turn.
      if (run?.unread.has(pid)) {
        this.triedAt.delete(address);
        return false;
      }
      // Windows without `sh` or `python3` prints nothing, as for the other readers.
      const noReader = noShell || run?.unmatched.has(pid) === true || run?.nowMs === null;
      if (noReader && (last === null || run?.unmatched.has(pid) === true)) {
        return this.put(address, NOT_REPORTED);
      }
      return this.put(address, { kind: 'failed', last });
    }
    const files = mergeTrailFiles(memory.files, incoming);
    const readAtMs = run.nowMs ?? this.deps.now();
    // A record without a single time was read all the same: there is no value in it yet.
    const trail = buildAgentTrail(files, readAtMs) ?? emptyTrail(readAtMs);
    this.memory.set(address, {
      pid,
      files,
      state: { kind: 'ready', trail, readAtMs: this.deps.now() },
      repositories,
    });
    return true;
  }

  private put(address: string, state: AgentTrailState): boolean {
    const memory = this.memory.get(address);
    if (memory?.state.kind === state.kind) return false;
    this.memory.set(address, {
      pid: memory?.pid ?? null,
      files: memory?.files ?? new Map(),
      state,
    });
    return true;
  }
}

/** `pid[,device:inode:start:mark:offset:size[:link...]...]`, as `AGENT_TRAIL_SH_SCRIPT` takes it. */
export function trailArgument(pid: number, files: Iterable<ParsedTrailFile>): string {
  const known = [...files].map((file) =>
    [
      file.id,
      file.sessionStartMs ?? '-',
      file.markMs ?? '-',
      file.offset,
      file.size,
      ...file.linkOffsets,
    ].join(':'),
  );
  return [pid, ...known].join(',');
}

/** The host stops a turn of the script that takes too long, so each file has one of its own. */
async function parseSlowly(
  stdout: string,
  repositories: readonly string[],
  host: FactoryLoaderHost,
): Promise<ParsedTrailRun> {
  const steps = parseTrailParts(stdout, repositories);
  let step = steps.next();
  while (step.done !== true) {
    await host.sleep?.(0);
    step = steps.next();
  }
  return step.value;
}

function emptyTrail(atMs: number): AgentTrail {
  return {
    knownFromMs: atMs,
    knownUntilMs: atMs,
    sessionStartMs: null,
    contextLimit: null,
    context: trailContext([]),
    resets: [],
    buckets: [],
    pullRequests: null,
  };
}

function lastTrail(state: AgentTrailState): AgentTrail | null {
  if (state.kind === 'ready') return state.trail;
  return state.kind === 'failed' ? state.last : null;
}
